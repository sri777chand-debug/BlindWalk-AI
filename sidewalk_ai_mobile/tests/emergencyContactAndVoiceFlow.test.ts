import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEmergencyDialUrl,
  openEmergencyDialer,
  validateEmergencyPhoneNumber,
  type DialerAdapter,
} from '../src/services/emergencyContactService';
import { classifyVoiceCommand } from '../src/voice/VoiceCommandProcessor';
import { EmergencyVoiceFlowController } from '../src/voice/emergencyFlow';
import type { VoiceLanguage } from '../src/voice/VoiceLanguage';

test('validateEmergencyPhoneNumber accepts valid local and international phone numbers', () => {
  const local = validateEmergencyPhoneNumber('  9876543210  ');
  assert.equal(local.valid, true);
  assert.equal(local.formatted, '9876543210');
  assert.equal(local.dialable, '9876543210');

  const intl = validateEmergencyPhoneNumber('+91 98765-43210');
  assert.equal(intl.valid, true);
  assert.equal(intl.formatted, '+91 98765-43210');
  assert.equal(intl.dialable, '+919876543210');

  const us = validateEmergencyPhoneNumber('+1 (555) 123-4567');
  assert.equal(us.valid, true);
  assert.equal(us.dialable, '+15551234567');
  assert.equal(buildEmergencyDialUrl('+1 (555) 123-4567'), 'tel:+15551234567');
});

test('validateEmergencyPhoneNumber rejects empty, short, long, or malformed numbers', () => {
  const invalidInputs = [
    '',
    '   ',
    '12345',
    'abc9876543',
    '9876+54321',
    '+',
    '1234567890123456',
  ];

  for (const input of invalidInputs) {
    const result = validateEmergencyPhoneNumber(input);
    assert.equal(result.valid, false, `Expected invalid for "${input}"`);
    assert.ok(result.error);
    assert.equal(buildEmergencyDialUrl(input), null);
  }
});

test('openEmergencyDialer handles missing, invalid, unavailable dialer, and successful dial launch', async () => {
  const openedUrls: string[] = [];
  const workingDialer: DialerAdapter = {
    canOpenURL: async () => true,
    openURL: async (url) => {
      openedUrls.push(url);
    },
  };

  const missing = await openEmergencyDialer('', workingDialer);
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'missing-contact');
  assert.equal(openedUrls.length, 0);

  const invalid = await openEmergencyDialer('123', workingDialer);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalid-contact');
  assert.equal(openedUrls.length, 0);

  const unavailableDialer: DialerAdapter = {
    canOpenURL: async () => false,
    openURL: async (url) => {
      openedUrls.push(url);
    },
  };
  const unavailable = await openEmergencyDialer('+91 98765 43210', unavailableDialer);
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.reason, 'dialer-unavailable');
  assert.equal(openedUrls.length, 0);

  const failingDialer: DialerAdapter = {
    canOpenURL: async () => true,
    openURL: async () => {
      throw new Error('No Activity found to handle Intent');
    },
  };
  const failed = await openEmergencyDialer('+91 98765 43210', failingDialer);
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'dialer-unavailable');

  const ok = await openEmergencyDialer('+91 98765 43210', workingDialer);
  assert.equal(ok.ok, true);
  assert.equal(ok.dialUrl, 'tel:+919876543210');
  assert.deepEqual(openedUrls, ['tel:+919876543210']);
});

test('two-step voice emergency flow announces saved contact and opens dialer only after two confirmations', async () => {
  let savedPhone = '+91 98765 43210';
  const language: VoiceLanguage = 'en-IN';
  const spoken: string[] = [];
  const dialed: string[] = [];
  let locationShared = 0;

  const controller = new EmergencyVoiceFlowController();
  const deps = {
    getSavedPhone: () => savedPhone,
    getLanguage: () => language,
    say: async (message: string) => {
      spoken.push(message);
    },
    shareLocation: async () => {
      locationShared += 1;
    },
    dialer: {
      canOpenURL: async () => true,
      openURL: async (url: string) => {
        dialed.push(url);
      },
    },
  };

  // Step 0: Emergency request announces saved contact and asks first confirmation
  const triggerIntent = classifyVoiceCommand('Call my emergency contact', language, controller.stage);
  assert.equal(triggerIntent.type, 'emergency');
  await controller.handleIntent(triggerIntent, deps);
  assert.equal(controller.stage, 'confirm-help');
  assert.equal(dialed.length, 0);
  assert.match(spoken[0], /\+91 98765 43210/);
  assert.match(spoken[0], /first confirmation/i);

  // Step 1: First confirmation advances to second confirmation without opening dialer
  const firstConfirm = classifyVoiceCommand('yes', language, controller.stage);
  assert.equal(firstConfirm.type, 'confirmEmergency');
  await controller.handleIntent(firstConfirm, deps);
  assert.equal(controller.stage, 'confirm-call');
  assert.equal(dialed.length, 0);
  assert.match(spoken[1], /second time/i);

  // Step 2: Second confirmation opens dialer with saved number
  const secondConfirm = classifyVoiceCommand('confirm call', language, controller.stage);
  assert.equal(secondConfirm.type, 'confirmCall');
  await controller.handleIntent(secondConfirm, deps);
  assert.deepEqual(dialed, ['tel:+919876543210']);
  assert.equal(controller.stage, 'confirm-location');
  assert.equal(locationShared, 0);

  // Changing saved number dynamically updates what gets dialed on next flow
  controller.resetAll();
  savedPhone = '044-23456789';
  await controller.handleIntent(classifyVoiceCommand('emergency', language, controller.stage), deps);
  await controller.handleIntent(classifyVoiceCommand('yes', language, controller.stage), deps);
  await controller.handleIntent(classifyVoiceCommand('yes', language, controller.stage), deps);
  assert.deepEqual(dialed, ['tel:+919876543210', 'tel:04423456789']);
});

test('two-step voice emergency flow cancels on no, cancel, timeout, or non-confirmation and blocks missing contacts', async () => {
  let savedPhone = '';
  const spoken: string[] = [];
  const dialed: string[] = [];
  const controller = new EmergencyVoiceFlowController();

  const deps = {
    getSavedPhone: () => savedPhone,
    getLanguage: () => 'en-IN' as VoiceLanguage,
    say: async (message: string) => {
      spoken.push(message);
    },
    shareLocation: async () => undefined,
    dialer: {
      canOpenURL: async () => true,
      openURL: async (url: string) => {
        dialed.push(url);
      },
    },
  };

  // Missing contact does not enter confirmation
  await controller.handleIntent(classifyVoiceCommand('emergency', 'en-IN', controller.stage), deps);
  assert.equal(controller.stage, null);
  assert.match(spoken.at(-1)!, /No emergency contact is saved/i);

  // Explicit cancel after first confirmation stops before dialer opens
  savedPhone = '9876543210';
  await controller.handleIntent(classifyVoiceCommand('emergency', 'en-IN', controller.stage), deps);
  await controller.handleIntent(classifyVoiceCommand('yes', 'en-IN', controller.stage), deps);
  assert.equal(controller.stage, 'confirm-call');
  await controller.handleIntent(classifyVoiceCommand('no', 'en-IN', controller.stage), deps);
  assert.equal(controller.stage, null);
  assert.equal(dialed.length, 0);
  assert.match(spoken.at(-1)!, /cancelled/i);

  // Repeated non-confirmation cancels automatically
  await controller.handleIntent(classifyVoiceCommand('emergency', 'en-IN', controller.stage), deps);
  await controller.handleIntent(classifyVoiceCommand('what time is it', 'en-IN', controller.stage), deps);
  assert.equal(controller.stage, 'confirm-help');
  await controller.handleIntent(classifyVoiceCommand('open settings', 'en-IN', controller.stage), deps);
  assert.equal(controller.stage, null);
  assert.equal(dialed.length, 0);
  assert.match(spoken.at(-1)!, /not confirmed/i);

  // Timeout cancels pending confirmation
  await controller.handleIntent(classifyVoiceCommand('emergency', 'en-IN', controller.stage), deps);
  assert.equal(controller.stage, 'confirm-help');
  const timedOut = await controller.cancelOnTimeout(deps);
  assert.equal(timedOut, true);
  assert.equal(controller.stage, null);
  assert.equal(dialed.length, 0);
  assert.match(spoken.at(-1)!, /timed out/i);

  // Background reset clears pending call confirmation
  await controller.handleIntent(classifyVoiceCommand('emergency', 'en-IN', controller.stage), deps);
  await controller.handleIntent(classifyVoiceCommand('yes', 'en-IN', controller.stage), deps);
  assert.equal(controller.stage, 'confirm-call');
  controller.resetPendingCallConfirmation();
  assert.equal(controller.stage, null);
  assert.equal(dialed.length, 0);
});

test('accidental background speech and negated phrases do not trigger or confirm emergency calling', () => {
  assert.equal(classifyVoiceCommand('I do not need help right now', 'en-IN').type, 'unknown');
  assert.equal(classifyVoiceCommand('No emergency here', 'en-IN').type, 'unknown');
  assert.equal(classifyVoiceCommand('Not an emergency', 'en-IN').type, 'unknown');
  assert.equal(classifyVoiceCommand("I got a phone call earlier", 'en-IN', 'confirm-call').type, 'unknown');
  assert.equal(classifyVoiceCommand("don't call", 'en-IN', 'confirm-call').type, 'cancelEmergency');
  assert.equal(classifyVoiceCommand('stop', 'en-IN', 'confirm-call').type, 'cancelEmergency');
});
