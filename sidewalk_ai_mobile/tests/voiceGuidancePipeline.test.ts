import assert from 'node:assert/strict';
import test from 'node:test';
import type * as Speech from 'expo-speech';
import { mapRawDetectionToHazard, type RawAIDetectionInput } from '../src/ai/aiIntegration';
import {
  DirectionalDecisionEngine,
  GuidanceAnnouncementGate,
} from '../src/ai/directionalDecisionEngine';
import { postprocessYoloOnnxOutput } from '../src/ai/yoloPostprocess';
import { voiceAlertService, type SpeechDriver } from '../src/services/ttsService';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '../src/types/detection';
import { getDirectionalGuidanceCopy } from '../src/voice/locales';

const FRAME_W = 900;
const FRAME_H = 600;

interface RecordedSpeechCall {
  text: string;
  options: Speech.SpeechOptions;
}

function createFakeSpeechDriver(options: {
  voices?: Speech.Voice[];
  autoComplete?: boolean;
} = {}) {
  const calls: RecordedSpeechCall[] = [];
  const pendingCallbacks: Speech.SpeechOptions[] = [];
  let stopCount = 0;

  const driver: SpeechDriver = {
    speak(text, speechOptions) {
      calls.push({ text, options: speechOptions });
      if (options.autoComplete ?? true) {
        queueMicrotask(() => speechOptions.onDone?.());
      } else {
        pendingCallbacks.push(speechOptions);
      }
    },
    async stop() {
      stopCount += 1;
      const active = pendingCallbacks.shift();
      active?.onStopped?.();
    },
    async getAvailableVoicesAsync() {
      return options.voices ?? [
        { identifier: 'en-in', name: 'English India', quality: 'Default' as Speech.VoiceQuality, language: 'en-IN' },
        { identifier: 'ta-in', name: 'Tamil India', quality: 'Default' as Speech.VoiceQuality, language: 'ta-IN' },
      ];
    },
  };

  return {
    driver,
    calls,
    get stopCount() {
      return stopCount;
    },
    finishNext() {
      const next = pendingCallbacks.shift();
      next?.onDone?.();
    },
  };
}

function makeHarness(
  settingsOverrides: Partial<AppSettings> = {},
  driverOptions: { voices?: Speech.Voice[]; autoComplete?: boolean } = {}
) {
  const fakeSpeech = createFakeSpeechDriver(driverOptions);
  voiceAlertService.resetForTesting();
  voiceAlertService.setSpeechDriverForTesting(fakeSpeech.driver);

  const engine = new DirectionalDecisionEngine();
  const gate = new GuidanceAnnouncementGate(8000);
  const settings: AppSettings = { ...DEFAULT_APP_SETTINGS, ...settingsOverrides };

  async function processFrame(
    rawInputs: RawAIDetectionInput[],
    nowMs = Date.now(),
    frameWidth = FRAME_W,
    frameHeight = FRAME_H
  ) {
    const detections = rawInputs.map((raw) =>
      mapRawDetectionToHazard(raw, frameWidth, frameHeight, false)
    );
    const guidance = engine.update(detections, frameWidth, frameHeight, true);
    const decision = gate.evaluate(
      guidance,
      voiceAlertService.isSpeechEnabled,
      settings.voiceAlertsEnabled,
      nowMs
    );

    let spoken = false;
    if (decision.announce && guidance.priority && guidance.announcementKey) {
      const msg = getDirectionalGuidanceCopy(guidance, settings.language);
      const fallback = getDirectionalGuidanceCopy(guidance, 'en-IN');
      const isGenericStatus = !guidance.primaryObject && (
        guidance.kind === 'NO_OBSTACLES' ||
        guidance.kind === 'UNCERTAIN_STOP' ||
        guidance.kind === 'ASSESSING'
      );
      spoken = await voiceAlertService.speakAlert(
        msg,
        guidance.priority,
        settings,
        `${settings.language}:${guidance.announcementKey}`,
        fallback,
        { isGenericStatus }
      );
      if (spoken) {
        gate.markAnnounced(guidance, nowMs);
      }
    }

    return { detections, guidance, decision, spoken };
  }

  return { fakeSpeech, engine, gate, settings, processFrame };
}

test('YOLO ONNX output for Person on LEFT flows through to exact Speech.speak text', async () => {
  const { fakeSpeech, processFrame } = makeHarness();
  const labels = { '0': 'person', '56': 'chair' };
  const numAnchors = 1;
  const tensor = new Float32Array(6 * numAnchors);
  // Person at cx=110 (LEFT of 640), cy=300, bw=140, bh=320, conf=0.88
  tensor[0] = 110;
  tensor[1] = 300;
  tensor[2] = 140;
  tensor[3] = 320;
  tensor[4] = 0.88;
  tensor[5] = 0.05;

  const raw = postprocessYoloOnnxOutput(tensor, [1, 6, 1], labels, 900, 600, 0.35, 0.45, 640);
  assert.equal(raw.length, 1);
  assert.equal(raw[0].objectName, 'person');

  // Frame 1 (stabilizing): still announces Person on left instead of generic fallback
  await processFrame(raw, 1000);
  assert.match(fakeSpeech.calls[0].text, /^Person detected on your left\./);
  assert.equal(fakeSpeech.calls[0].options.language, 'en-IN');

  // Frame 2 (stabilized MOVE_RIGHT_IF_SAFE): announces Person on left + Move right
  await processFrame(raw, 2000);
  assert.match(fakeSpeech.calls[1].text, /^Person detected on your left\. Move right/);
});

test('Person on RIGHT, Person in CENTRE, Chair on LEFT, and Car on RIGHT reach TTS with exact labels and directions', async () => {
  const scenarios: { raw: RawAIDetectionInput; pattern: RegExp }[] = [
    {
      raw: { objectName: 'person', confidence: 0.89, bbox: [700, 120, 860, 420] },
      pattern: /^Person detected on your right\. Move left/,
    },
    {
      raw: { objectName: 'person', confidence: 0.91, bbox: [330, 100, 570, 480] },
      pattern: /^Person detected directly ahead\. Stop(?: immediately)?\./,
    },
    {
      raw: { objectName: 'chair', confidence: 0.85, bbox: [40, 200, 180, 400] },
      pattern: /^Chair detected on your left\. Move right/,
    },
    {
      raw: { objectName: 'car', confidence: 0.93, bbox: [680, 180, 870, 420] },
      pattern: /^Car detected on your right\. Move left/,
    },
  ];

  for (const scenario of scenarios) {
    const { fakeSpeech, processFrame } = makeHarness();
    await processFrame([scenario.raw], 1000);
    await processFrame([scenario.raw], 2000);
    const lastCall = fakeSpeech.calls.at(-1);
    assert.ok(lastCall, `Expected TTS call for ${scenario.raw.objectName}`);
    assert.match(lastCall.text, scenario.pattern);
  }
});

test('Multiple objects prioritize most relevant obstacle and announce multiple-obstacles guidance', async () => {
  const { fakeSpeech, processFrame } = makeHarness();
  const detections: RawAIDetectionInput[] = [
    { objectName: 'chair', confidence: 0.96, bbox: [30, 260, 130, 380] },
    { objectName: 'person', confidence: 0.84, bbox: [310, 80, 590, 520] },
  ];

  await processFrame(detections, 1000);
  await processFrame(detections, 2000);
  const lastCall = fakeSpeech.calls.at(-1);
  assert.ok(lastCall);
  assert.match(lastCall.text, /Multiple obstacles detected ahead\./);
  assert.match(lastCall.text, /Person detected directly ahead\./);
});

test('Low-confidence detections do not invent certainty, while high-confidence primary object is preserved alongside noise', async () => {
  // Pure low-confidence detection stays generic & uncertain
  const lowOnly = makeHarness();
  await lowOnly.processFrame([{ objectName: 'chair', confidence: 0.41, bbox: [40, 100, 180, 300] }], 1000);
  await lowOnly.processFrame([{ objectName: 'chair', confidence: 0.41, bbox: [40, 100, 180, 300] }], 2000);
  assert.equal(lowOnly.fakeSpeech.calls.length > 0, true);
  assert.match(lowOnly.fakeSpeech.calls.at(-1)!.text, /^Unable to determine a safe direction/);

  // High-confidence Person on LEFT + low-confidence noise on RIGHT still names Person on LEFT and stops safely
  const mixed = makeHarness();
  const mixedDetections: RawAIDetectionInput[] = [
    { objectName: 'person', confidence: 0.88, bbox: [50, 100, 200, 420] },
    { objectName: 'chair', confidence: 0.42, bbox: [680, 150, 820, 350] },
  ];
  await mixed.processFrame(mixedDetections, 1000);
  await mixed.processFrame(mixedDetections, 2000);
  const lastMixed = mixed.fakeSpeech.calls.at(-1)!;
  assert.match(lastMixed.text, /^Person detected on your left\. Stop\./);
  assert.doesNotMatch(lastMixed.text, /Move right/);
});

test('Missing or generic object labels never invent a class name', async () => {
  const { fakeSpeech, processFrame } = makeHarness();
  const missing: RawAIDetectionInput[] = [
    { objectName: 'obstacle', confidence: 0.9, bbox: [40, 100, 180, 300] },
  ];
  await processFrame(missing, 1000);
  await processFrame(missing, 2000);
  const lastCall = fakeSpeech.calls.at(-1)!;
  assert.match(lastCall.text, /^An obstacle is detected on your left\./);
  assert.doesNotMatch(lastCall.text, /Person|Chair|Car/);
});

test('Duplicate announcements are suppressed while changed object in same zone and changed direction announce immediately', async () => {
  const { fakeSpeech, processFrame } = makeHarness();
  const chairLeft: RawAIDetectionInput = { objectName: 'chair', confidence: 0.89, bbox: [40, 120, 180, 320] };
  const benchLeft: RawAIDetectionInput = { objectName: 'bench', confidence: 0.89, bbox: [40, 120, 180, 320] };
  const benchRight: RawAIDetectionInput = { objectName: 'bench', confidence: 0.89, bbox: [700, 120, 840, 320] };

  await processFrame([chairLeft], 1000);
  await processFrame([chairLeft], 2000);
  const countAfterChair = fakeSpeech.calls.length;

  // Same object & zone within cooldown -> suppressed
  const dup = await processFrame([chairLeft], 3000);
  assert.equal(dup.decision.announce, false);
  assert.equal(dup.decision.reason, 'duplicate-within-cooldown');
  assert.equal(fakeSpeech.calls.length, countAfterChair);

  // Changed object in the same zone -> announced immediately
  await processFrame([benchLeft], 3500);
  await processFrame([benchLeft], 4500);
  assert.ok(fakeSpeech.calls.some((call) => /^Bench detected on your left\./.test(call.text)));

  // Changed direction for the same object -> announced immediately
  await processFrame([benchRight], 5000);
  await processFrame([benchRight], 6000);
  assert.ok(fakeSpeech.calls.some((call) => /^Bench detected on your right\./.test(call.text)));
});

test('Tamil and English speech both reach TTS with the selected locale and translated labels', async () => {
  const en = makeHarness({ language: 'en-IN' });
  await en.processFrame([{ objectName: 'bicycle', confidence: 0.9, bbox: [40, 120, 180, 320] }], 1000);
  await en.processFrame([{ objectName: 'bicycle', confidence: 0.9, bbox: [40, 120, 180, 320] }], 2000);
  const enCall = en.fakeSpeech.calls.at(-1)!;
  assert.equal(enCall.options.language, 'en-IN');
  assert.match(enCall.text, /^Bicycle detected on your left\./);

  const ta = makeHarness({ language: 'ta-IN' });
  await ta.processFrame([{ objectName: 'person', confidence: 0.9, bbox: [40, 120, 180, 320] }], 1000);
  await ta.processFrame([{ objectName: 'person', confidence: 0.9, bbox: [40, 120, 180, 320] }], 2000);
  const taCall = ta.fakeSpeech.calls.at(-1)!;
  assert.equal(taCall.options.language, 'ta-IN');
  assert.match(taCall.text, /ஒரு நபர் உங்கள் இடது பக்கத்தில் கண்டறியப்பட்டுள்ளார்/);
});

test('TTS mute suppresses speech output and resume restores announcing live detections', async () => {
  const { fakeSpeech, processFrame } = makeHarness();
  const personLeft: RawAIDetectionInput = { objectName: 'person', confidence: 0.9, bbox: [40, 120, 180, 320] };

  voiceAlertService.setSpeechEnabled(false);
  const muted = await processFrame([personLeft], 1000);
  assert.equal(muted.decision.announce, false);
  assert.equal(muted.decision.reason, 'speech-disabled');
  assert.equal(fakeSpeech.calls.length, 0);

  voiceAlertService.setSpeechEnabled(true);
  await processFrame([personLeft], 2000);
  assert.equal(fakeSpeech.calls.length, 1);
  assert.match(fakeSpeech.calls[0].text, /^Person detected on your left\./);
});

test('Critical STOP announcements interrupt stale generic speech immediately', async () => {
  const { fakeSpeech, processFrame } = makeHarness({}, { autoComplete: false });
  const genericStarted = voiceAlertService.speakResponse(
    'Walking mode is active.',
    DEFAULT_APP_SETTINGS,
    'Walking mode is active.',
    { isGenericStatus: true }
  );
  await Promise.resolve();

  const criticalManhole: RawAIDetectionInput = {
    objectName: 'open_manhole',
    hazardCategory: 'open_manhole',
    confidence: 0.94,
    bbox: [330, 160, 570, 500],
    proximity: 'NEAR',
    warningStatus: 'CRITICAL',
  };
  const pendingCritical = processFrame([criticalManhole], 1000);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(fakeSpeech.stopCount >= 1);
  fakeSpeech.finishNext();
  await Promise.all([genericStarted, pendingCritical]);

  const criticalCall = fakeSpeech.calls.at(-1)!;
  assert.match(criticalCall.text, /^Open Manhole detected directly ahead\. Stop immediately\./);
});

test('Backend EXIF-rotated frame dimensions are preserved into guidance direction mapping', async () => {
  const rawFromBackend: RawAIDetectionInput = {
    objectName: 'person',
    confidence: 0.9,
    // In a portrait 1080x1920 image, x=[760, 1000] is RIGHT (> 720),
    // whereas in an unrotated 1920x1080 snapshot it would wrongly look like CENTRE!
    bbox: [760, 300, 1000, 1500],
    frameWidth: 1080,
    frameHeight: 1920,
  };
  const { fakeSpeech, processFrame } = makeHarness();
  await processFrame([rawFromBackend], 1000, 1920, 1080);
  await processFrame([rawFromBackend], 2000, 1920, 1080);
  assert.match(fakeSpeech.calls.at(-1)!.text, /^Person detected on your right\./);
});
