/**
 * Priority-aware Text-to-Speech service. Voice commands and hazard warnings
 * share one queue so the native TTS engine never runs overlapping sessions.
 */

import * as Speech from 'expo-speech';
import { AppSettings, WarningStatus } from '../types/detection';

const RATE_MAP: Record<AppSettings['speechRate'], number> = {
  slow: 0.78,
  normal: 1.0,
  fast: 1.18,
};

export interface SpeechPlaybackEvent {
  speaking: boolean;
  fellBackToEnglish?: boolean;
  failed?: boolean;
}

type PlaybackListener = (event: SpeechPlaybackEvent) => void;

interface SpeechTask {
  id: number;
  message: string;
  fallbackMessage?: string;
  settings: AppSettings;
  priority: number;
  resolve: (spoken: boolean) => void;
}

class VoiceAlertService {
  private readonly lastSpokenAt = new Map<string, number>();
  private readonly listeners = new Set<PlaybackListener>();
  private readonly queue: SpeechTask[] = [];
  private activeTask: SpeechTask | null = null;
  private nextId = 1;
  private cooldownMs = 3000;
  private stopping = false;
  private speechEnabled = true;
  private hasAnnouncedTamilFallback = false;
  private availableVoices: Awaited<ReturnType<typeof Speech.getAvailableVoicesAsync>> | null = null;

  subscribe(listener: PlaybackListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get isSpeechEnabled(): boolean {
    return this.speechEnabled;
  }

  /** Disable all speech output and synchronously clear pending playback. */
  setSpeechEnabled(enabled: boolean): void {
    this.speechEnabled = enabled;
    if (!enabled) {
      void this.stop();
    } else if (!this.stopping) {
      void this.pump();
    }
  }

  async speakAlert(
    message: string,
    status: WarningStatus,
    settings: AppSettings,
    dedupKey?: string,
    fallbackMessage?: string
  ): Promise<boolean> {
    if (!this.speechEnabled || !settings.voiceAlertsEnabled || !message.trim()) return false;

    const key = dedupKey ?? message;
    const now = Date.now();
    const previous = this.lastSpokenAt.get(key);
    if (previous !== undefined && now - previous < this.cooldownMs) return false;
    this.lastSpokenAt.set(key, now);

    const priority = status === 'CRITICAL' ? 100 : status === 'WARNING' ? 50 : 20;
    return this.enqueue(message, settings, priority, fallbackMessage);
  }

  /** User-facing assistant response; it remains available if hazard alerts are muted. */
  speakResponse(
    message: string,
    settings: AppSettings,
    fallbackMessage?: string
  ): Promise<boolean> {
    if (!this.speechEnabled || !message.trim()) return Promise.resolve(false);
    return this.enqueue(message, settings, 40, fallbackMessage);
  }

  /** Existing announcement API used by touch controls and settings previews. */
  async speakAnnouncement(
    message: string,
    settings: AppSettings,
    fallbackMessage?: string
  ): Promise<void> {
    if (!this.speechEnabled || !settings.voiceAlertsEnabled || !message.trim()) return;
    await this.enqueue(message, settings, 30, fallbackMessage);
  }

  private enqueue(
    message: string,
    settings: AppSettings,
    priority: number,
    fallbackMessage?: string
  ): Promise<boolean> {
    if (!this.speechEnabled) return Promise.resolve(false);
    return new Promise((resolve) => {
      const task: SpeechTask = {
        id: this.nextId++,
        message,
        fallbackMessage,
        settings,
        priority,
        resolve,
      };
      this.queue.push(task);
      this.queue.sort((left, right) => right.priority - left.priority || left.id - right.id);

      if (this.activeTask && priority > this.activeTask.priority) {
        this.interruptActiveTask();
      } else {
        void this.pump();
      }
    });
  }

  private interruptActiveTask(): void {
    const interrupted = this.activeTask;
    this.activeTask = null;
    interrupted?.resolve(false);
    this.stopping = true;
    void Speech.stop()
      .catch(() => undefined)
      .finally(() => {
        this.stopping = false;
        this.emit({ speaking: false });
        void this.pump();
      });
  }

  private async pump(): Promise<void> {
    if (!this.speechEnabled || this.activeTask || this.stopping) return;
    const task = this.queue.shift();
    if (!task) return;
    this.activeTask = task;

    let text = task.message;
    let language = task.settings.language;
    let fellBackToEnglish = false;
    if (language === 'ta-IN' && task.fallbackMessage) {
      try {
        this.availableVoices ??= await Speech.getAvailableVoicesAsync();
        const hasTamilVoice = this.availableVoices.some((voice) =>
          voice.language?.toLocaleLowerCase().startsWith('ta')
        );
        if (this.availableVoices.length > 0 && !hasTamilVoice) {
          text = this.hasAnnouncedTamilFallback
            ? task.fallbackMessage
            : `Tamil speech is unavailable. Speaking in English. ${task.fallbackMessage}`;
          this.hasAnnouncedTamilFallback = true;
          language = 'en-IN';
          fellBackToEnglish = true;
        }
      } catch {
        // Let the platform TTS engine attempt the selected language.
      }
    }

    if (this.activeTask !== task) return;
    this.emit({ speaking: true, fellBackToEnglish });
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    const finish = (spoken: boolean, failed = false) => {
      if (this.activeTask !== task) return;
      if (watchdog) clearTimeout(watchdog);
      this.activeTask = null;
      task.resolve(spoken);
      this.emit({ speaking: false, failed });
      void this.pump();
    };

    let triedEnglishFallback = fellBackToEnglish;
    const speakText = (spokenText: string, spokenLanguage: string) => {
      if (watchdog) clearTimeout(watchdog);
      const wordCount = spokenText.trim().split(/\s+/).length;
      watchdog = setTimeout(() => {
        if (this.activeTask === task) {
          void Speech.stop().catch(() => undefined);
          finish(false, true);
        }
      }, Math.min(90000, Math.max(15000, wordCount * 750)));
      try {
        Speech.speak(spokenText, {
          language: spokenLanguage,
          volume: task.settings.alertVolume,
          rate: RATE_MAP[task.settings.speechRate] ?? 1,
          pitch: 1,
          onDone: () => finish(true),
          onStopped: () => finish(false),
          onError: () => {
            if (!triedEnglishFallback && task.settings.language === 'ta-IN' && task.fallbackMessage) {
              triedEnglishFallback = true;
              this.hasAnnouncedTamilFallback = true;
              this.emit({ speaking: true, fellBackToEnglish: true });
              speakText(
                `Tamil speech is unavailable. Speaking in English. ${task.fallbackMessage}`,
                'en-IN'
              );
            } else {
              finish(false, true);
            }
          },
        });
      } catch {
        if (!triedEnglishFallback && task.settings.language === 'ta-IN' && task.fallbackMessage) {
          triedEnglishFallback = true;
          this.hasAnnouncedTamilFallback = true;
          this.emit({ speaking: true, fellBackToEnglish: true });
          speakText(
            `Tamil speech is unavailable. Speaking in English. ${task.fallbackMessage}`,
            'en-IN'
          );
        } else {
          finish(false, true);
        }
      }
    };
    speakText(text, language);
  }

  private emit(event: SpeechPlaybackEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }

  async stop(): Promise<void> {
    const active = this.activeTask;
    this.activeTask = null;
    active?.resolve(false);
    this.queue.splice(0).forEach((task) => task.resolve(false));
    this.stopping = true;
    try {
      await Speech.stop();
    } catch {
      // Ignore stop errors when idle or when the native engine is unavailable.
    } finally {
      this.stopping = false;
      this.emit({ speaking: false });
    }
  }
}

export const voiceAlertService = new VoiceAlertService();
