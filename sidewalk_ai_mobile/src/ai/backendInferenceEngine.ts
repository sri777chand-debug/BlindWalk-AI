/**
 * Remote Python YOLO Inference Engine connecting to Flask `POST /api/detect`.
 *
 * Uses the configured PC LAN IP (never hardcoded localhost for physical Android)
 * so the mobile app can run real Ultralytics/ONNX detection on the Python server
 * whenever on-device ORT is unavailable or Backend mode is selected.
 */

import { getBackendBaseUrl } from '../config/apiConfig';
import { CameraFrameInput } from '../types/detection';
import { IAIDetectionEngine, RawAIDetectionInput } from './aiIntegration';

interface BackendDetectResponse {
  count: number;
  frame_width: number;
  frame_height: number;
  detections: {
    objectName: string;
    hazard_type: string;
    confidence: number;
    bbox: [number, number, number, number];
    direction: 'LEFT' | 'CENTRE' | 'RIGHT';
    proximity: 'NEAR' | 'MEDIUM' | 'FAR' | 'UNKNOWN';
    warningStatus: 'CRITICAL' | 'WARNING' | 'CAUTION' | 'CLEAR';
    warningMessage: string;
  }[];
  error?: string;
}

export class BackendYoloAIEngine implements IAIDetectionEngine {
  readonly engineName = 'Flask YOLO Server (/api/detect)';
  readonly preferredInput = 'imageUri' as const;

  private connected = false;
  public lastError: string | null = null;

  get isConnected(): boolean {
    return this.connected;
  }

  async initialize(): Promise<void> {
    const baseUrl = await getBackendBaseUrl();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const resp = await fetch(`${baseUrl}/api/detect/status?load=true`, {
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.loaded) {
        this.connected = false;
        this.lastError =
          data.error || `Backend AI status error (HTTP ${resp.status})`;
        throw new Error(this.lastError ?? 'Backend AI model not loaded');
      }
      this.connected = true;
      this.lastError = null;
    } catch (err) {
      this.connected = false;
      this.lastError =
        err instanceof Error
          ? `Cannot reach Flask AI server (${baseUrl}): ${err.message}`
          : `Cannot reach Flask AI server (${baseUrl})`;
      throw new Error(this.lastError);
    } finally {
      clearTimeout(timer);
    }
  }

  async detectFrame(frame: CameraFrameInput): Promise<RawAIDetectionInput[]> {
    if (!frame.imageUri) {
      return [];
    }

    const baseUrl = await getBackendBaseUrl();
    const formData = new FormData();
    formData.append('image', {
      uri: frame.imageUri,
      name: 'frame.jpg',
      type: 'image/jpeg',
    } as unknown as Blob);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const resp = await fetch(`${baseUrl}/api/detect`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      const data = (await resp.json()) as BackendDetectResponse;
      if (!resp.ok) {
        this.lastError = data.error || `Inference HTTP ${resp.status}`;
        return [];
      }

      this.connected = true;
      this.lastError = null;

      const resolvedWidth =
        typeof data.frame_width === 'number' && data.frame_width > 0
          ? data.frame_width
          : undefined;
      const resolvedHeight =
        typeof data.frame_height === 'number' && data.frame_height > 0
          ? data.frame_height
          : undefined;

      return (data.detections ?? []).map((det) => ({
        objectName: det.objectName,
        hazardCategory: det.hazard_type,
        confidence: det.confidence,
        bbox: det.bbox,
        direction: det.direction,
        proximity: det.proximity,
        warningStatus: det.warningStatus,
        warningMessage: det.warningMessage,
        frameWidth: resolvedWidth,
        frameHeight: resolvedHeight,
      }));
    } catch (err) {
      this.lastError =
        err instanceof Error ? err.message : 'Inference request failed';
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async dispose(): Promise<void> {
    this.connected = false;
  }
}
