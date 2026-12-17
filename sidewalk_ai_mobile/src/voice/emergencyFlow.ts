/**
 * Two-step voice emergency calling state controller.
 *
 * Guarantees:
 *  1. Checks for a valid saved emergency contact immediately when requested.
 *  2. Announces the saved emergency contact and asks for the first spoken confirmation.
 *  3. Asks for a second spoken confirmation before opening the Android phone dialer.
 *  4. Opens the phone dialer with the saved number (never silent auto-calling).
 *  5. Cancels immediately when the user says no/cancel/stop, after repeated
 *     non-confirming responses, on timeout, or when backgrounded before dialing.
 */

import {
  DialerAdapter,
  openEmergencyDialer,
  validateEmergencyPhoneNumber,
} from '../services/emergencyContactService';
import { getVoiceCopy } from './locales';
import { EmergencyStage, VoiceIntent } from './VoiceCommandProcessor';
import { VoiceLanguage } from './VoiceLanguage';

export interface EmergencyFlowDependencies {
  getSavedPhone: () => string;
  getLanguage: () => VoiceLanguage;
  say: (message: string, fallback: string) => Promise<void>;
  shareLocation: () => Promise<void>;
  dialer?: DialerAdapter;
}

export class EmergencyVoiceFlowController {
  private currentStage: EmergencyStage = null;
  private unconfirmedAttempts = 0;

  get stage(): EmergencyStage {
    return this.currentStage;
  }

  get isAwaitingCallConfirmation(): boolean {
    return this.currentStage === 'confirm-help' || this.currentStage === 'confirm-call';
  }

  resetPendingCallConfirmation(): void {
    if (this.isAwaitingCallConfirmation) {
      this.currentStage = null;
      this.unconfirmedAttempts = 0;
    }
  }

  resetAll(): void {
    this.currentStage = null;
    this.unconfirmedAttempts = 0;
  }

  async cancelOnTimeout(
    deps: Pick<EmergencyFlowDependencies, 'getLanguage' | 'say'>
  ): Promise<boolean> {
    if (!this.currentStage) {
      return false;
    }
    const previousStage = this.currentStage;
    this.currentStage = null;
    this.unconfirmedAttempts = 0;

    const language = deps.getLanguage();
    const copy = getVoiceCopy(language);
    const english = getVoiceCopy('en-IN');

    if (previousStage === 'confirm-location') {
      await deps.say(copy.emergencyLocationCancelled, english.emergencyLocationCancelled);
    } else {
      await deps.say(copy.emergencyTimedOut, english.emergencyTimedOut);
    }
    return true;
  }

  /**
   * Handles emergency trigger or any intent while an emergency stage is active.
   * Returns `true` if the intent was consumed by the emergency flow.
   */
  async handleIntent(
    intent: VoiceIntent,
    deps: EmergencyFlowDependencies
  ): Promise<boolean> {
    const language = deps.getLanguage();
    const copy = getVoiceCopy(language);
    const english = getVoiceCopy('en-IN');

    if (this.currentStage && intent.type === 'cancelEmergency') {
      const cancelledStage = this.currentStage;
      this.currentStage = null;
      this.unconfirmedAttempts = 0;
      if (cancelledStage === 'confirm-location') {
        await deps.say(
          language === 'ta-IN'
            ? 'இருப்பிடப் பகிர்வு ரத்து செய்யப்பட்டது. ஆயத்தொலைவுகள் பகிரப்படவில்லை. தொலைபேசி அழைப்பு தொலைபேசி செயலியில் உள்ளது.'
            : 'Location sharing cancelled. No coordinates were shared. The phone call remains in the phone app.',
          'Location sharing cancelled. No coordinates were shared. The phone call remains in the phone app.'
        );
      } else {
        await deps.say(copy.emergencyCancelled, english.emergencyCancelled);
      }
      return true;
    }

    if (this.currentStage === 'confirm-help') {
      if (intent.type !== 'confirmEmergency') {
        this.unconfirmedAttempts += 1;
        if (this.unconfirmedAttempts >= 2) {
          this.currentStage = null;
          this.unconfirmedAttempts = 0;
          await deps.say(
            copy.emergencyNotConfirmedCancelled,
            english.emergencyNotConfirmedCancelled
          );
          return true;
        }
        await deps.say(
          language === 'ta-IN'
            ? 'முதல் உறுதிப்படுத்தலுக்கு ஆம் அல்லது ரத்து என்று சொல்லுங்கள்.'
            : 'Please say yes for the first confirmation, or say cancel.',
          'Please say yes for the first confirmation, or say cancel.'
        );
        return true;
      }

      const validation = validateEmergencyPhoneNumber(deps.getSavedPhone());
      if (!validation.valid) {
        this.currentStage = null;
        this.unconfirmedAttempts = 0;
        if (!deps.getSavedPhone().trim()) {
          await deps.say(copy.emergencyNoContact, english.emergencyNoContact);
        } else {
          await deps.say(copy.emergencyInvalidContact, english.emergencyInvalidContact);
        }
        return true;
      }

      this.currentStage = 'confirm-call';
      this.unconfirmedAttempts = 0;
      await deps.say(
        copy.emergencyConfirmCall(validation.formatted),
        english.emergencyConfirmCall(validation.formatted)
      );
      return true;
    }

    if (this.currentStage === 'confirm-call') {
      if (intent.type !== 'confirmCall') {
        this.unconfirmedAttempts += 1;
        if (this.unconfirmedAttempts >= 2) {
          this.currentStage = null;
          this.unconfirmedAttempts = 0;
          await deps.say(
            copy.emergencyNotConfirmedCancelled,
            english.emergencyNotConfirmedCancelled
          );
          return true;
        }
        await deps.say(
          language === 'ta-IN'
            ? 'இரண்டாவது உறுதிப்படுத்தல் தேவை. அழைப்புத் திரையைத் திறக்க அழைப்பை உறுதிசெய் அல்லது ஆம் என்று சொல்லுங்கள்; ரத்து செய்ய ரத்து என்று சொல்லுங்கள்.'
            : 'Second confirmation required. Say confirm call or yes to open the phone dialer, or say cancel.',
          'Second confirmation required. Say confirm call or yes to open the phone dialer, or say cancel.'
        );
        return true;
      }

      const result = await openEmergencyDialer(deps.getSavedPhone(), deps.dialer);
      if (!result.ok) {
        this.currentStage = null;
        this.unconfirmedAttempts = 0;
        if (result.reason === 'missing-contact') {
          await deps.say(copy.emergencyNoContact, english.emergencyNoContact);
        } else if (result.reason === 'invalid-contact') {
          await deps.say(copy.emergencyInvalidContact, english.emergencyInvalidContact);
        } else {
          await deps.say(copy.emergencyDialerUnavailable, english.emergencyDialerUnavailable);
        }
        return true;
      }

      this.currentStage = 'confirm-location';
      this.unconfirmedAttempts = 0;
      await deps.say(
        `${copy.emergencyCallOpened} ${copy.emergencyConfirmLocation}`,
        `${english.emergencyCallOpened} ${english.emergencyConfirmLocation}`
      );
      return true;
    }

    if (this.currentStage === 'confirm-location') {
      if (intent.type !== 'confirmLocation') {
        this.unconfirmedAttempts += 1;
        if (this.unconfirmedAttempts >= 2) {
          this.currentStage = null;
          this.unconfirmedAttempts = 0;
          await deps.say(
            copy.emergencyLocationCancelled,
            english.emergencyLocationCancelled
          );
          return true;
        }
        await deps.say(
          language === 'ta-IN'
            ? 'பகிர்வு விருப்பங்களைத் திறக்க இருப்பிடத்தை உறுதிசெய் அல்லது ரத்து என்று சொல்லுங்கள்.'
            : 'Say confirm location to open the sharing options, or cancel.',
          'Say confirm location to open the sharing options, or cancel.'
        );
        return true;
      }

      this.currentStage = null;
      this.unconfirmedAttempts = 0;
      await deps.shareLocation();
      return true;
    }

    if (intent.type === 'emergency') {
      const saved = deps.getSavedPhone();
      if (!saved.trim()) {
        this.currentStage = null;
        this.unconfirmedAttempts = 0;
        await deps.say(copy.emergencyNoContact, english.emergencyNoContact);
        return true;
      }
      const validation = validateEmergencyPhoneNumber(saved);
      if (!validation.valid) {
        this.currentStage = null;
        this.unconfirmedAttempts = 0;
        await deps.say(copy.emergencyInvalidContact, english.emergencyInvalidContact);
        return true;
      }

      this.currentStage = 'confirm-help';
      this.unconfirmedAttempts = 0;
      await deps.say(
        copy.emergencyAboutToContact(validation.formatted),
        english.emergencyAboutToContact(validation.formatted)
      );
      return true;
    }

    return false;
  }
}
