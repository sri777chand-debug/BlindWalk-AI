/**
 * Accessible Text-to-Speech (TTS) service wrapping native Android Speech APIs
 * via `expo-speech`.
 */

import * as Speech from 'expo-speech';
import { AppSettings, WarningStatus } from '../types/detection';

const RATE_MAP: Record<AppSettings['speechRate'], number> = {
  slow: 0.82,
  normal: 1.0,
  fast: 1.22,
};

class VoiceAlertService {
  private lastSpokenAt: Map<string, number> = new Map();
  private cooldownMs = 3000;
  private lastMessage: string = '';

  getLastAnnouncement(): string {
    return this.lastMessage;
  }

  async speakAlert(
    message: string,
    status: WarningStatus,
    settings: AppSettings,
    dedupKey?: string
  ): Promise<boolean> {
    if (!settings.voiceAlertsEnabled || !message.trim()) {
      return false;
    }

    const key = dedupKey ?? message;
    const now = Date.now();
    const prev = this.lastSpokenAt.get(key);
    if (prev !== undefined && now - prev < this.cooldownMs) {
      return false;
    }
    this.lastSpokenAt.set(key, now);
    this.lastMessage = message.trim();

    try {
      if (status === 'CRITICAL') {
        await Speech.stop();
      }
      Speech.speak(message, {
        language: settings.language,
        volume: settings.alertVolume,
        rate: RATE_MAP[settings.speechRate] ?? 1.0,
        pitch: 1.0,
      });
      return true;
    } catch {
      return false;
    }
  }

  async speakAnnouncement(message: string, settings: AppSettings): Promise<void> {
    if (!settings.voiceAlertsEnabled || !message.trim()) {
      return;
    }
    this.lastMessage = message.trim();
    try {
      await Speech.stop();
      Speech.speak(message, {
        language: settings.language,
        volume: settings.alertVolume,
        rate: RATE_MAP[settings.speechRate] ?? 1.0,
      });
    } catch {
      // Fail silently if native TTS engine is unavailable in test/web env
    }
  }

  async stop(): Promise<void> {
    try {
      await Speech.stop();
    } catch {
      // Ignore stop errors when idle
    }
  }
}

export const voiceAlertService = new VoiceAlertService();

