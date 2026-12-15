/**
 * Core TypeScript domain types for Sidewalk AI – Smart Accessibility Assistant.
 */

import type { VoiceLanguage } from '../voice/VoiceLanguage';

export type HazardDirection = 'LEFT' | 'CENTRE' | 'RIGHT';

export type WarningStatus = 'CRITICAL' | 'WARNING' | 'CAUTION' | 'CLEAR';

export type ProximityLevel = 'NEAR' | 'MEDIUM' | 'FAR' | 'UNKNOWN';

export type AIInferenceMode = 'auto' | 'onnx' | 'backend';

export type DetectionEngineStatus =
  | 'IDLE'
  | 'PAUSED'
  | 'SCANNING'
  | 'OBSTACLE_DETECTED'
  | 'AI_DISCONNECTED'
  | 'MODEL_LOAD_ERROR'
  | 'PERMISSION_DENIED'
  | 'CAMERA_UNAVAILABLE';

/** [x1, y1, x2, y2] in pixel coordinates relative to source frame dimensions */
export type BoundingBox = [number, number, number, number];

export interface CameraFrameInput {
  /** Frame width in pixels */
  width: number;
  /** Frame height in pixels */
  height: number;
  /** Pixel format emitted by camera or preprocessor */
  pixelFormat:
    | 'rgb'
    | 'rgba'
    | 'bgra'
    | 'bgr'
    | 'argb'
    | 'abgr'
    | 'rgbx'
    | 'bgrx'
    | 'xrgb'
    | 'xbgr'
    | 'yuv_420_888'
    | 'jpeg';
  /** Capture timestamp in epoch milliseconds */
  timestampMs: number;
  /** Clockwise camera sensor orientation in degrees */
  rotationDegrees: 0 | 90 | 180 | 270;
  /** Optional raw frame bytes (RGB/RGBA/YUV) */
  rawBytes?: Uint8Array;
  /** Optional captured photo or processed image file URI */
  imageUri?: string;
}

export interface HazardDetection {
  /** Unique identifier for React lists and history storage */
  id: string;
  /** Detected object/hazard label (e.g., 'motorcycle', 'open_manhole', 'person') */
  objectName: string;
  /** Canonical backend hazard category (aligned with backend/config.py) */
  hazardCategory: string;
  /** Confidence score in [0.0, 1.0] */
  confidence: number;
  /** Bounding box coordinates [x1, y1, x2, y2] in frame space */
  bbox: BoundingBox;
  /** Horizontal region derived from bounding box center */
  direction: HazardDirection;
  /** Approximate proximity derived from 2D bbox heuristic */
  proximity: ProximityLevel;
  /** Warning severity level */
  warningStatus: WarningStatus;
  /** Human-readable & TTS-ready warning message */
  warningMessage: string;
  /** Source frame dimensions used to scale bounding boxes onto preview */
  frameWidth: number;
  frameHeight: number;
  /** Optional GPS coordinates attached when reported */
  latitude?: number;
  longitude?: number;
  /** Backend synchronization status */
  backendSyncStatus?: 'synced' | 'failed' | 'no_gps' | 'mock_skipped' | 'local_only';
  /** Detection timestamp in ISO 8601 format */
  detectedAtIso: string;
  /** Explicitly true ONLY for UI-testing fixtures; false for real AI outputs */
  isMockData: boolean;
}

export type AppLanguage =
  | VoiceLanguage
  | 'en-US'
  | 'en-GB'
  | 'es-ES'
  | 'hi-IN'
  | 'fr-FR';

export interface AppSettings {
  voiceAlertsEnabled: boolean;
  alertVolume: number; // 0.0 to 1.0
  language: AppLanguage;
  speechRate: 'slow' | 'normal' | 'fast';
  highContrastBorders: boolean;
  largeTextMode: boolean;
  hapticFeedbackEnabled: boolean;
  reducedMotion?: boolean;
  aiInferenceMode: AIInferenceMode;
  autoReportToBackend: boolean;
  emergencyContactPhone: string;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  voiceAlertsEnabled: true,
  alertVolume: 1.0,
  language: 'en-IN',
  speechRate: 'normal',
  highContrastBorders: true,
  largeTextMode: false,
  hapticFeedbackEnabled: true,
  reducedMotion: false,
  aiInferenceMode: 'auto',
  autoReportToBackend: true,
  emergencyContactPhone: '',
};
