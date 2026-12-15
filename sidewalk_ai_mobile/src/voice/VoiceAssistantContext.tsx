import { createContext, useContext } from 'react';
import type { HazardDetection } from '../types/detection';
import type { DirectionalGuidance } from '../ai/directionalDecisionEngine';

export type VoiceAssistantPhase =
  | 'IDLE'
  | 'LISTENING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'ERROR';

export type MicrophonePermissionState = 'unknown' | 'granted' | 'denied' | 'unavailable';

export interface CameraActionResult {
  ok: boolean;
  reason?: 'camera-permission' | 'camera-unavailable' | 'model-unavailable';
}

export interface VoiceCameraControls {
  start: (suppressAnnouncement?: boolean) => Promise<CameraActionResult>;
  stop: (suppressAnnouncement?: boolean) => Promise<void>;
  pause: (suppressAnnouncement?: boolean) => void;
  resume: (suppressAnnouncement?: boolean) => Promise<boolean>;
}

export interface VoiceCameraSnapshot {
  walking: boolean;
  paused: boolean;
  engineConnected: boolean;
  detections: HazardDetection[];
  latestDetection: HazardDetection | null;
  guidance: DirectionalGuidance;
}

interface VoiceAssistantContextValue {
  phase: VoiceAssistantPhase;
  isEnabled: boolean;
  isSpeechEnabled: boolean;
  microphonePermission: MicrophonePermissionState;
  errorMessage: string | null;
  lastTranscript: string;
  walkingModeActive: boolean;
  detectionPaused: boolean;
  enableVoiceAssistant: () => Promise<boolean>;
  toggleSpeechOutput: () => void;
  registerCameraControls: (controls: VoiceCameraControls) => () => void;
  updateCameraSnapshot: (snapshot: VoiceCameraSnapshot) => void;
}

const VoiceAssistantContext = createContext<VoiceAssistantContextValue | null>(null);

export const VoiceAssistantContextProvider = VoiceAssistantContext.Provider;

export function useVoiceAssistant(): VoiceAssistantContextValue {
  const value = useContext(VoiceAssistantContext);
  if (!value) {
    throw new Error('useVoiceAssistant must be used within VoiceAssistantProvider.');
  }
  return value;
}
