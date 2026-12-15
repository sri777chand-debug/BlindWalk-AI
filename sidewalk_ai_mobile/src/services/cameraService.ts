/**
 * Camera frame processing pipeline separated from React Native UI components.
 *
 * Bridges:
 *  CameraFrameInput -> IAIDetectionEngine -> HazardDetection[]
 *  -> Android TTS (expo-speech) -> GPS + Flask SQLite Backend -> AsyncStorage History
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
import { voiceAlertService } from './ttsService';
import { localizeHazardWarning } from '../voice/locales';

export interface FrameAnalysisOutcome {
  engineConnected: boolean;
  engineName: string;
  detections: HazardDetection[];
  primaryAlert: HazardDetection | null;
}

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

  mapped.sort(
    (a, b) =>
      STATUS_PRIORITY[a.warningStatus] - STATUS_PRIORITY[b.warningStatus] ||
      b.confidence - a.confidence
  );

  const primaryAlert = mapped[0] ?? null;
  if (primaryAlert) {
    const spokenWarning = localizeHazardWarning(primaryAlert, settings.language);
    const englishFallback = localizeHazardWarning(primaryAlert, 'en-IN');
    void voiceAlertService.speakAlert(
      spokenWarning,
      primaryAlert.warningStatus,
      settings,
      `${primaryAlert.objectName}:${primaryAlert.direction}:${primaryAlert.warningStatus}`,
      englishFallback
    );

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
    detections: mapped,
    primaryAlert,
  };
}
