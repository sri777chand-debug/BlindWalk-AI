/**
 * Pure TypeScript YOLO ONNX preprocessing and NMS postprocessing.
 *
 * Matches `sidewalk_ai/export_model.py` and `sidewalk_ai/android/model_integration.md`:
 *  - Input tensor:  `images` [1, 3, 640, 640] float32 NCHW normalized [0.0, 1.0]
 *  - Output tensor: `output0` [1, 4 + num_classes, 8400] float32
 */

import { BoundingBox } from '../types/detection';
import { RawAIDetectionInput, normalizeHazardCategory } from './aiIntegration';

export const YOLO_INPUT_SIZE = 640;

export const SIDEWALK_RELEVANT_LABELS = new Set([
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'bus',
  'truck',
  'fire hydrant',
  'stop sign',
  'parking meter',
  'bench',
  'dog',
  'backpack',
  'umbrella',
  'suitcase',
  'chair',
  'potted plant',
  'dining table',
  'couch',
  'handbag',
  'scooter',
  'pedestrian',
  'parked_motorcycle_scooter',
  'open_manhole',
  'broken_sidewalk',
  'construction_barrier',
  'roadside_obstacle',
  'pedestrian_path_obstacle',
]);

export type YoloInputPixelFormat =
  | 'rgb'
  | 'rgba'
  | 'bgra'
  | 'bgr'
  | 'argb'
  | 'abgr'
  | 'rgbx'
  | 'bgrx'
  | 'xrgb'
  | 'xbgr';

function getChannelOffsets(pixelFormat: YoloInputPixelFormat): {
  channels: number;
  r: number;
  g: number;
  b: number;
} {
  switch (pixelFormat) {
    case 'rgb':
      return { channels: 3, r: 0, g: 1, b: 2 };
    case 'bgr':
      return { channels: 3, r: 2, g: 1, b: 0 };
    case 'bgra':
    case 'bgrx':
      return { channels: 4, r: 2, g: 1, b: 0 };
    case 'argb':
    case 'xrgb':
      return { channels: 4, r: 1, g: 2, b: 3 };
    case 'abgr':
    case 'xbgr':
      return { channels: 4, r: 3, g: 2, b: 1 };
    case 'rgba':
    case 'rgbx':
    default:
      return { channels: 4, r: 0, g: 1, b: 2 };
  }
}

/**
 * Convert resized 640x640 raw pixel buffer into [1, 3, 640, 640] NCHW float32.
 */
export function pixelBufferToYoloTensor(
  bytes: Uint8Array,
  width: number,
  height: number,
  pixelFormat: YoloInputPixelFormat
): Float32Array {
  const { channels, r, g, b } = getChannelOffsets(pixelFormat);
  const planeSize = width * height;
  const tensorData = new Float32Array(3 * planeSize);

  for (let i = 0; i < planeSize; i++) {
    const offset = i * channels;
    tensorData[i] = bytes[offset + r] / 255.0;
    tensorData[planeSize + i] = bytes[offset + g] / 255.0;
    tensorData[2 * planeSize + i] = bytes[offset + b] / 255.0;
  }

  return tensorData;
}

function computeIoU(a: BoundingBox, b: BoundingBox): number {
  const interX1 = Math.max(a[0], b[0]);
  const interY1 = Math.max(a[1], b[1]);
  const interX2 = Math.min(a[2], b[2]);
  const interY2 = Math.min(a[3], b[3]);

  const interW = Math.max(0, interX2 - interX1);
  const interH = Math.max(0, interY2 - interY1);
  const interArea = interW * interH;
  if (interArea <= 0) {
    return 0;
  }

  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const union = areaA + areaB - interArea;
  return union > 0 ? interArea / union : 0;
}

/**
 * Decode Ultralytics YOLO ONNX output [1, 4 + numClasses, numAnchors] with NMS.
 */
export function postprocessYoloOnnxOutput(
  outputData: Float32Array,
  dims: readonly number[],
  classLabels: Record<string, string>,
  frameWidth: number,
  frameHeight: number,
  confThreshold = 0.35,
  iouThreshold = 0.45,
  inputSize = YOLO_INPUT_SIZE
): RawAIDetectionInput[] {
  if (dims.length !== 3 || frameWidth <= 0 || frameHeight <= 0 || inputSize <= 0) {
    return [];
  }

  const dim1 = dims[1];
  const dim2 = dims[2];
  const numClasses = Object.keys(classLabels).length;
  const expectedFeatures = 4 + numClasses;

  // Support both [1, 4+nc, N] (standard Ultralytics) and [1, N, 4+nc]
  const channelsFirst = dim1 === expectedFeatures || dim1 < dim2;
  const numFeatures = channelsFirst ? dim1 : dim2;
  const numAnchors = channelsFirst ? dim2 : dim1;

  if (numFeatures <= 4 || numAnchors <= 0) {
    return [];
  }

  const scaleX = frameWidth / inputSize;
  const scaleY = frameHeight / inputSize;

  interface Candidate {
    className: string;
    confidence: number;
    bbox: BoundingBox;
  }

  const candidates: Candidate[] = [];

  for (let a = 0; a < numAnchors; a++) {
    let bestClassIdx = -1;
    let bestScore = confThreshold;

    for (let c = 0; c < numFeatures - 4; c++) {
      const score = channelsFirst
        ? outputData[(4 + c) * numAnchors + a]
        : outputData[a * numFeatures + (4 + c)];
      if (score >= bestScore) {
        bestScore = score;
        bestClassIdx = c;
      }
    }

    if (bestClassIdx < 0) {
      continue;
    }

    const className = classLabels[String(bestClassIdx)] ?? String(bestClassIdx);
    if (!SIDEWALK_RELEVANT_LABELS.has(className.toLowerCase())) {
      continue;
    }

    const cx = channelsFirst
      ? outputData[0 * numAnchors + a]
      : outputData[a * numFeatures + 0];
    const cy = channelsFirst
      ? outputData[1 * numAnchors + a]
      : outputData[a * numFeatures + 1];
    const bw = channelsFirst
      ? outputData[2 * numAnchors + a]
      : outputData[a * numFeatures + 2];
    const bh = channelsFirst
      ? outputData[3 * numAnchors + a]
      : outputData[a * numFeatures + 3];

    const x1 = Math.max(0, Math.round((cx - bw / 2) * scaleX));
    const y1 = Math.max(0, Math.round((cy - bh / 2) * scaleY));
    const x2 = Math.min(frameWidth, Math.round((cx + bw / 2) * scaleX));
    const y2 = Math.min(frameHeight, Math.round((cy + bh / 2) * scaleY));

    if (x2 <= x1 || y2 <= y1) {
      continue;
    }

    candidates.push({
      className,
      confidence: bestScore,
      bbox: [x1, y1, x2, y2],
    });
  }

  candidates.sort((a, b) => b.confidence - a.confidence);

  const kept: RawAIDetectionInput[] = [];
  for (const cand of candidates) {
    const overlaps = kept.some(
      (prev) =>
        prev.objectName === cand.className &&
        computeIoU(prev.bbox, cand.bbox) > iouThreshold
    );
    if (!overlaps) {
      kept.push({
        objectName: cand.className,
        hazardCategory: normalizeHazardCategory(cand.className),
        confidence: cand.confidence,
        bbox: cand.bbox,
      });
    }
  }

  return kept;
}
