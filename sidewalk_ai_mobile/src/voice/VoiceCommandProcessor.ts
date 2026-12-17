import type { VoiceLanguage } from './VoiceLanguage';

export type EmergencyStage = 'confirm-help' | 'confirm-call' | 'confirm-location' | null;

export type VoiceIntent =
  | { type: 'startWalking' }
  | { type: 'stopWalking' }
  | { type: 'pauseDetection' }
  | { type: 'resumeDetection' }
  | { type: 'askAhead' }
  | { type: 'askLeft' }
  | { type: 'askRight' }
  | { type: 'askNear' }
  | { type: 'repeatWarning' }
  | { type: 'whereAmI' }
  | { type: 'nearbyHazards' }
  | { type: 'directions' }
  | { type: 'goHome' }
  | { type: 'openHistory' }
  | { type: 'openMap' }
  | { type: 'openSettings' }
  | { type: 'goBack' }
  | { type: 'speakSlower' }
  | { type: 'speakFaster' }
  | { type: 'stopSpeaking' }
  | { type: 'resumeSpeaking' }
  | { type: 'increaseVolume' }
  | { type: 'decreaseVolume' }
  | { type: 'setLanguage'; language: VoiceLanguage }
  | { type: 'help' }
  | { type: 'emergency' }
  | { type: 'confirmEmergency' }
  | { type: 'confirmCall' }
  | { type: 'confirmLocation' }
  | { type: 'cancelEmergency' }
  | { type: 'unknown' };

export function normalizeTranscript(transcript: string): string {
  return transcript
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[.,!?;:"'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesAny(text: string, phrases: readonly string[]): boolean {
  const paddedText = ` ${text} `;
  return phrases.some((phrase) => paddedText.includes(` ${normalizeTranscript(phrase)} `));
}

export function classifyVoiceCommand(
  transcript: string,
  _language: VoiceLanguage,
  emergencyStage: EmergencyStage = null
): VoiceIntent {
  const text = normalizeTranscript(transcript);
  if (!text) return { type: 'unknown' };

  // Speech output is independent from emergency confirmation so the user can
  // always mute or restore responses while a confirmation is pending.
  if (matchesAny(text, [
    'stop speaking', 'be quiet', 'mute assistant', 'பேசுவதை நிறுத்து',
    'அமைதியாக இரு', 'உதவியாளரை அமைதியாக்கு',
  ])) return { type: 'stopSpeaking' };
  if (matchesAny(text, [
    'resume speaking', 'start speaking', 'unmute assistant', 'மீண்டும் பேசு',
    'பேசத் தொடங்கு', 'உதவியாளரை மீண்டும் பேசச் செய்',
  ])) return { type: 'resumeSpeaking' };

  const cancelPhrases = [
    'cancel', 'stop emergency', 'stop', 'no', 'no thanks', 'no way',
    "don't", 'do not', 'never mind', 'abort', 'nope',
    'வேண்டாம்', 'இல்லை', 'ரத்து', 'நிறுத்து',
  ];
  const affirmativePhrases = ['yes', 'confirm', 'ஆம்', 'ஆமாம்', 'சரி', 'தொடர்'];
  if (emergencyStage && matchesAny(text, cancelPhrases)) {
    return { type: 'cancelEmergency' };
  }
  if (emergencyStage === 'confirm-help' && matchesAny(text, affirmativePhrases)) {
    return { type: 'confirmEmergency' };
  }
  if (emergencyStage === 'confirm-call' && matchesAny(text, [
    ...affirmativePhrases,
    'confirm call',
    'call emergency contact',
    'call emergency',
    'open dialer',
    'அழைப்பை உறுதிசெய்',
    'அழைக்கவும்',
  ])) {
    return { type: 'confirmCall' };
  }
  if (emergencyStage === 'confirm-location' && matchesAny(text, [
    'confirm location', 'share location', 'yes', 'confirm',
    'இருப்பிடத்தை உறுதிசெய்', 'பகிர்', 'ஆம்',
  ])) {
    return { type: 'confirmLocation' };
  }
  if (emergencyStage) return { type: 'unknown' };

  const emergencyNegationPhrases = [
    'no emergency', 'not an emergency', 'not emergency',
    "don't need help", 'do not need help', 'no need help', 'no help',
    'cancel emergency', 'stop emergency', 'never mind',
    'அவசரம் இல்லை', 'உதவி வேண்டாம்',
  ];
  if (
    !matchesAny(text, emergencyNegationPhrases) &&
    matchesAny(text, [
      'emergency', 'need help', 'help me',
      'call my emergency contact', 'call emergency contact',
      'அவசரம்', 'உதவி வேண்டும்', 'எனக்கு உதவி', 'அவசர உதவி', 'அவசர தொடர்பை அழை',
    ])
  ) {
    return { type: 'emergency' };
  }

  if (matchesAny(text, [
    'change language to tamil', 'switch to tamil', 'speak tamil', 'tamil language',
    'தமிழ் மொழி', 'தமிழில் பேசு', 'மொழியை தமிழாக', 'மொழியை தமிழ் மாற்று',
    'மொழியை தமிழாக மாற்று', 'மொழியை தமிழாக்கு', 'தமிழுக்கு மாற்று',
  ])) return { type: 'setLanguage', language: 'ta-IN' };
  if (matchesAny(text, [
    'change language to english', 'switch to english', 'speak english', 'english language',
    'ஆங்கில மொழி', 'ஆங்கிலத்தில் பேசு', 'மொழியை ஆங்கிலமாக', 'மொழியை ஆங்கிலம் மாற்று',
    'மொழியை ஆங்கிலமாக மாற்று', 'மொழியை ஆங்கிலமாக்கு', 'ஆங்கிலத்திற்கு மாற்று',
  ])) return { type: 'setLanguage', language: 'en-IN' };

  if (matchesAny(text, ['start walking mode', 'start walking', 'start detection', 'stat detection', 'staff detection', 'begin walking', 'activate walking', 'நடக்கும் முறையை தொடங்கு', 'நடக்க தொடங்கு', 'கண்டறிதலை தொடங்கு'])) return { type: 'startWalking' };
  if (matchesAny(text, ['stop walking mode', 'stop walking', 'stop detection', 'end walking', 'நடக்கும் முறையை நிறுத்து', 'கண்டறிதலை நிறுத்து'])) return { type: 'stopWalking' };
  if (matchesAny(text, ['pause detection', 'pause walking', 'pause scanning', 'கண்டறிதலை இடைநிறுத்து', 'இடைநிறுத்து'])) return { type: 'pauseDetection' };
  if (matchesAny(text, ['resume detection', 'resume walking', 'continue detection', 'கண்டறிதலை தொடரு', 'மீண்டும் தொடங்கு'])) return { type: 'resumeDetection' };
  if (matchesAny(text, ['repeat warning', 'repeat alert', 'say that again', 'repeat that', 'எச்சரிக்கையை மீண்டும் சொல்', 'மீண்டும் சொல்'])) return { type: 'repeatWarning' };
  if (matchesAny(text, ['is it near', 'how close', 'how far', 'proximity', 'அது அருகிலா', 'எவ்வளவு அருகில்'])) return { type: 'askNear' };
  if (matchesAny(text, ['what is on my left', 'what is to my left', 'on my left', 'left side', 'என் இடது பக்கம்', 'இடது பக்கம் என்ன'])) return { type: 'askLeft' };
  if (matchesAny(text, ['what is on my right', 'what is to my right', 'on my right', 'right side', 'என் வலது பக்கம்', 'வலது பக்கம் என்ன'])) return { type: 'askRight' };
  if (matchesAny(text, ['what is ahead', 'what is in front', 'what else is ahead', 'describe ahead', 'in front of me', 'முன்னால் என்ன', 'எனக்கு முன்னால்'])) return { type: 'askAhead' };
  if (matchesAny(text, ['where am i', 'my location', 'current location', 'நான் எங்கே இருக்கிறேன்', 'என் இருப்பிடம்'])) return { type: 'whereAmI' };
  if (matchesAny(text, ['find nearby hazards', 'nearby hazards', 'obstacles nearby', 'hazards around me', 'அருகிலுள்ள அபாயங்கள்', 'அருகில் தடைகள் உள்ளனவா'])) return { type: 'nearbyHazards' };
  if (matchesAny(text, ['give me directions', 'directions', 'navigate me', 'வழி சொல்லு', 'திசை கூறு'])) return { type: 'directions' };
  if (matchesAny(text, ['go home', 'open home', 'முகப்புக்குச் செல்', 'முகப்பை திற'])) return { type: 'goHome' };
  if (matchesAny(text, ['open history', 'show history', 'detection history', 'வரலாற்றை திற', 'வரலாறு திற'])) return { type: 'openHistory' };
  if (matchesAny(text, ['open accessibility map', 'open map', 'accessibility map', 'வரைபடத்தை திற', 'அணுகல் வரைபடம்'])) return { type: 'openMap' };
  if (matchesAny(text, ['open settings', 'show settings', 'அமைப்புகளை திற', 'அமைப்புகள் திற'])) return { type: 'openSettings' };
  if (matchesAny(text, ['go back', 'previous screen', 'back', 'பின்னால் செல்', 'திரும்பு'])) return { type: 'goBack' };
  if (matchesAny(text, ['speak slower', 'talk slower', 'slow down', 'மெதுவாக பேசு', 'பேச்சை மெதுவாக்கு'])) return { type: 'speakSlower' };
  if (matchesAny(text, ['speak faster', 'talk faster', 'speed up', 'வேகமாக பேசு', 'பேச்சை வேகமாக்கு'])) return { type: 'speakFaster' };
  if (matchesAny(text, ['increase volume', 'louder', 'volume up', 'ஒலியை அதிகரி', 'சத்தத்தை அதிகரி'])) return { type: 'increaseVolume' };
  if (matchesAny(text, ['decrease volume', 'quieter', 'volume down', 'ஒலியை குறை', 'சத்தத்தை குறை'])) return { type: 'decreaseVolume' };
  if (
    !matchesAny(text, ["don't need help", 'do not need help', 'no need help', 'no help']) &&
    matchesAny(text, ['help', 'what can i say', 'commands', 'உதவி', 'கட்டளைகள்'])
  ) {
    return { type: 'help' };
  }

  return { type: 'unknown' };
}
