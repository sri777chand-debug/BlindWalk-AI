/**
 * Custom hook encapsulating rear camera permissions, GPS location retrieval,
 * Vision Camera v5 lifecycle, AI engine initialization, and real-time detection.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import {
  CameraRef,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import { getActiveAIDetectionEngine } from '../ai/aiIntegration';
import {
  createInactiveGuidance,
  DirectionalDecisionEngine,
  GuidanceAnnouncementGate,
} from '../ai/directionalDecisionEngine';
import { createMockHazardDetectionsForUITest } from '../ai/mockTestFixtures';
import { YOLO_INPUT_SIZE } from '../ai/yoloPostprocess';
import { GpsCoordinates } from '../services/backendApiService';
import { processCameraFrame } from '../services/cameraService';
import { getCurrentGpsCoordinates } from '../services/locationService';
import { appendDetectionHistory } from '../services/storageService';
import { voiceAlertService } from '../services/ttsService';
import {
  getDirectionalGuidanceCopy,
  getVoiceCopy,
  localizeHazardWarning,
} from '../voice/locales';
import { CameraActionResult } from '../voice/VoiceAssistantContext';
import {
  AppSettings,
  CameraFrameInput,
  DetectionEngineStatus,
  HazardDetection,
} from '../types/detection';

const SNAPSHOT_INTERVAL_MS = 950;
const GPS_REFRESH_INTERVAL_MS = 6000;

const isDevLoggingEnabled = (): boolean =>
  typeof __DEV__ !== 'undefined' && __DEV__;

function mapNitroPixelFormat(pixelFormat: string | undefined): CameraFrameInput['pixelFormat'] {
  switch (pixelFormat?.toUpperCase()) {
    case 'RGB':
      return 'rgb';
    case 'BGRA':
      return 'bgra';
    case 'BGR':
      return 'bgr';
    case 'ARGB':
      return 'argb';
    case 'ABGR':
      return 'abgr';
    case 'RGBX':
      return 'rgbx';
    case 'BGRX':
      return 'bgrx';
    case 'XRGB':
      return 'xrgb';
    case 'XBGR':
      return 'xbgr';
    case 'RGBA':
    default:
      return 'rgba';
  }
}

export function useSidewalkCamera(settings: AppSettings) {
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const cameraRef = useRef<CameraRef | null>(null);
  const { hasPermission, requestPermission } = useCameraPermission();
  const rearDevice = useCameraDevice('back');

  const [isDetecting, setIsDetecting] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [status, setStatus] = useState<DetectionEngineStatus>('IDLE');
  const [detections, setDetections] = useState<HazardDetection[]>([]);
  const [latestDetection, setLatestDetection] = useState<HazardDetection | null>(null);
  const [permissionDeniedExplicitly, setPermissionDeniedExplicitly] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [engineName, setEngineName] = useState<string>(
    () => getActiveAIDetectionEngine().engineName
  );
  const [engineConnected, setEngineConnected] = useState<boolean>(
    () => getActiveAIDetectionEngine().isConnected
  );
  const [gpsCoords, setGpsCoords] = useState<GpsCoordinates | null>(null);
  const [gpsStatusMessage, setGpsStatusMessage] = useState<string>(
    'GPS: Waiting for permission'
  );
  const [mockCycleIndex, setMockCycleIndex] = useState(0);
  const [guidance, setGuidance] = useState(createInactiveGuidance);

  const directionalEngineRef = useRef(new DirectionalDecisionEngine());
  const announcementGateRef = useRef(new GuidanceAnnouncementGate());
  const pendingGuidanceKeysRef = useRef(new Set<string>());

  useEffect(() => {
    announcementGateRef.current.reset();
    pendingGuidanceKeysRef.current.clear();
    voiceAlertService.clearAlertCooldowns();
  }, [settings.language]);

  const gpsRef = useRef<GpsCoordinates | null>(null);
  const lastGpsReadRef = useRef<number>(0);

  const refreshGps = useCallback(async (requestIfNeeded: boolean) => {
    const res = await getCurrentGpsCoordinates(requestIfNeeded);
    if (res.coords) {
      gpsRef.current = res.coords;
      setGpsCoords(res.coords);
      setGpsStatusMessage(
        `GPS: ${res.coords.latitude.toFixed(5)}, ${res.coords.longitude.toFixed(5)}`
      );
      lastGpsReadRef.current = Date.now();
    } else {
      setGpsStatusMessage(res.errorMessage ?? 'GPS unavailable');
    }
    return res.coords;
  }, []);

  const handleRequestPermission = useCallback(async () => {
    const granted = await requestPermission();
    setPermissionDeniedExplicitly(!granted);
    if (!granted) {
      setStatus('PERMISSION_DENIED');
    } else if (!rearDevice) {
      setStatus('CAMERA_UNAVAILABLE');
    } else {
      setStatus('IDLE');
    }
    if (granted) await refreshGps(true);
    return granted;
  }, [rearDevice, refreshGps, requestPermission]);

  const openSystemSettings = useCallback(() => {
    Linking.openSettings().catch(() => undefined);
  }, []);

  // Real-time frame capture loop delegating to active IAIDetectionEngine
  useEffect(() => {
    if (!isDetecting || isPaused || !hasPermission || !rearDevice) {
      return;
    }

    let cancelled = false;
    let busy = false;
    let consecutiveFrameErrors = 0;
    let timer: ReturnType<typeof setInterval> | null = null;
    const active = getActiveAIDetectionEngine();

    const stopAfterRepeatedErrors = (message: string) => {
      consecutiveFrameErrors += 1;
      if (consecutiveFrameErrors < 3 || cancelled) return;
      setEngineError(message);
      setEngineConnected(false);
      setStatus('MODEL_LOAD_ERROR');
      setDetections([]);
      setLatestDetection(null);
      directionalEngineRef.current.reset();
      announcementGateRef.current.reset();
      pendingGuidanceKeysRef.current.clear();
      voiceAlertService.clearAlertCooldowns();
      setGuidance(createInactiveGuidance());
      setIsPaused(false);
      setIsDetecting(false);
      const currentSettings = settingsRef.current;
      const copy = getVoiceCopy(currentSettings.language);
      const english = getVoiceCopy('en-IN');
      void voiceAlertService.speakResponse(copy.detectionFailure, currentSettings, english.detectionFailure);
    };

    const startLoop = async () => {
      try {
        await active.initialize();
        if (cancelled) {
          return;
        }
        setEngineError(null);
        setEngineName(active.engineName);
        setEngineConnected(active.isConnected);
        setStatus('SCANNING');
      } catch (err) {
        if (cancelled) {
          return;
        }
        const msg =
          err instanceof Error ? err.message : 'AI model failed to initialize.';
        setEngineError(msg);
        setEngineName(active.engineName);
        setEngineConnected(false);
        setStatus('MODEL_LOAD_ERROR');
        setIsPaused(false);
        setIsDetecting(false);
        const currentSettings = settingsRef.current;
        const copy = getVoiceCopy(currentSettings.language);
        const english = getVoiceCopy('en-IN');
        void voiceAlertService.speakResponse(copy.detectionFailure, currentSettings, english.detectionFailure);
        return;
      }

      timer = setInterval(async () => {
        if (cancelled || busy || !cameraRef.current) {
          return;
        }
        busy = true;
        try {
          if (Date.now() - lastGpsReadRef.current > GPS_REFRESH_INTERVAL_MS) {
            await refreshGps(false);
          }

          const snapshot = await cameraRef.current.takeSnapshot();
          let frameInput: CameraFrameInput;

          if (active.preferredInput === 'rawBytes') {
            const resized = await snapshot.resizeAsync(
              YOLO_INPUT_SIZE,
              YOLO_INPUT_SIZE
            );
            const rawData = await resized.toRawPixelDataAsync();
            frameInput = {
              width: snapshot.width,
              height: snapshot.height,
              pixelFormat: mapNitroPixelFormat(rawData.pixelFormat),
              timestampMs: Date.now(),
              rotationDegrees: 0,
              rawBytes: new Uint8Array(rawData.buffer),
            };
          } else {
            const tempPath = await snapshot.saveToTemporaryFileAsync('jpg', 75);
            frameInput = {
              width: snapshot.width,
              height: snapshot.height,
              pixelFormat: 'jpeg',
              timestampMs: Date.now(),
              rotationDegrees: 0,
              imageUri: `file://${tempPath}`,
            };
          }

          const outcome = await processCameraFrame(
            frameInput,
            settingsRef.current,
            gpsRef.current
          );
          if (cancelled) {
            return;
          }
          setEngineName(outcome.engineName);
          setEngineConnected(outcome.engineConnected);
          setDetections(outcome.detections);
          setLatestDetection(outcome.primaryAlert);
          const nextGuidance = directionalEngineRef.current.update(
            outcome.detections,
            outcome.frameWidth,
            outcome.frameHeight,
            outcome.engineConnected
          );
          setGuidance(nextGuidance);

          const currentSettings = settingsRef.current;
          const gateDecision = announcementGateRef.current.evaluate(
            nextGuidance,
            voiceAlertService.isSpeechEnabled,
            currentSettings.voiceAlertsEnabled
          );
          const message = getDirectionalGuidanceCopy(nextGuidance, currentSettings.language);
          const englishMessage = getDirectionalGuidanceCopy(nextGuidance, 'en-IN');
          const tamilMessage = getDirectionalGuidanceCopy(nextGuidance, 'ta-IN');
          const announcementKey = nextGuidance.announcementKey;
          const languageScopedKey = announcementKey
            ? `${currentSettings.language}:${announcementKey}`
            : null;
          const isGenericStatus = !nextGuidance.primaryObject && (
            nextGuidance.kind === 'NO_OBSTACLES' ||
            nextGuidance.kind === 'UNCERTAIN_STOP' ||
            nextGuidance.kind === 'ASSESSING'
          );

          if (isDevLoggingEnabled() && (outcome.detections.length > 0 || !gateDecision.announce)) {
            console.debug('[BlindWalk][Guidance]', {
              kind: nextGuidance.kind,
              priority: nextGuidance.priority,
              imageDimensions: { width: outcome.frameWidth, height: outcome.frameHeight },
              zones: {
                LEFT: nextGuidance.zones.LEFT.status,
                CENTRE: nextGuidance.zones.CENTRE.status,
                RIGHT: nextGuidance.zones.RIGHT.status,
              },
              primaryObject: nextGuidance.primaryObject
                ? {
                  class: nextGuidance.primaryObject.objectName,
                  confidence: Number(nextGuidance.primaryObject.confidence.toFixed(3)),
                  spatialZone: nextGuidance.primaryObject.direction,
                  proximity: nextGuidance.primaryObject.proximity,
                }
                : null,
              englishAnnouncement: englishMessage,
              tamilAnnouncement: tamilMessage,
              willAnnounce: gateDecision.announce,
              gateReason: gateDecision.reason,
            });
          }

          if (gateDecision.announce && nextGuidance.priority && languageScopedKey) {
            if (pendingGuidanceKeysRef.current.has(languageScopedKey)) {
              if (isDevLoggingEnabled()) {
                console.debug('[BlindWalk][TTS] suppressed', {
                  key: languageScopedKey,
                  reason: 'already-pending-in-flight',
                });
              }
            } else {
              pendingGuidanceKeysRef.current.add(languageScopedKey);
              void voiceAlertService.speakAlert(
                message,
                nextGuidance.priority,
                currentSettings,
                languageScopedKey,
                englishMessage,
                { isGenericStatus }
              ).then((spoken) => {
                if (spoken) announcementGateRef.current.markAnnounced(nextGuidance);
              }).finally(() => {
                pendingGuidanceKeysRef.current.delete(languageScopedKey);
              });
            }
          }
          if (outcome.engineConnected) {
            consecutiveFrameErrors = 0;
            setEngineError(null);
          } else {
            setStatus('AI_DISCONNECTED');
            stopAfterRepeatedErrors(active.lastError ?? 'The AI detection engine disconnected.');
            return;
          }
          if (outcome.primaryAlert) {
            setStatus('OBSTACLE_DETECTED');
          } else {
            setStatus('SCANNING');
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Camera frame processing failed.';
          stopAfterRepeatedErrors(message);
        } finally {
          busy = false;
        }
      }, SNAPSHOT_INTERVAL_MS);
    };

    startLoop();

    return () => {
      cancelled = true;
      if (timer) {
        clearInterval(timer);
      }
    };
  }, [hasPermission, isDetecting, isPaused, rearDevice, refreshGps, settings.aiInferenceMode]);

  const startDetection = useCallback(async (suppressAnnouncement = false): Promise<CameraActionResult> => {
    if (isDetecting && !isPaused) return { ok: true };
    if (!rearDevice) {
      setStatus('CAMERA_UNAVAILABLE');
      return { ok: false, reason: 'camera-unavailable' };
    }
    if (!hasPermission) {
      const granted = await handleRequestPermission();
      if (!granted) {
        return { ok: false, reason: 'camera-permission' };
      }
    } else {
      await refreshGps(true);
    }

    setEngineError(null);
    directionalEngineRef.current.reset();
    announcementGateRef.current.reset();
    pendingGuidanceKeysRef.current.clear();
    voiceAlertService.clearAlertCooldowns();
    setGuidance(createInactiveGuidance());
    const active = getActiveAIDetectionEngine();
    try {
      await active.initialize();
      if (!active.isConnected) throw new Error(active.lastError ?? 'AI detection model is unavailable.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI detection model is unavailable.';
      setEngineError(message);
      setEngineName(active.engineName);
      setEngineConnected(false);
      setStatus('MODEL_LOAD_ERROR');
      return { ok: false, reason: 'model-unavailable' };
    }

    setEngineName(active.engineName);
    setEngineConnected(active.isConnected);
    setIsPaused(false);
    setIsDetecting(true);
    setStatus('SCANNING');
    if (!suppressAnnouncement) {
      const copy = getVoiceCopy(settings.language);
      const english = getVoiceCopy('en-IN');
      await voiceAlertService.speakResponse(
        copy.walkingStarted,
        settings,
        english.walkingStarted,
        { isGenericStatus: true }
      );
    }
    return { ok: true };
  }, [handleRequestPermission, hasPermission, isDetecting, isPaused, rearDevice, refreshGps, settings]);

  const stopDetection = useCallback(async (suppressAnnouncement = false) => {
    setIsDetecting(false);
    setIsPaused(false);
    setDetections([]);
    setLatestDetection(null);
    directionalEngineRef.current.reset();
    announcementGateRef.current.reset();
    pendingGuidanceKeysRef.current.clear();
    voiceAlertService.clearAlertCooldowns();
    setGuidance(createInactiveGuidance());
    setStatus('IDLE');
    await voiceAlertService.stop();
    if (!suppressAnnouncement) {
      const copy = getVoiceCopy(settings.language);
      const english = getVoiceCopy('en-IN');
      await voiceAlertService.speakResponse(copy.walkingStopped, settings, english.walkingStopped);
    }
  }, [settings]);

  const pauseDetection = useCallback((suppressAnnouncement = false) => {
    if (!isDetecting || isPaused) return;
    setIsPaused(true);
    setStatus('PAUSED');
    directionalEngineRef.current.reset();
    announcementGateRef.current.reset();
    pendingGuidanceKeysRef.current.clear();
    voiceAlertService.clearAlertCooldowns();
    setGuidance(createInactiveGuidance());
    if (!suppressAnnouncement) {
      const copy = getVoiceCopy(settings.language);
      const english = getVoiceCopy('en-IN');
      void voiceAlertService.speakResponse(copy.detectionPaused, settings, english.detectionPaused);
    }
  }, [isDetecting, isPaused, settings]);

  const resumeDetection = useCallback(async (suppressAnnouncement = false) => {
    if (!isDetecting || !isPaused) return false;
    setIsPaused(false);
    setStatus('SCANNING');
    if (!suppressAnnouncement) {
      const copy = getVoiceCopy(settings.language);
      const english = getVoiceCopy('en-IN');
      await voiceAlertService.speakResponse(copy.detectionResumed, settings, english.detectionResumed);
    }
    return true;
  }, [isDetecting, isPaused, settings]);

  /**
   * Explicitly triggered UI-testing helper that injects clearly tagged
   * MOCK DATA so layout, bounding-box overlays, TTS, and History can be tested
   * without an active camera/AI stream.
   */
  const triggerMockUITest = useCallback(async () => {
    const mocks = createMockHazardDetectionsForUITest(mockCycleIndex);
    setMockCycleIndex((prev) => prev + 1);
    setDetections(mocks);
    if (mocks[0]) {
      directionalEngineRef.current.reset();
      setGuidance(directionalEngineRef.current.update(
        mocks,
        mocks[0].frameWidth,
        mocks[0].frameHeight,
        true
      ));
    }
    if (mocks[0]) {
      const item: HazardDetection = {
        ...mocks[0],
        latitude: gpsRef.current?.latitude,
        longitude: gpsRef.current?.longitude,
        backendSyncStatus: 'mock_skipped',
      };
      setLatestDetection(item);
      setStatus('OBSTACLE_DETECTED');
      await appendDetectionHistory([item]);
      const warning = localizeHazardWarning(item, settings.language);
      const englishWarning = localizeHazardWarning(item, 'en-IN');
      await voiceAlertService.speakAlert(
        settings.language === 'ta-IN'
          ? `சோதனை எச்சரிக்கை. ${warning}`
          : `Mock test alert. ${warning}`,
        item.warningStatus,
        settings,
        `mock:${item.id}`,
        `Mock test alert. ${englishWarning}`
      );
    }
  }, [mockCycleIndex, settings]);

  const visibleStatus: DetectionEngineStatus = !hasPermission
    ? permissionDeniedExplicitly ? 'PERMISSION_DENIED' : 'IDLE'
    : !rearDevice ? 'CAMERA_UNAVAILABLE' : status;

  return {
    cameraRef,
    rearDevice,
    hasPermission,
    permissionDeniedExplicitly,
    isDetecting,
    isPaused,
    status: visibleStatus,
    detections,
    latestDetection,
    guidance,
    engineName,
    engineConnected,
    engineError,
    gpsCoords,
    gpsStatusMessage,
    handleRequestPermission,
    openSystemSettings,
    startDetection,
    stopDetection,
    pauseDetection,
    resumeDetection,
    triggerMockUITest,
  };
}
