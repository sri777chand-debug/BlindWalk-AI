/**
 * Camera frame processing pipeline separated from React Native UI components.
 *
 * Bridges CameraFrameInput -> IAIDetectionEngine -> HazardDetection[] and
 * sends primary hazard reports to GPS, the Flask backend, and history. The
 * camera hook evaluates directional guidance and routes it through TTS.
 */

import {
  getActiveAIDetectionEngine,
  mapRawDetectionToHazard,
} from '../ai/aiIntegration';
import {
  AppSettings,
  CameraFrameInput,
  HazardDetection,
} from '../types/detection';
import { GpsCoordinates, reportHazardToBackend } from './backendApiService';
import { appendDetectionHistory } from './storageService';

export interface FrameAnalysisOutcome {
  engineConnected: boolean;
  engineName: string;
  frameWidth: number;
  frameHeight: number;
  detections: HazardDetection[];
  primaryAlert: HazardDetection | null;
}

const isDevLoggingEnabled = (): boolean =>
  (globalThis as { __DEV__?: boolean }).__DEV__ === true;

const STATUS_PRIORITY: Record<HazardDetection['warningStatus'], number> = {
  CRITICAL: 1,
  WARNING: 2,
  CAUTION: 3,
  CLEAR: 4,
};

// Throttle backend POSTs for identical category+direction to avoid spamming
const lastReportedAt = new Map<string, number>();
const BACKEND_REPORT_COOLDOWN_MS = 10_000;

export async function processCameraFrame(
  frame: CameraFrameInput,
  settings: AppSettings,
  gps: GpsCoordinates | null = null
): Promise<FrameAnalysisOutcome> {
  const engine = getActiveAIDetectionEngine();

  if (!engine.isConnected) {
    return {
      engineConnected: false,
      engineName: engine.engineName,
      frameWidth: frame.width,
      frameHeight: frame.height,
      detections: [],
      primaryAlert: null,
    };
  }

  const rawPredictions = await engine.detectFrame(frame);
  const mapped = rawPredictions.map((raw) => {
    const item = mapRawDetectionToHazard(raw, frame.width, frame.height, false);
    if (gps) {
      item.latitude = gps.latitude;
      item.longitude = gps.longitude;
    }
    return item;
  });

  const resolvedFrameWidth = mapped[0]?.frameWidth ?? frame.width;
  const resolvedFrameHeight = mapped[0]?.frameHeight ?? frame.height;

  if (isDevLoggingEnabled() && mapped.length > 0) {
    console.debug('[BlindWalk][YOLO]', {
      engine: engine.engineName,
      imageDimensions: { width: resolvedFrameWidth, height: resolvedFrameHeight },
      detections: mapped.map((item) => ({
        class: item.objectName,
        confidence: Number(item.confidence.toFixed(3)),
        bbox: item.bbox,
        spatialZone: item.direction,
        proximity: item.proximity,
      })),
    });
  }

  mapped.sort(
    (a, b) =>
      STATUS_PRIORITY[a.warningStatus] - STATUS_PRIORITY[b.warningStatus] ||
      b.confidence - a.confidence
  );

  const primaryAlert = mapped[0] ?? null;
  if (primaryAlert) {
    if (settings.autoReportToBackend) {
      if (gps) {
        const key = `${primaryAlert.hazardCategory}:${primaryAlert.direction}`;
        const now = Date.now();
        const prev = lastReportedAt.get(key) ?? 0;
        if (now - prev >= BACKEND_REPORT_COOLDOWN_MS) {
          try {
            await reportHazardToBackend(primaryAlert, gps);
            lastReportedAt.set(key, now);
            primaryAlert.backendSyncStatus = 'synced';
          } catch {
            primaryAlert.backendSyncStatus = 'failed';
          }
        } else {
          primaryAlert.backendSyncStatus = 'synced';
        }
      } else {
        primaryAlert.backendSyncStatus = 'no_gps';
      }
    } else {
      primaryAlert.backendSyncStatus = 'local_only';
    }

    await appendDetectionHistory([primaryAlert]);
  }

  return {
    engineConnected: true,
    engineName: engine.engineName,
    frameWidth: resolvedFrameWidth,
    frameHeight: resolvedFrameHeight,
    detections: mapped,
    primaryAlert,
  };
}
