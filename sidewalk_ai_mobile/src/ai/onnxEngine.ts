/**
 * On-Device ONNX Runtime Mobile Detection Engine.
 *
 * Loads `assets/models/sidewalk_yolo.onnx` and `assets/models/labels.json`
 * exported from `sidewalk_ai/export_model.py`, and executes inference locally
 * on Android via `onnxruntime-react-native`.
 */

import { Asset } from 'expo-asset';
import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import { CameraFrameInput } from '../types/detection';
import { IAIDetectionEngine, RawAIDetectionInput } from './aiIntegration';
import {
  YOLO_INPUT_SIZE,
  pixelBufferToYoloTensor,
  postprocessYoloOnnxOutput,
} from './yoloPostprocess';

// Static asset requires so Metro bundles both weights and label metadata
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ONNX_MODEL_ASSET = require('../../assets/models/sidewalk_yolo.onnx');
const CLASS_LABELS_JSON = require('../../assets/models/labels.json') as Record<
  string,
  string
>;

export class OnnxMobileAIEngine implements IAIDetectionEngine {
  readonly engineName = 'On-Device YOLO (ONNX Runtime)';
  readonly preferredInput = 'rawBytes' as const;

  private session: InferenceSession | null = null;
  private initializing = false;
  public lastError: string | null = null;

  get isConnected(): boolean {
    return this.session !== null;
  }

  async initialize(): Promise<void> {
    if (this.session || this.initializing) {
      return;
    }
    this.initializing = true;
    try {
      const asset = Asset.fromModule(ONNX_MODEL_ASSET);
      await asset.downloadAsync();
      const modelUri = asset.localUri ?? asset.uri;
      if (!modelUri) {
        throw new Error('Bundled ONNX model URI could not be resolved.');
      }

      const normalizedPath = modelUri.startsWith('file://')
        ? modelUri.slice(7)
        : modelUri;

      this.session = await InferenceSession.create(normalizedPath);
      this.lastError = null;
    } catch (err) {
      this.session = null;
      this.lastError =
        err instanceof Error
          ? `ONNX model load failed: ${err.message}`
          : 'ONNX Runtime native module unavailable.';
      throw new Error(this.lastError);
    } finally {
      this.initializing = false;
    }
  }

  async detectFrame(frame: CameraFrameInput): Promise<RawAIDetectionInput[]> {
    if (!this.session) {
      return [];
    }
    if (!frame.rawBytes || frame.pixelFormat === 'jpeg' || frame.pixelFormat === 'yuv_420_888') {
      return [];
    }

    const inputName = this.session.inputNames[0] ?? 'images';
    const outputName = this.session.outputNames[0] ?? 'output0';

    const floatData = pixelBufferToYoloTensor(
      frame.rawBytes,
      YOLO_INPUT_SIZE,
      YOLO_INPUT_SIZE,
      frame.pixelFormat
    );

    const inputTensor = new Tensor('float32', floatData, [
      1,
      3,
      YOLO_INPUT_SIZE,
      YOLO_INPUT_SIZE,
    ]);

    const results = await this.session.run({ [inputName]: inputTensor });
    const outputTensor = results[outputName];
    if (!outputTensor) {
      return [];
    }

    const rawFloat = outputTensor.data as Float32Array;
    return postprocessYoloOnnxOutput(
      rawFloat,
      outputTensor.dims,
      CLASS_LABELS_JSON,
      frame.width,
      frame.height
    );
  }

  async dispose(): Promise<void> {
    if (this.session) {
      try {
        await this.session.release();
      } catch {
        // Ignore release errors
      }
      this.session = null;
    }
  }
}
