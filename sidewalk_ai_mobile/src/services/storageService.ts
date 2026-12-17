/**
 * Local persistence for user settings and hazard detection history using AsyncStorage.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppSettings,
  DEFAULT_APP_SETTINGS,
  HazardDetection,
} from '../types/detection';

const SETTINGS_STORAGE_KEY = '@sidewalk_ai/settings_v1';
const HISTORY_STORAGE_KEY = '@sidewalk_ai/history_v1';
const MAX_HISTORY_ITEMS = 100;

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_APP_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      // Inference method is always selected automatically (ONNX Mobile first, Flask fallback).
      aiInferenceMode: 'auto',
      language: parsed.language === 'ta-IN' ? 'ta-IN' : 'en-IN',
      emergencyContactPhone:
        typeof parsed.emergencyContactPhone === 'string'
          ? parsed.emergencyContactPhone.trim()
          : '',
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const normalized: AppSettings = {
    ...settings,
    aiInferenceMode: 'auto',
    emergencyContactPhone: settings.emergencyContactPhone.trim(),
  };
  await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
}

export async function loadSavedEmergencyContact(): Promise<string> {
  const settings = await loadSettings();
  return settings.emergencyContactPhone.trim();
}

export async function loadDetectionHistory(): Promise<HazardDetection[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as HazardDetection[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendDetectionHistory(
  detections: HazardDetection[]
): Promise<HazardDetection[]> {
  if (detections.length === 0) {
    return loadDetectionHistory();
  }
  const existing = await loadDetectionHistory();
  const updated = [...detections, ...existing].slice(0, MAX_HISTORY_ITEMS);
  await AsyncStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export async function clearDetectionHistory(): Promise<void> {
  await AsyncStorage.removeItem(HISTORY_STORAGE_KEY);
}

