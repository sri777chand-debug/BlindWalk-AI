export type VoiceLanguage = 'en-IN' | 'ta-IN';

export function normalizeVoiceLanguage(language: string): VoiceLanguage {
  return language === 'ta-IN' ? 'ta-IN' : 'en-IN';
}
