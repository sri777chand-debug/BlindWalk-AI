/**
 * Emergency contact validation, normalization, persistence helpers, and Android
 * phone dialer integration. Always opens the OS dialer with the saved number
 * pre-filled so the user confirms and places the call manually.
 */

export interface EmergencyPhoneValidationResult {
  valid: boolean;
  formatted: string;
  dialable: string;
  error?: string;
}

export interface DialerAdapter {
  canOpenURL?: (url: string) => Promise<boolean>;
  openURL: (url: string) => Promise<unknown>;
}

export type EmergencyCallErrorReason =
  | 'missing-contact'
  | 'invalid-contact'
  | 'dialer-unavailable'
  | 'open-failed';

export interface CallEmergencyResult {
  ok: boolean;
  reason?: EmergencyCallErrorReason;
  dialUrl?: string;
  dialableNumber?: string;
  formattedNumber?: string;
  message: string;
}

const MIN_PHONE_DIGITS = 7;
const MAX_PHONE_DIGITS = 15;
const ALLOWED_PHONE_CHARS = /^[+\d\s().-]+$/;

let defaultDialerAdapter: DialerAdapter | null = null;

function getDefaultDialerAdapter(): DialerAdapter {
  if (!defaultDialerAdapter) {
    // Lazy require keeps Node unit tests free of React Native runtime imports.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Linking } = require('react-native') as typeof import('react-native');
    defaultDialerAdapter = {
      canOpenURL: (url: string) => Linking.canOpenURL(url),
      openURL: (url: string) => Linking.openURL(url),
    };
  }
  return defaultDialerAdapter;
}

export function validateEmergencyPhoneNumber(
  rawPhone: string
): EmergencyPhoneValidationResult {
  const formatted = rawPhone.trim().replace(/\s+/g, ' ');
  if (!formatted) {
    return {
      valid: false,
      formatted: '',
      dialable: '',
      error: 'Enter a phone number before saving.',
    };
  }

  if (!ALLOWED_PHONE_CHARS.test(formatted)) {
    return {
      valid: false,
      formatted,
      dialable: '',
      error: 'Use only digits, spaces, +, -, and parentheses.',
    };
  }

  const plusIndex = formatted.indexOf('+');
  if (plusIndex > 0 || (plusIndex === 0 && formatted.indexOf('+', 1) !== -1)) {
    return {
      valid: false,
      formatted,
      dialable: '',
      error: 'Plus (+) can only appear once at the start of the number.',
    };
  }

  const dialable = formatted.replace(/[\s().-]/g, '');
  const digitsOnly = dialable.replace(/^\+/, '');
  if (!/^\d+$/.test(digitsOnly)) {
    return {
      valid: false,
      formatted,
      dialable: '',
      error: 'Enter a valid emergency phone number.',
    };
  }

  if (digitsOnly.length < MIN_PHONE_DIGITS || digitsOnly.length > MAX_PHONE_DIGITS) {
    return {
      valid: false,
      formatted,
      dialable: '',
      error: `Phone number must have ${MIN_PHONE_DIGITS} to ${MAX_PHONE_DIGITS} digits.`,
    };
  }

  return {
    valid: true,
    formatted,
    dialable,
  };
}

export function buildEmergencyDialUrl(phone: string): string | null {
  const validation = validateEmergencyPhoneNumber(phone);
  if (!validation.valid) {
    return null;
  }
  return `tel:${validation.dialable}`;
}

export async function openEmergencyDialer(
  savedPhone: string,
  dialer: DialerAdapter = getDefaultDialerAdapter()
): Promise<CallEmergencyResult> {
  const trimmed = savedPhone.trim();
  if (!trimmed) {
    return {
      ok: false,
      reason: 'missing-contact',
      message: 'No emergency contact is saved. Please save a phone number first.',
    };
  }

  const validation = validateEmergencyPhoneNumber(trimmed);
  if (!validation.valid) {
    return {
      ok: false,
      reason: 'invalid-contact',
      message: validation.error ?? 'The saved emergency contact number is invalid. Please update it.',
    };
  }

  const dialUrl = `tel:${validation.dialable}`;

  if (dialer.canOpenURL) {
    try {
      const supported = await dialer.canOpenURL(dialUrl);
      if (!supported) {
        return {
          ok: false,
          reason: 'dialer-unavailable',
          dialUrl,
          dialableNumber: validation.dialable,
          formattedNumber: validation.formatted,
          message: 'No phone dialer app is available on this device.',
        };
      }
    } catch {
      return {
        ok: false,
        reason: 'dialer-unavailable',
        dialUrl,
        dialableNumber: validation.dialable,
        formattedNumber: validation.formatted,
        message: 'Unable to check phone dialer availability on this device.',
      };
    }
  }

  try {
    await dialer.openURL(dialUrl);
    return {
      ok: true,
      dialUrl,
      dialableNumber: validation.dialable,
      formattedNumber: validation.formatted,
      message: `Opened phone dialer for ${validation.formatted}.`,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    const unavailable = /no activity|unable to open|cannot open|unsupported/i.test(detail);
    return {
      ok: false,
      reason: unavailable ? 'dialer-unavailable' : 'open-failed',
      dialUrl,
      dialableNumber: validation.dialable,
      formattedNumber: validation.formatted,
      message: unavailable
        ? 'No phone dialer app is available on this device.'
        : 'Could not open the phone dialer. Check device phone permissions and try again.',
    };
  }
}
