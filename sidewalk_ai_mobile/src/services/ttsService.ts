/**
 * Priority-aware Text-to-Speech service. Voice commands and hazard warnings
 * share one queue so the native TTS engine never runs overlapping sessions.
 */

import type * as Speech from 'expo-speech';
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

export interface SpeechDriver {
  speak: (text: string, options: Speech.SpeechOptions) => void;
  stop: () => Promise<void>;
  getAvailableVoicesAsync: () => Promise<Speech.Voice[]>;
}

const isDevLoggingEnabled = (): boolean =>
  (globalThis as { __DEV__?: boolean }).__DEV__ === true;

let defaultSpeechDriver: SpeechDriver | null = null;

function getExpoSpeechDriver(): SpeechDriver {
  if (!defaultSpeechDriver) {
    // Lazy require avoids loading Expo native runtime during Node unit tests.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoSpeech = require('expo-speech') as typeof Speech;
    defaultSpeechDriver = {
      speak: (text, options) => expoSpeech.speak(text, options),
      stop: () => expoSpeech.stop(),
      getAvailableVoicesAsync: () => expoSpeech.getAvailableVoicesAsync(),
    };
  }
  return defaultSpeechDriver;
}

type PlaybackListener = (event: SpeechPlaybackEvent) => void;

interface SpeechTask {
  id: number;
  category: 'alert' | 'response';
  dedupKey?: string;
  isGenericStatus?: boolean;
  message: string;
  fallbackMessage?: string;
  settings: AppSettings;
  priority: number;
  resolve: (spoken: boolean) => void;
}

class VoiceAlertService {
  private readonly lastSpokenAt = new Map<string, number>();
  private lastAnnouncedDedupKey: string | null = null;
  private readonly listeners = new Set<PlaybackListener>();
  private readonly queue: SpeechTask[] = [];
  private activeTask: SpeechTask | null = null;
  private speechDriverOverride: SpeechDriver | null = null;
  private nextId = 1;
  private cooldownMs = 3000;
  private stopping = false;
  private speechEnabled = true;
  private hasAnnouncedTamilFallback = false;
  private availableVoices: Speech.Voice[] | null = null;
  private lastMessage = '';

  private get driver(): SpeechDriver {
    return this.speechDriverOverride ?? getExpoSpeechDriver();
  }

  getLastAnnouncement(): string {
    return this.lastMessage;
  }

  setSpeechDriverForTesting(driver?: SpeechDriver): void {
    this.speechDriverOverride = driver ?? null;
    this.availableVoices = null;
    this.hasAnnouncedTamilFallback = false;
  }

  resetForTesting(): void {
    this.activeTask = null;
    this.queue.splice(0);
    this.lastSpokenAt.clear();
    this.lastAnnouncedDedupKey = null;
    this.stopping = false;
    this.speechEnabled = true;
    this.hasAnnouncedTamilFallback = false;
    this.availableVoices = null;
    this.lastMessage = '';
  }

  clearAlertCooldowns(): void {
    this.lastSpokenAt.clear();
    this.lastAnnouncedDedupKey = null;
  }

  private logSuppression(key: string, reason: string): void {
    if (isDevLoggingEnabled()) {
      console.debug('[BlindWalk][TTS] suppressed', { key, reason });
    }
  }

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
    fallbackMessage?: string,
    options?: { isGenericStatus?: boolean }
  ): Promise<boolean> {
    const key = dedupKey ?? message;
    if (!this.speechEnabled) {
      this.logSuppression(key, 'speech-disabled');
      return false;
    }
    if (!settings.voiceAlertsEnabled) {
      this.logSuppression(key, 'voice-alerts-disabled');
      return false;
    }
    if (!message.trim()) {
      this.logSuppression(key, 'empty-message');
      return false;
    }

    const now = Date.now();
    const previous = this.lastSpokenAt.get(key);
    if (
      this.lastAnnouncedDedupKey === key &&
      previous !== undefined &&
      now - previous < this.cooldownMs
    ) {
      this.logSuppression(key, 'tts-cooldown');
      return false;
    }

    const priority = status === 'CRITICAL' ? 100 : status === 'WARNING' ? 50 : 20;
    return this.enqueue({
      category: 'alert',
      dedupKey: key,
      isGenericStatus: options?.isGenericStatus,
      message,
      fallbackMessage,
      settings,
      priority,
    });
  }

  /** User-facing assistant response; it remains available if hazard alerts are muted. */
  speakResponse(
    message: string,
    settings: AppSettings,
    fallbackMessage?: string,
    options?: { isGenericStatus?: boolean }
  ): Promise<boolean> {
    if (!this.speechEnabled || !message.trim()) return Promise.resolve(false);
    return this.enqueue({
      category: 'response',
      isGenericStatus: options?.isGenericStatus,
      message,
      fallbackMessage,
      settings,
      priority: 40,
    });
  }

  /** Existing announcement API used by touch controls and settings previews. */
  async speakAnnouncement(
    message: string,
    settings: AppSettings,
    fallbackMessage?: string
  ): Promise<void> {
    if (!this.speechEnabled || !settings.voiceAlertsEnabled || !message.trim()) return;
    await this.enqueue({
      category: 'response',
      message,
      fallbackMessage,
      settings,
      priority: 30,
    });
  }

  private enqueue(
    input: Omit<SpeechTask, 'id' | 'resolve'>
  ): Promise<boolean> {
    if (!this.speechEnabled) return Promise.resolve(false);
    return new Promise((resolve) => {
      const task: SpeechTask = {
        id: this.nextId++,
        ...input,
        resolve,
      };

      // Never let stale queued hazard alerts pile up behind an active utterance.
      if (task.category === 'alert') {
        for (let i = this.queue.length - 1; i >= 0; i -= 1) {
          const queued = this.queue[i];
          if (queued.category === 'alert') {
            this.queue.splice(i, 1);
            this.logSuppression(queued.dedupKey ?? queued.message, 'superseded-in-queue');
            queued.resolve(false);
          }
        }
      }

      this.queue.push(task);
      this.queue.sort((left, right) => right.priority - left.priority || left.id - right.id);

      const shouldInterrupt =
        this.activeTask !== null &&
        (task.priority > this.activeTask.priority ||
          (task.category === 'alert' &&
            Boolean(this.activeTask.isGenericStatus) &&
            !task.isGenericStatus &&
            task.dedupKey !== this.activeTask.dedupKey));

      if (shouldInterrupt) {
        this.interruptActiveTask();
      } else {
        void this.pump();
      }
    });
  }

  private interruptActiveTask(): void {
    const interrupted = this.activeTask;
    this.activeTask = null;
    if (interrupted) {
      this.logSuppression(interrupted.dedupKey ?? interrupted.message, 'interrupted-by-higher-priority');
      interrupted.resolve(false);
    }
    this.stopping = true;
    void this.driver.stop()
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
        this.availableVoices ??= await this.driver.getAvailableVoicesAsync();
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
      if (spoken && task.category === 'alert' && task.dedupKey) {
        this.lastSpokenAt.set(task.dedupKey, Date.now());
        this.lastAnnouncedDedupKey = task.dedupKey;
      }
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
          void this.driver.stop().catch(() => undefined);
          finish(false, true);
        }
      }, Math.min(90000, Math.max(15000, wordCount * 750)));
      if (isDevLoggingEnabled()) {
        console.debug('[BlindWalk][TTS] invoke', {
          text: spokenText,
          language: spokenLanguage,
          priority: task.priority,
          category: task.category,
          dedupKey: task.dedupKey,
        });
      }
      this.lastMessage = spokenText.trim();
      try {
        this.driver.speak(spokenText, {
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
      await this.driver.stop();
    } catch {
      // Ignore stop errors when idle or when the native engine is unavailable.
    } finally {
      this.stopping = false;
      this.emit({ speaking: false });
    }
  }
}

export const voiceAlertService = new VoiceAlertService();
