import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyVoiceCommand } from '../src/voice/VoiceCommandProcessor';
import { localizeHazardWarning, localizeObjectName } from '../src/voice/locales';
import type { HazardDetection } from '../src/types/detection';

test('recognizes walking mode, detection queries, and warning commands', () => {
  const cases = [
    ['Please start walking mode', 'startWalking'],
    ['Start detection', 'startWalking'],
    ['Stat detection', 'startWalking'],
    ['Staff detection', 'startWalking'],
    ['Stop walking mode', 'stopWalking'],
    ['Pause detection', 'pauseDetection'],
    ['Resume detection', 'resumeDetection'],
    ['What else is ahead?', 'askAhead'],
    ['Repeat warning', 'repeatWarning'],
    ['Is it near?', 'askNear'],
    ['What is on my left?', 'askLeft'],
    ['What is on my right?', 'askRight'],
  ] as const;

  for (const [phrase, type] of cases) {
    assert.equal(classifyVoiceCommand(phrase, 'en-IN').type, type, phrase);
  }
});

test('recognizes location, nearby hazard, navigation, and settings commands', () => {
  const cases = [
    ['Where am I?', 'whereAmI'],
    ['Are there obstacles nearby?', 'nearbyHazards'],
    ['Give me directions', 'directions'],
    ['Go home', 'goHome'],
    ['Open history', 'openHistory'],
    ['Open accessibility map', 'openMap'],
    ['Open settings', 'openSettings'],
    ['Go back', 'goBack'],
    ['Speak slower', 'speakSlower'],
    ['Speak faster', 'speakFaster'],
    ['Stop speaking', 'stopSpeaking'],
    ['Be quiet', 'stopSpeaking'],
    ['Mute assistant', 'stopSpeaking'],
    ['Resume speaking', 'resumeSpeaking'],
    ['Start speaking', 'resumeSpeaking'],
    ['Unmute assistant', 'resumeSpeaking'],
    ['Increase volume', 'increaseVolume'],
    ['Decrease volume', 'decreaseVolume'],
    ['Help', 'help'],
  ] as const;

  for (const [phrase, type] of cases) {
    assert.equal(classifyVoiceCommand(phrase, 'en-IN').type, type, phrase);
  }
});

test('switches between English and Tamil from either selected language', () => {
  assert.deepEqual(classifyVoiceCommand('Change language to Tamil', 'en-IN'), {
    type: 'setLanguage', language: 'ta-IN',
  });
  assert.deepEqual(classifyVoiceCommand('மொழியை தமிழாக மாற்று', 'en-IN'), {
    type: 'setLanguage', language: 'ta-IN',
  });
  assert.deepEqual(classifyVoiceCommand('தமிழில் பேசு', 'en-IN'), {
    type: 'setLanguage', language: 'ta-IN',
  });
  assert.deepEqual(classifyVoiceCommand('Change language to English', 'ta-IN'), {
    type: 'setLanguage', language: 'en-IN',
  });
  assert.deepEqual(classifyVoiceCommand('மொழியை ஆங்கிலம் மாற்று', 'ta-IN'), {
    type: 'setLanguage', language: 'en-IN',
  });
  assert.deepEqual(classifyVoiceCommand('நடக்கும் முறையை தொடங்கு', 'ta-IN'), {
    type: 'startWalking',
  });
  assert.deepEqual(classifyVoiceCommand('எச்சரிக்கையை மீண்டும் சொல்', 'ta-IN'), {
    type: 'repeatWarning',
  });
  assert.deepEqual(classifyVoiceCommand('அருகிலுள்ள அபாயங்கள்', 'ta-IN'), {
    type: 'nearbyHazards',
  });
  assert.deepEqual(classifyVoiceCommand('பேசுவதை நிறுத்து', 'ta-IN'), {
    type: 'stopSpeaking',
  });
  assert.deepEqual(classifyVoiceCommand('மீண்டும் பேசு', 'ta-IN'), {
    type: 'resumeSpeaking',
  });
});

test('emergency flow requires explicit confirmation and supports cancellation', () => {
  assert.deepEqual(classifyVoiceCommand('I need help', 'en-IN'), { type: 'emergency' });
  assert.deepEqual(classifyVoiceCommand('yes', 'en-IN', 'confirm-help'), {
    type: 'confirmEmergency',
  });
  assert.deepEqual(classifyVoiceCommand('confirm call', 'en-IN', 'confirm-call'), {
    type: 'confirmCall',
  });
  assert.deepEqual(classifyVoiceCommand('confirm location', 'en-IN', 'confirm-location'), {
    type: 'confirmLocation',
  });
  assert.deepEqual(classifyVoiceCommand('cancel', 'en-IN', 'confirm-call'), {
    type: 'cancelEmergency',
  });
  assert.deepEqual(classifyVoiceCommand('Open settings', 'en-IN', 'confirm-call'), {
    type: 'unknown',
  });
  assert.deepEqual(classifyVoiceCommand('ஆம்', 'ta-IN', 'confirm-help'), {
    type: 'confirmEmergency',
  });
  assert.deepEqual(classifyVoiceCommand('ரத்து', 'ta-IN', 'confirm-location'), {
    type: 'cancelEmergency',
  });
  assert.deepEqual(classifyVoiceCommand('Stop speaking', 'en-IN', 'confirm-help'), {
    type: 'stopSpeaking',
  });
  assert.deepEqual(classifyVoiceCommand('Resume speaking', 'en-IN', 'confirm-call'), {
    type: 'resumeSpeaking',
  });
});

test('does not classify unrelated speech as a supported command', () => {
  assert.deepEqual(classifyVoiceCommand('The weather is nice today', 'en-IN'), {
    type: 'unknown',
  });
});

test('localizes hazard warnings and keeps unknown Tamil labels generic', () => {
  const detection: HazardDetection = {
    id: 'det-test',
    objectName: 'open_manhole',
    hazardCategory: 'open_manhole',
    confidence: 0.91,
    bbox: [200, 200, 400, 420],
    direction: 'CENTRE',
    proximity: 'NEAR',
    warningStatus: 'CRITICAL',
    warningMessage: 'Warning! Open manhole directly ahead.',
    frameWidth: 640,
    frameHeight: 480,
    detectedAtIso: '2026-01-01T00:00:00.000Z',
    isMockData: false,
  };

  assert.equal(localizeHazardWarning(detection, 'en-IN'), detection.warningMessage);
  assert.match(localizeHazardWarning(detection, 'ta-IN'), /எச்சரிக்கை! திறந்த சாக்கடை குழி/);
  assert.equal(localizeObjectName('unknown_new_class', 'ta-IN'), 'ஒரு பொருள்');
});
