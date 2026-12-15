import React, {
  PropsWithChildren,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Linking, Platform, Share } from 'react-native';
import {
  ExpoSpeechRecognitionModule,
} from 'expo-speech-recognition';
import type { ExpoSpeechRecognitionNativeEventMap } from 'expo-speech-recognition';
import { useAppSettings } from '../context/SettingsContext';
import { voiceNavigationRef } from '../navigation/voiceNavigation';
import {
  BackendHazardRecord,
  fetchNearbyHazards,
} from '../services/backendApiService';
import { getCurrentGpsCoordinates } from '../services/locationService';
import { voiceAlertService } from '../services/ttsService';
import { AppSettings, HazardDetection } from '../types/detection';
import { createInactiveGuidance } from '../ai/directionalDecisionEngine';
import {
  classifyVoiceCommand,
  EmergencyStage,
  VoiceIntent,
} from './VoiceCommandProcessor';
import {
  getDirectionalGuidanceCopy,
  getVoiceCopy,
  localizeHazardWarning,
  localizeObjectName,
} from './locales';
import { normalizeVoiceLanguage, VoiceLanguage } from './VoiceLanguage';
import {
  CameraActionResult,
  MicrophonePermissionState,
  VoiceAssistantContextProvider,
  VoiceAssistantPhase,
  VoiceCameraControls,
  VoiceCameraSnapshot,
} from './VoiceAssistantContext';

type CameraControlsWaiter = (controls: VoiceCameraControls | null) => void;

const INITIAL_CAMERA_SNAPSHOT: VoiceCameraSnapshot = {
  walking: false,
  paused: false,
  engineConnected: false,
  detections: [],
  latestDetection: null,
  guidance: createInactiveGuidance(),
};

export const VoiceAssistantProvider: React.FC<PropsWithChildren> = ({ children }) => {
  const { settings, isLoaded: settingsLoaded, updateSettings } = useAppSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [phase, setPhaseState] = useState<VoiceAssistantPhase>('IDLE');
  const phaseRef = useRef<VoiceAssistantPhase>('IDLE');
  const [isEnabled, setIsEnabled] = useState(false);
  const [isSpeechEnabled, setIsSpeechEnabled] = useState(voiceAlertService.isSpeechEnabled);
  const [microphonePermission, setMicrophonePermission] =
    useState<MicrophonePermissionState>('unknown');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastTranscript, setLastTranscript] = useState('');
  const [walkingModeActive, setWalkingModeActive] = useState(false);
  const [detectionPaused, setDetectionPaused] = useState(false);

  const enabledRef = useRef(false);
  const speechEnabledRef = useRef(voiceAlertService.isSpeechEnabled);
  const processingRef = useRef(false);
  const speakingRef = useRef(false);
  const recognitionStartedRef = useRef(false);
  const activationPromiseRef = useRef<Promise<boolean> | null>(null);
  const recoveryAttemptsRef = useRef(0);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emergencyStageRef = useRef<EmergencyStage>(null);
  const cameraControlsRef = useRef<VoiceCameraControls | null>(null);
  const cameraControlsWaitersRef = useRef<CameraControlsWaiter[]>([]);
  const cameraSnapshotRef = useRef<VoiceCameraSnapshot>(INITIAL_CAMERA_SNAPSHOT);
  const lastWarningRef = useRef<HazardDetection | null>(null);
  const lastCommandRef = useRef({ transcript: '', at: 0 });
  const startRecognitionRef = useRef<() => void>(() => undefined);
  const navigateRef = useRef<(
    target: 'History' | 'AccessibilityMap' | 'Settings',
    language: VoiceLanguage,
    englishLabel: string,
    tamilLabel: string
  ) => Promise<void>>(async () => undefined);
  const processTranscriptRef = useRef<(transcript: string) => void>(() => undefined);
  const sayRef = useRef<(message: string, fallback: string, options?: { isGenericStatus?: boolean }) => Promise<void>>(
    async () => undefined
  );

  const setPhase = useCallback((next: VoiceAssistantPhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const say = useCallback(async (
    message: string,
    fallback: string,
    options?: { isGenericStatus?: boolean }
  ) => {
    await voiceAlertService.speakResponse(
      message,
      settingsRef.current,
      fallback,
      options
    );
  }, []);
  sayRef.current = say;

  const applySettingsPatch = useCallback(async (patch: Partial<AppSettings>) => {
    settingsRef.current = { ...settingsRef.current, ...patch };
    await updateSettings(patch);
  }, [updateSettings]);

  const registerCameraControls = useCallback((controls: VoiceCameraControls) => {
    cameraControlsRef.current = controls;
    cameraControlsWaitersRef.current.splice(0).forEach((resolve) => resolve(controls));
    return () => {
      if (cameraControlsRef.current === controls) {
        cameraControlsRef.current = null;
      }
    };
  }, []);

  const updateCameraSnapshot = useCallback((snapshot: VoiceCameraSnapshot) => {
    cameraSnapshotRef.current = snapshot;
    if (snapshot.latestDetection) lastWarningRef.current = snapshot.latestDetection;
    setWalkingModeActive((previous) => previous === snapshot.walking ? previous : snapshot.walking);
    setDetectionPaused((previous) => previous === snapshot.paused ? previous : snapshot.paused);
  }, []);

  const getCameraControls = useCallback(async (
    navigateToCamera: boolean
  ): Promise<VoiceCameraControls | null> => {
    if (cameraControlsRef.current) return cameraControlsRef.current;
    if (!voiceNavigationRef.isReady()) return null;
    if (navigateToCamera) voiceNavigationRef.navigate('LiveCamera');

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        cameraControlsWaitersRef.current = cameraControlsWaitersRef.current.filter(
          (waiter) => waiter !== onReady
        );
        resolve(null);
      }, 18000);
      const onReady: CameraControlsWaiter = (controls) => {
        clearTimeout(timer);
        resolve(controls);
      };
      cameraControlsWaitersRef.current.push(onReady);
    });
  }, []);

  const sayLocalized = useCallback(async (english: string, tamil: string) => {
    const language = normalizeVoiceLanguage(settingsRef.current.language);
    await say(
      language === 'ta-IN' ? tamil : english,
      english
    );
  }, [say]);

  const muteSpeechOutput = useCallback(() => {
    speechEnabledRef.current = false;
    setIsSpeechEnabled(false);
    voiceAlertService.setSpeechEnabled(false);
  }, []);

  const resumeSpeechOutput = useCallback(async () => {
    speechEnabledRef.current = true;
    setIsSpeechEnabled(true);
    voiceAlertService.setSpeechEnabled(true);
    await sayLocalized(
      'Speech output has resumed.',
      'குரல் பதில்கள் மீண்டும் தொடங்கப்பட்டுள்ளன.'
    );
  }, [sayLocalized]);

  const toggleSpeechOutput = useCallback(() => {
    if (speechEnabledRef.current) muteSpeechOutput();
    else void resumeSpeechOutput();
  }, [muteSpeechOutput, resumeSpeechOutput]);

  const sayCopy = useCallback(async (key: keyof ReturnType<typeof getVoiceCopy>) => {
    const language = normalizeVoiceLanguage(settingsRef.current.language);
    const current = getVoiceCopy(language)[key];
    const english = getVoiceCopy('en-IN')[key];
    if (typeof current === 'string' && typeof english === 'string') {
      await say(current, english);
    }
  }, [say]);

  const waitForControls = useCallback(async (navigateToCamera = true) => {
    if (cameraControlsRef.current) return cameraControlsRef.current;
    return getCameraControls(navigateToCamera);
  }, [getCameraControls]);

  const formatNearbyHazards = useCallback((records: BackendHazardRecord[], language: VoiceLanguage) => {
    return records.slice(0, 3).map((record) => {
      const name = localizeObjectName(record.hazard_type, language);
      const distance = typeof record.distance_meters === 'number'
        ? `, ${Math.round(record.distance_meters)} m`
        : '';
      return `${name}${distance}`;
    }).join('; ');
  }, []);

  const executeIntent = useCallback(async (intent: VoiceIntent): Promise<void> => {
    const language = normalizeVoiceLanguage(settingsRef.current.language);
    const copy = getVoiceCopy(language);
    const english = getVoiceCopy('en-IN');
    const snapshot = cameraSnapshotRef.current;

    const saySimple = async (
      key: keyof typeof english,
      options?: { isGenericStatus?: boolean }
    ) => {
      const current = getVoiceCopy(normalizeVoiceLanguage(settingsRef.current.language))[key];
      const fallback = english[key];
      if (typeof current === 'string' && typeof fallback === 'string') {
        await say(current, fallback, options);
      }
    };

    // These controls must remain available during emergency confirmation and
    // while output is muted. Muting never touches the recognition lifecycle.
    if (intent.type === 'stopSpeaking') {
      muteSpeechOutput();
      return;
    }
    if (intent.type === 'resumeSpeaking') {
      await resumeSpeechOutput();
      return;
    }

    if (emergencyStageRef.current && intent.type === 'cancelEmergency') {
      const stage = emergencyStageRef.current;
      emergencyStageRef.current = null;
      if (stage === 'confirm-location') {
        await sayLocalized(
          'Location sharing cancelled. No coordinates were shared. The phone call remains in the phone app.',
          'இருப்பிடப் பகிர்வு ரத்து செய்யப்பட்டது. ஆயத்தொலைவுகள் பகிரப்படவில்லை. தொலைபேசி அழைப்பு தொலைபேசி செயலியில் உள்ளது.'
        );
      } else {
        await saySimple('emergencyCancelled');
      }
      return;
    }

    if (emergencyStageRef.current === 'confirm-help') {
      if (intent.type !== 'confirmEmergency') {
        await sayLocalized(
          'Please say yes to continue with emergency assistance, or cancel.',
          'அவசர உதவியைத் தொடர ஆம் அல்லது ரத்து என்று சொல்லுங்கள்.'
        );
        return;
      }
      const phone = settingsRef.current.emergencyContactPhone.trim();
      if (!phone) {
        emergencyStageRef.current = null;
        await saySimple('emergencyNoContact');
        return;
      }
      emergencyStageRef.current = 'confirm-call';
      await say(
        copy.emergencyConfirmCall(phone),
        english.emergencyConfirmCall(phone)
      );
      return;
    }

    if (emergencyStageRef.current === 'confirm-call') {
      if (intent.type !== 'confirmCall') {
        await sayLocalized(
          'Say confirm call to open the dialer, or cancel.',
          'அழைப்புத் திரையைத் திறக்க அழைப்பை உறுதிசெய் அல்லது ரத்து என்று சொல்லுங்கள்.'
        );
        return;
      }
      const phone = settingsRef.current.emergencyContactPhone.trim();
      const dialNumber = phone.replace(/[\s().-]/g, '');
      if (!/^\+?[0-9*#]+$/.test(dialNumber)) {
        emergencyStageRef.current = null;
        await sayLocalized(
          'The configured emergency contact is not a valid phone number. Update it in settings. No call was started.',
          'அமைத்த அவசரத் தொடர்பு எண் செல்லுபடியாகவில்லை. அமைப்புகளில் மாற்றவும். அழைப்பு தொடங்கப்படவில்லை.'
        );
        return;
      }
      try {
        await Linking.openURL(`tel:${dialNumber}`);
        emergencyStageRef.current = 'confirm-location';
        await say(
          `${copy.emergencyCallOpened} ${copy.emergencyConfirmLocation}`,
          `${english.emergencyCallOpened} ${english.emergencyConfirmLocation}`
        );
      } catch {
        emergencyStageRef.current = null;
        await sayLocalized(
          'I could not open the phone dialer. No call was placed.',
          'தொலைபேசி அழைப்புத் திரையைத் திறக்க முடியவில்லை. அழைப்பு செய்யப்படவில்லை.'
        );
      }
      return;
    }

    if (emergencyStageRef.current === 'confirm-location') {
      if (intent.type !== 'confirmLocation') {
        await sayLocalized(
          'Say confirm location to open the sharing options, or cancel.',
          'பகிர்வு விருப்பங்களைத் திறக்க இருப்பிடத்தை உறுதிசெய் அல்லது ரத்து என்று சொல்லுங்கள்.'
        );
        return;
      }
      emergencyStageRef.current = null;
      const result = await getCurrentGpsCoordinates(true);
      if (!result.coords) {
        await saySimple('emergencyLocationUnavailable');
        return;
      }
      const mapLink = `https://maps.google.com/?q=${result.coords.latitude},${result.coords.longitude}`;
      const shareMessage = language === 'ta-IN'
        ? `எனது தற்போதைய ஜி பி எஸ் இருப்பிடம்: அட்சரேகை ${result.coords.latitude.toFixed(5)}, தீர்க்கரேகை ${result.coords.longitude.toFixed(5)}. ${mapLink}`
        : `My current GPS location is latitude ${result.coords.latitude.toFixed(5)}, longitude ${result.coords.longitude.toFixed(5)}. ${mapLink}`;
      try {
        const shareResult = await Share.share({ title: 'BlindWalk AI emergency location', message: shareMessage });
        if (shareResult.action === Share.dismissedAction) {
          await saySimple('emergencyLocationCancelled');
        } else {
          await saySimple('emergencyLocationShareOpened');
        }
      } catch {
        await sayLocalized(
          'The location sharing sheet could not be opened. No location was shared.',
          'இருப்பிடப் பகிர்வு திரையைத் திறக்க முடியவில்லை. இருப்பிடம் பகிரப்படவில்லை.'
        );
      }
      return;
    }

    switch (intent.type) {
      case 'startWalking': {
        if (!voiceNavigationRef.isReady()) {
          await saySimple('navigationUnavailable');
          return;
        }
        if (!cameraControlsRef.current) {
          voiceNavigationRef.navigate('LiveCamera');
          await saySimple('openingCamera');
        } else {
          voiceNavigationRef.navigate('LiveCamera');
        }
        const controls = await waitForControls(false);
        if (!controls) {
          await saySimple('navigationUnavailable');
          return;
        }
        const result: CameraActionResult = await controls.start(true);
        if (result.ok) {
          await saySimple('walkingStarted', { isGenericStatus: true });
        } else if (result.reason === 'camera-permission') {
          await saySimple('cameraPermissionDenied');
        } else if (result.reason === 'camera-unavailable') {
          await saySimple('cameraUnavailable');
        } else {
          await saySimple('modelUnavailable');
        }
        return;
      }
      case 'stopWalking': {
        const controls = await getCameraControls(snapshot.walking);
        if (!controls || !snapshot.walking) {
          await sayLocalized('Walking mode is not active.', 'நடக்கும் முறை செயலிலில்லை.');
          return;
        }
        await controls.stop(true);
        await saySimple('walkingStopped');
        return;
      }
      case 'pauseDetection': {
        const controls = await getCameraControls(snapshot.walking);
        if (!controls || !snapshot.walking) {
          await saySimple('startDetectionFirst');
          return;
        }
        if (snapshot.paused) {
          await sayLocalized('Detection is already paused.', 'கண்டறிதல் ஏற்கனவே இடைநிறுத்தப்பட்டுள்ளது.');
          return;
        }
        controls.pause(true);
        await saySimple('detectionPaused');
        return;
      }
      case 'resumeDetection': {
        const controls = await getCameraControls(snapshot.walking);
        if (!controls || !snapshot.walking) {
          await saySimple('startDetectionFirst');
          return;
        }
        if (!snapshot.paused) {
          await sayLocalized('Detection is already running.', 'கண்டறிதல் ஏற்கனவே இயங்குகிறது.');
          return;
        }
        if (await controls.resume(true)) await saySimple('detectionResumed');
        else await saySimple('modelUnavailable');
        return;
      }
      case 'askAhead':
      case 'askLeft':
      case 'askRight': {
        if (!snapshot.walking) {
          await saySimple('startDetectionFirst');
          return;
        }
        if (snapshot.paused) {
          await saySimple('detectionIsPaused');
          return;
        }
        if (!snapshot.engineConnected) {
          await saySimple('modelUnavailable');
          return;
        }
        const direction = intent.type === 'askLeft' ? 'LEFT' : intent.type === 'askRight' ? 'RIGHT' : 'CENTRE';
        if (intent.type === 'askAhead') {
          await say(
            getDirectionalGuidanceCopy(snapshot.guidance, language),
            getDirectionalGuidanceCopy(snapshot.guidance, 'en-IN')
          );
          return;
        }
        const spatialObjects = snapshot.guidance.zones[direction].objects;
        const objects = spatialObjects.length > 0
          ? spatialObjects.map((item) => item.objectName)
          : snapshot.detections
            .filter((item) => item.direction === direction)
            .map((item) => item.objectName);
        const directionEn = direction === 'LEFT' ? 'on your left' : direction === 'RIGHT' ? 'on your right' : 'ahead';
        const directionTa = direction === 'LEFT' ? 'உங்கள் இடது பக்கத்தில்' : direction === 'RIGHT' ? 'உங்கள் வலது பக்கத்தில்' : 'உங்களுக்கு முன்னால்';
        if (objects.length === 0) {
          await say(
            copy.noObjectsInDirection(language === 'ta-IN' ? directionTa : directionEn),
            english.noObjectsInDirection(directionEn)
          );
          return;
        }
        const names = [...new Set(objects.map((name) => localizeObjectName(name, language)))].join(', ');
        const englishNames = [...new Set(objects.map((name) => localizeObjectName(name, 'en-IN')))].join(', ');
        await say(
          copy.objectsInDirection(language === 'ta-IN' ? directionTa : directionEn, names),
          english.objectsInDirection(directionEn, englishNames)
        );
        return;
      }
      case 'askNear': {
        if (!snapshot.walking) {
          await saySimple('startDetectionFirst');
          return;
        }
        if (snapshot.paused) {
          await saySimple('detectionIsPaused');
          return;
        }
        const current = snapshot.detections[0];
        if (!snapshot.engineConnected) {
          await saySimple('modelUnavailable');
        } else if (!current || current.proximity === 'UNKNOWN') {
          await saySimple('proximityUnknown');
        } else {
          const name = localizeObjectName(current.objectName, language);
          const englishName = localizeObjectName(current.objectName, 'en-IN');
          await say(
            copy.approximateProximity(name, current.proximity),
            english.approximateProximity(englishName, current.proximity)
          );
        }
        return;
      }
      case 'repeatWarning': {
        const warning = lastWarningRef.current;
        if (!warning) await saySimple('noRecentWarning');
        else await say(
          localizeHazardWarning(warning, language),
          localizeHazardWarning(warning, 'en-IN')
        );
        return;
      }
      case 'whereAmI': {
        const location = await getCurrentGpsCoordinates(true);
        if (!location.coords) {
          const key = location.permissionStatus === 'denied' ? 'locationPermissionDenied' : 'gpsUnavailable';
          await saySimple(key);
        } else {
          const lat = location.coords.latitude.toFixed(5);
          const lon = location.coords.longitude.toFixed(5);
          await say(copy.currentLocation(lat, lon), english.currentLocation(lat, lon));
        }
        return;
      }
      case 'nearbyHazards': {
        const location = await getCurrentGpsCoordinates(true);
        if (!location.coords) {
          await saySimple(location.permissionStatus === 'denied' ? 'locationPermissionDenied' : 'gpsUnavailable');
          return;
        }
        let hazards: BackendHazardRecord[];
        try {
          hazards = await fetchNearbyHazards(location.coords, 500);
        } catch {
          await saySimple('backendUnavailable');
          return;
        }
        if (hazards.length === 0) {
          await saySimple('noNearbyHazards');
          return;
        }
        const details = formatNearbyHazards(hazards, language);
        const englishDetails = formatNearbyHazards(hazards, 'en-IN');
        await say(copy.nearbyHazards(hazards.length, details), english.nearbyHazards(hazards.length, englishDetails));
        return;
      }
      case 'directions':
        await saySimple('directionsUnavailable');
        return;
      case 'goHome':
        if (!voiceNavigationRef.isReady()) await saySimple('navigationUnavailable');
        else {
          voiceNavigationRef.navigate('Home');
          await sayLocalized('Opening home.', 'முகப்பு திறக்கப்படுகிறது.');
        }
        return;
      case 'openHistory':
        await navigateRef.current('History', language, 'detection history', 'கண்டறிதல் வரலாறு');
        return;
      case 'openMap':
        await navigateRef.current('AccessibilityMap', language, 'the accessibility map', 'அணுகல் வரைபடம்');
        return;
      case 'openSettings':
        await navigateRef.current('Settings', language, 'settings', 'அமைப்புகள்');
        return;
      case 'goBack':
        if (!voiceNavigationRef.isReady()) await saySimple('navigationUnavailable');
        else if (voiceNavigationRef.canGoBack()) {
          voiceNavigationRef.goBack();
          await sayLocalized('Going back.', 'முந்தைய திரைக்குச் செல்கிறேன்.');
        } else await saySimple('alreadyHome');
        return;
      case 'speakSlower':
      case 'speakFaster': {
        const rates: AppSettings['speechRate'][] = ['slow', 'normal', 'fast'];
        const current = settingsRef.current.speechRate;
        const index = rates.indexOf(current);
        const nextIndex = intent.type === 'speakSlower' ? Math.max(0, index - 1) : Math.min(rates.length - 1, index + 1);
        if (nextIndex === index) await saySimple(intent.type === 'speakSlower' ? 'rateMinimum' : 'rateMaximum');
        else {
          await applySettingsPatch({ speechRate: rates[nextIndex] });
          await saySimple(intent.type === 'speakSlower' ? 'rateSlower' : 'rateFaster');
        }
        return;
      }
      case 'increaseVolume':
      case 'decreaseVolume': {
        const current = settingsRef.current.alertVolume;
        const next = intent.type === 'increaseVolume'
          ? Math.min(1, Math.round((current + 0.25) * 100) / 100)
          : Math.max(0.25, Math.round((current - 0.25) * 100) / 100);
        if (next === current) await saySimple(intent.type === 'increaseVolume' ? 'volumeMaximum' : 'volumeMinimum');
        else {
          await applySettingsPatch({ alertVolume: next });
          await saySimple(intent.type === 'increaseVolume' ? 'volumeIncreased' : 'volumeDecreased');
        }
        return;
      }
      case 'setLanguage': {
        const nextLanguage: VoiceLanguage = intent.language;
        await applySettingsPatch({ language: nextLanguage });
        const changedCopy = getVoiceCopy(nextLanguage);
        await say(
          nextLanguage === 'ta-IN' ? changedCopy.languageTamil : changedCopy.languageEnglish,
          nextLanguage === 'ta-IN' ? english.languageTamil : english.languageEnglish
        );
        return;
      }
      case 'help':
        await saySimple('help');
        return;
      case 'emergency':
        emergencyStageRef.current = 'confirm-help';
        await saySimple('emergencyConfirm');
        return;
      case 'confirmEmergency':
      case 'confirmCall':
      case 'confirmLocation':
      case 'cancelEmergency':
        await saySimple('unknownCommand');
        return;
      case 'unknown':
        await saySimple('unknownCommand');
        return;
    }
  // Navigation helper is attached to the provider instance below.
  }, [applySettingsPatch, formatNearbyHazards, getCameraControls, muteSpeechOutput, resumeSpeechOutput, say, sayLocalized, waitForControls]);

  const navigate = useCallback(async (
    target: 'History' | 'AccessibilityMap' | 'Settings',
    language: VoiceLanguage,
    englishLabel: string,
    tamilLabel: string
  ) => {
    if (!voiceNavigationRef.isReady()) {
      await sayCopy('navigationUnavailable');
      return;
    }
    if (target === 'History') voiceNavigationRef.navigate('History');
    else if (target === 'AccessibilityMap') voiceNavigationRef.navigate('AccessibilityMap');
    else voiceNavigationRef.navigate('Settings');
    const copy = getVoiceCopy(language);
    const english = getVoiceCopy('en-IN');
    await say(
      copy.navigationConfirmed(language === 'ta-IN' ? tamilLabel : englishLabel),
      english.navigationConfirmed(englishLabel)
    );
  }, [say, sayCopy]);
  navigateRef.current = navigate;

  const executeIntentRef = useRef(executeIntent);
  executeIntentRef.current = executeIntent;

  const processFinalTranscript = useCallback(async (transcript: string) => {
    const normalized = transcript.trim();
    if (!normalized || !enabledRef.current || processingRef.current) return;
    const now = Date.now();
    if (normalized.toLowerCase() === lastCommandRef.current.transcript.toLowerCase() && now - lastCommandRef.current.at < 1800) return;
    lastCommandRef.current = { transcript: normalized, at: now };
    setLastTranscript(normalized);
    setErrorMessage(null);
    processingRef.current = true;
    setPhase('PROCESSING');
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {
      // The recognition session may already have ended.
    }

    const language = normalizeVoiceLanguage(settingsRef.current.language);
    const intent = classifyVoiceCommand(normalized, language, emergencyStageRef.current);
    try {
      await executeIntentRef.current(intent);
    } catch {
      const current = getVoiceCopy(normalizeVoiceLanguage(settingsRef.current.language));
      const fallback = getVoiceCopy('en-IN');
      await say(current.unknownCommand, fallback.unknownCommand);
    } finally {
      processingRef.current = false;
      if (enabledRef.current) {
        setPhase(speakingRef.current ? 'SPEAKING' : 'LISTENING');
        if (!speakingRef.current) scheduleRecognitionRestart(350);
      } else {
        setPhase(speakingRef.current ? 'SPEAKING' : 'IDLE');
      }
    }
  }, [say, setPhase]);
  processTranscriptRef.current = (transcript) => { void processFinalTranscript(transcript); };

  const startRecognition = useCallback(() => {
    if (!enabledRef.current || processingRef.current || speakingRef.current || recognitionStartedRef.current || AppState.currentState !== 'active') return;
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      setMicrophonePermission('unavailable');
      setErrorMessage('Speech recognition requires an Android or iOS development build.');
      setPhase('ERROR');
      return;
    }
    const language = normalizeVoiceLanguage(settingsRef.current.language);
    const supportsContinuous = Platform.OS === 'ios' || Number(Platform.Version) >= 33;
    recognitionStartedRef.current = true;
    try {
      ExpoSpeechRecognitionModule.start({
        lang: language,
        interimResults: true,
        continuous: supportsContinuous,
        maxAlternatives: 1,
        contextualStrings: [
          'start walking mode', 'stop walking mode', 'pause detection', 'resume detection',
          'what is ahead', 'repeat warning', 'find nearby hazards', 'open history',
          'open accessibility map', 'open settings', 'emergency', 'Tamil', 'English',
          'stop speaking', 'be quiet', 'mute assistant', 'resume speaking',
          'start speaking', 'unmute assistant',
          'நடக்கும் முறையை தொடங்கு', 'எச்சரிக்கையை மீண்டும் சொல்', 'அவசரம்',
        ],
      });
    } catch {
      recognitionStartedRef.current = false;
      recoveryAttemptsRef.current += 1;
      const copy = getVoiceCopy(normalizeVoiceLanguage(settingsRef.current.language));
      setErrorMessage(copy.recognitionError);
      setPhase('ERROR');
      scheduleRecognitionRestart(Math.min(1000 * recoveryAttemptsRef.current, 5000));
    }
  }, [setPhase]);
  startRecognitionRef.current = startRecognition;

  function scheduleRecognitionRestart(delayMs: number): void {
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
    if (!enabledRef.current || processingRef.current || speakingRef.current) return;
    restartTimerRef.current = setTimeout(() => {
      restartTimerRef.current = null;
      startRecognitionRef.current();
    }, delayMs);
  }

  const enableVoiceAssistant = useCallback(async () => {
    if (activationPromiseRef.current) return activationPromiseRef.current;
    const activation = (async () => {
      setErrorMessage(null);
      if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
        setMicrophonePermission('unavailable');
        setErrorMessage('Speech recognition requires an Android or iOS development build.');
        setPhase('ERROR');
        return false;
      }
      try {
        let permission = await ExpoSpeechRecognitionModule.getPermissionsAsync();
        if (!permission.granted) {
          permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
        }
        if (!permission.granted) {
          enabledRef.current = false;
          setIsEnabled(false);
          setMicrophonePermission(permission.canAskAgain ? 'unknown' : 'denied');
          setErrorMessage(getVoiceCopy(normalizeVoiceLanguage(settingsRef.current.language)).permissionDenied);
          setPhase('ERROR');
          return false;
        }
        setMicrophonePermission('granted');
        enabledRef.current = true;
        setIsEnabled(true);
        recoveryAttemptsRef.current = 0;
        setPhase('LISTENING');
        scheduleRecognitionRestart(100);
        return true;
      } catch {
        enabledRef.current = false;
        setIsEnabled(false);
        setMicrophonePermission('unavailable');
        setErrorMessage('Speech recognition is unavailable on this device.');
        setPhase('ERROR');
        return false;
      }
    })();
    activationPromiseRef.current = activation;
    try {
      return await activation;
    } finally {
      if (activationPromiseRef.current === activation) activationPromiseRef.current = null;
    }
  }, [setPhase]);

  const refreshVoicePermission = useCallback(async () => {
    if (activationPromiseRef.current || (Platform.OS !== 'android' && Platform.OS !== 'ios')) return;
    try {
      const permission = await ExpoSpeechRecognitionModule.getPermissionsAsync();
      if (permission.granted) {
        setMicrophonePermission('granted');
        enabledRef.current = true;
        setIsEnabled(true);
        setErrorMessage(null);
        if (!processingRef.current && !speakingRef.current) scheduleRecognitionRestart(100);
      } else {
        enabledRef.current = false;
        setIsEnabled(false);
        setMicrophonePermission(permission.canAskAgain ? 'unknown' : 'denied');
        setErrorMessage(getVoiceCopy(normalizeVoiceLanguage(settingsRef.current.language)).permissionDenied);
        setPhase('ERROR');
      }
    } catch {
      // A permission lookup can fail transiently while Android resumes the app.
      // The next foreground transition or the retry action checks again.
    }
  }, [setPhase]);

  useEffect(() => {
    const onStart = () => {
      recognitionStartedRef.current = true;
      recoveryAttemptsRef.current = 0;
      setErrorMessage(null);
      if (enabledRef.current && !processingRef.current && !speakingRef.current) setPhase('LISTENING');
    };
    const onResult = (event: ExpoSpeechRecognitionNativeEventMap['result']) => {
      if (!event.isFinal || speakingRef.current) return;
      const transcript = event.results[0]?.transcript?.trim();
      if (transcript) {
        recoveryAttemptsRef.current = 0;
        processTranscriptRef.current(transcript);
      }
    };
    const onError = (event: ExpoSpeechRecognitionNativeEventMap['error']) => {
      recognitionStartedRef.current = false;
      if (event.error === 'aborted' || !enabledRef.current) return;
      const language = normalizeVoiceLanguage(settingsRef.current.language);
      const copy = getVoiceCopy(language);
      const fallback = getVoiceCopy('en-IN');
      if (event.error === 'not-allowed') {
        enabledRef.current = false;
        setIsEnabled(false);
        setMicrophonePermission('denied');
        setErrorMessage(copy.permissionDenied);
        setPhase('ERROR');
        void say(copy.permissionDenied, fallback.permissionDenied);
        return;
      }
      if (event.error === 'language-not-supported') {
        enabledRef.current = false;
        setIsEnabled(false);
        setErrorMessage(copy.languageUnavailable);
        setPhase('ERROR');
        void say(copy.languageUnavailable, fallback.languageUnavailable);
        return;
      }
      recoveryAttemptsRef.current += 1;
      if (event.error !== 'no-speech' && event.error !== 'speech-timeout') {
        setErrorMessage(copy.recognitionError);
        setPhase('ERROR');
      }
      scheduleRecognitionRestart(Math.min(400 * 2 ** Math.min(recoveryAttemptsRef.current, 4), 5000));
    };
    const onEnd = () => {
      recognitionStartedRef.current = false;
      if (enabledRef.current && !processingRef.current && !speakingRef.current && AppState.currentState === 'active' && !restartTimerRef.current) {
        scheduleRecognitionRestart(250);
      }
    };
    const listeners = [
      ExpoSpeechRecognitionModule.addListener('start', onStart),
      ExpoSpeechRecognitionModule.addListener('result', onResult),
      ExpoSpeechRecognitionModule.addListener('error', onError),
      ExpoSpeechRecognitionModule.addListener('end', onEnd),
    ];
    const unsubscribePlayback = voiceAlertService.subscribe((event) => {
      if (event.speaking) {
        speakingRef.current = true;
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // The recognition session may already have ended.
        }
        setPhase('SPEAKING');
      } else {
        speakingRef.current = false;
        if (enabledRef.current && !processingRef.current) {
          setPhase('LISTENING');
          scheduleRecognitionRestart(250);
        } else if (!processingRef.current) {
          setPhase('IDLE');
        }
      }
      if (event.fellBackToEnglish) {
        setErrorMessage('Tamil text-to-speech is unavailable. This response is spoken in English.');
      }
      if (event.failed) {
        setErrorMessage('Text-to-speech failed. Check the device speech output settings.');
      }
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        recognitionStartedRef.current = false;
        if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // The OS may have stopped speech recognition already.
        }
      } else {
        void refreshVoicePermission();
      }
    });
    return () => {
      listeners.forEach((listener) => listener.remove());
      unsubscribePlayback();
      appStateSubscription.remove();
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      try {
        ExpoSpeechRecognitionModule.abort();
      } catch {
        // Ignore cleanup errors.
      }
    };
  }, [refreshVoicePermission, say, setPhase]);

  // Ask once on startup when needed, and start silently when permission was
  // already granted. Recognition must not wait for an announcement to finish.
  useEffect(() => {
    if (settingsLoaded && AppState.currentState === 'active') {
      void enableVoiceAssistant();
    }
  }, [enableVoiceAssistant, settingsLoaded]);

  const value = useMemo(() => ({
    phase,
    isEnabled,
    isSpeechEnabled,
    microphonePermission,
    errorMessage,
    lastTranscript,
    walkingModeActive,
    detectionPaused,
    enableVoiceAssistant,
    toggleSpeechOutput,
    registerCameraControls,
    updateCameraSnapshot,
  }), [
    phase,
    isEnabled,
    isSpeechEnabled,
    microphonePermission,
    errorMessage,
    lastTranscript,
    walkingModeActive,
    detectionPaused,
    enableVoiceAssistant,
    toggleSpeechOutput,
    registerCameraControls,
    updateCameraSnapshot,
  ]);

  return <VoiceAssistantContextProvider value={value}>{children}</VoiceAssistantContextProvider>;
};
