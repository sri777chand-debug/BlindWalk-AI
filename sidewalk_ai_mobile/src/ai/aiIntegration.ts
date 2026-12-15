/**
 * External AI Detection Integration Interface & Shared Hazard Normalization.
 *
 * Keeps camera capture & UI components strictly decoupled from inference backends
 * (On-Device ONNX Runtime Mobile or Flask YOLO Inference Server).
 */

import {
  BoundingBox,
  CameraFrameInput,
  HazardDetection,
  HazardDirection,
  ProximityLevel,
  WarningStatus,
} from '../types/detection';

/**
 * Raw prediction returned by an AI engine before UI/TTS enrichment.
 */
export interface RawAIDetectionInput {
  /** Detected object or hazard class name */
  objectName: string;
  /** Canonical backend hazard category (auto-normalized if omitted) */
  hazardCategory?: string;
  /** Confidence score between 0.0 and 1.0 */
  confidence: number;
  /** Bounding box coordinates [x1, y1, x2, y2] in source frame pixels */
  bbox: BoundingBox;
  /** Optional precomputed direction; computed from bbox if omitted */
  direction?: HazardDirection;
  /** Optional precomputed proximity; computed from bbox if omitted */
  proximity?: ProximityLevel;
  /** Optional precomputed warning status */
  warningStatus?: WarningStatus;
  /** Optional precomputed warning message */
  warningMessage?: string;
  /** Optional source frame width matching bbox coordinates (e.g. EXIF-decoded server image) */
  frameWidth?: number;
  /** Optional source frame height matching bbox coordinates */
  frameHeight?: number;
}

/**
 * Contract implemented by OnnxMobileAIEngine, BackendYoloAIEngine, and HybridAIEngine.
 */
export interface IAIDetectionEngine {
  /** Human-readable name shown in UI diagnostics */
  readonly engineName: string;
  /** Whether a real inference model or inference server is ready */
  readonly isConnected: boolean;
  /** Whether this engine prefers raw pixel tensor input or JPEG image URI */
  readonly preferredInput: 'rawBytes' | 'imageUri';
  /** Last initialization/inference error message if any */
  readonly lastError?: string | null;

  /** Initialize model weights / ONNX session / server health */
  initialize(): Promise<void>;

  /** Process a camera frame or captured image and return raw detections. */
  detectFrame(frame: CameraFrameInput): Promise<RawAIDetectionInput[]>;

  /** Release native model / session memory */
  dispose(): Promise<void>;
}

/**
 * Canonical hazard taxonomy mapping aligned with `backend/config.py` and
 * `sidewalk_ai/src/alerts.py`.
 */
const CANONICAL_HAZARD_MAP: Record<string, string> = {
  open_manhole: 'open_manhole',
  broken_sidewalk: 'broken_sidewalk',
  construction_barrier: 'construction_barrier',
  parked_two_wheeler: 'parked_two_wheeler',
  parked_motorcycle_scooter: 'parked_motorcycle_scooter',
  parked_motorcycle: 'parked_two_wheeler',
  motorcycle: 'parked_two_wheeler',
  scooter: 'parked_two_wheeler',
  bicycle: 'parked_two_wheeler',
  roadside_obstacle: 'roadside_obstacle',
  bench: 'roadside_obstacle',
  'fire hydrant': 'roadside_obstacle',
  fire_hydrant: 'roadside_obstacle',
  'stop sign': 'roadside_obstacle',
  stop_sign: 'roadside_obstacle',
  'parking meter': 'roadside_obstacle',
  parking_meter: 'roadside_obstacle',
  chair: 'roadside_obstacle',
  'potted plant': 'roadside_obstacle',
  potted_plant: 'roadside_obstacle',
  car: 'roadside_obstacle',
  bus: 'roadside_obstacle',
  truck: 'roadside_obstacle',
  pedestrian_path_obstacle: 'pedestrian_path_obstacle',
  person: 'pedestrian_path_obstacle',
  pedestrian: 'pedestrian_path_obstacle',
  dog: 'pedestrian_path_obstacle',
  backpack: 'pedestrian_path_obstacle',
  suitcase: 'pedestrian_path_obstacle',
  umbrella: 'pedestrian_path_obstacle',
  handbag: 'pedestrian_path_obstacle',
  skateboard: 'pedestrian_path_obstacle',
  other_obstacle: 'other_obstacle',
  obstacle: 'other_obstacle',
};

export function normalizeHazardCategory(objectName: string): string {
  const cleaned = objectName.trim().toLowerCase();
  const underscored = cleaned.replace(/[\s-]+/g, '_');
  return (
    CANONICAL_HAZARD_MAP[cleaned] ??
    CANONICAL_HAZARD_MAP[underscored] ??
    'other_obstacle'
  );
}

/**
 * Compute horizontal obstacle direction (LEFT / CENTRE / RIGHT) from bbox.
 * Mirrors `sidewalk_ai/src/direction.py`.
 */
export function computeHazardDirection(
  bbox: BoundingBox,
  frameWidth: number
): HazardDirection {
  if (frameWidth <= 0) {
    return 'CENTRE';
  }
  const centerX = (bbox[0] + bbox[2]) / 2;
  if (centerX < frameWidth / 3) {
    return 'LEFT';
  }
  if (centerX < (2 * frameWidth) / 3) {
    return 'CENTRE';
  }
  return 'RIGHT';
}

/**
 * Approximate proximity heuristic matching `sidewalk_ai/src/proximity.py`.
 */
export function computeApproximateProximity(
  bbox: BoundingBox,
  frameWidth: number,
  frameHeight: number
): ProximityLevel {
  if (frameWidth <= 0 || frameHeight <= 0) {
    return 'UNKNOWN';
  }
  const boxW = Math.max(0, bbox[2] - bbox[0]);
  const boxH = Math.max(0, bbox[3] - bbox[1]);
  if (boxW <= 0 || boxH <= 0) {
    return 'UNKNOWN';
  }
  const areaRatio = (boxW * boxH) / (frameWidth * frameHeight);
  const heightRatio = boxH / frameHeight;

  if (areaRatio >= 0.12 || heightRatio >= 0.45) {
    return 'NEAR';
  }
  if (areaRatio >= 0.03 || heightRatio >= 0.22) {
    return 'MEDIUM';
  }
  return 'FAR';
}

const CRITICAL_HAZARDS = new Set([
  'open_manhole',
  'broken_sidewalk',
  'construction_barrier',
]);

/**
 * Derive warning status & spoken message from object name, bbox area, and direction.
 */
export function buildHazardWarning(
  objectName: string,
  bbox: BoundingBox,
  frameWidth: number,
  frameHeight: number,
  direction: HazardDirection
): {
  proximity: ProximityLevel;
  warningStatus: WarningStatus;
  warningMessage: string;
} {
  const category = normalizeHazardCategory(objectName);
  const normalized = objectName.toLowerCase().trim();
  const proximity = computeApproximateProximity(bbox, frameWidth, frameHeight);

  let warningStatus: WarningStatus = 'CAUTION';
  if (
    CRITICAL_HAZARDS.has(category) ||
    (proximity === 'NEAR' && direction === 'CENTRE')
  ) {
    warningStatus = 'CRITICAL';
  } else if (proximity === 'NEAR' || proximity === 'MEDIUM') {
    warningStatus = 'WARNING';
  }

  const dirPhrase =
    direction === 'LEFT'
      ? 'on your left'
      : direction === 'RIGHT'
        ? 'on your right'
        : 'directly ahead';

  const readableName = normalized.replace(/_/g, ' ');
  const prefix = warningStatus === 'CRITICAL' ? 'Warning!' : 'Caution!';
  const warningMessage = `${prefix} ${capitalize(readableName)} ${dirPhrase}.`;

  return { proximity, warningStatus, warningMessage };
}

function capitalize(value: string): string {
  if (!value) {
    return 'Obstacle';
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Normalize an external AI output record into the full UI/TTS/Backend HazardDetection shape.
 */
export function mapRawDetectionToHazard(
  raw: RawAIDetectionInput,
  frameWidth: number,
  frameHeight: number,
  isMockData = false
): HazardDetection {
  const resolvedWidth =
    raw.frameWidth && Number.isFinite(raw.frameWidth) && raw.frameWidth > 0
      ? raw.frameWidth
      : frameWidth;
  const resolvedHeight =
    raw.frameHeight && Number.isFinite(raw.frameHeight) && raw.frameHeight > 0
      ? raw.frameHeight
      : frameHeight;
  const direction = raw.direction ?? computeHazardDirection(raw.bbox, resolvedWidth);
  const built = buildHazardWarning(
    raw.objectName,
    raw.bbox,
    resolvedWidth,
    resolvedHeight,
    direction
  );

  return {
    id: `det_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    objectName: raw.objectName,
    hazardCategory: raw.hazardCategory ?? normalizeHazardCategory(raw.objectName),
    confidence: Math.max(0, Math.min(1, raw.confidence)),
    bbox: raw.bbox,
    direction,
    proximity: raw.proximity ?? built.proximity,
    warningStatus: raw.warningStatus ?? built.warningStatus,
    warningMessage: raw.warningMessage ?? built.warningMessage,
    frameWidth: resolvedWidth,
    frameHeight: resolvedHeight,
    detectedAtIso: new Date().toISOString(),
    isMockData,
  };
}

/**
 * Default placeholder engine when no external AI model is connected.
 * Never produces fabricated detections.
 */
export class UnconnectedAIDetectionEngine implements IAIDetectionEngine {
  readonly engineName = 'External AI Not Connected';
  readonly isConnected = false;
  readonly preferredInput = 'imageUri' as const;
  readonly lastError = null;

  async initialize(): Promise<void> {
    return;
  }

  async detectFrame(_frame: CameraFrameInput): Promise<RawAIDetectionInput[]> {
    return [];
  }

  async dispose(): Promise<void> {
    return;
  }
}

let activeEngine: IAIDetectionEngine = new UnconnectedAIDetectionEngine();

export function registerAIDetectionEngine(engine: IAIDetectionEngine): void {
  activeEngine = engine;
}

export function getActiveAIDetectionEngine(): IAIDetectionEngine {
  return activeEngine;
}
