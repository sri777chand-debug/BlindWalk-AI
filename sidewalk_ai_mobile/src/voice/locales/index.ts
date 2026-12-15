import type { HazardDetection } from '../../types/detection';
import type { DirectionalGuidance } from '../../ai/directionalDecisionEngine';
import type { VoiceLanguage } from '../VoiceLanguage';
import { enIN } from './en-IN';
import { taIN } from './ta-IN';

export const voiceLocales = {
  'en-IN': enIN,
  'ta-IN': taIN,
};

export type VoiceCopy = typeof enIN;

export function getVoiceCopy(language: VoiceLanguage): VoiceCopy {
  return voiceLocales[language] as VoiceCopy;
}

export function getDirectionalGuidanceCopy(
  guidance: DirectionalGuidance,
  language: VoiceLanguage
): string {
  const copy = getVoiceCopy(language);
  if (guidance.kind === 'CRITICAL_HAZARD_STOP' && guidance.criticalHazardZone) {
    const zone = guidance.criticalHazardZone;
    const side = language === 'ta-IN'
      ? zone === 'LEFT' ? 'இடது' : 'வலது'
      : zone === 'LEFT' ? 'left side' : 'right side';
    const name = guidance.zones[zone].objects[0]?.objectName
      ? localizeObjectName(guidance.zones[zone].objects[0].objectName, language)
      : language === 'ta-IN' ? 'தடை' : 'hazard';
    return copy.criticalHazardOnSide(name, side);
  }
  if (guidance.kind === 'MOVE_RIGHT_IF_SAFE' && guidance.zones.CENTRE.status === 'CLEAR_IN_VIEW') {
    return copy.obstacleOnLeftMoveRight;
  }
  if (guidance.kind === 'MOVE_LEFT_IF_SAFE' && guidance.zones.CENTRE.status === 'CLEAR_IN_VIEW') {
    return copy.obstacleOnRightMoveLeft;
  }
  return copy.directionalGuidance[guidance.messageKey];
}

const TAMIL_OBJECT_NAMES: Record<string, string> = {
  person: 'ஒரு நபர்',
  pedestrian: 'ஒரு பாதசாரி',
  car: 'ஒரு கார்',
  motorcycle: 'ஒரு இருசக்கர வாகனம்',
  bicycle: 'ஒரு மிதிவண்டி',
  bus: 'ஒரு பேருந்து',
  truck: 'ஒரு லாரி',
  dog: 'ஒரு நாய்',
  bench: 'ஒரு இருக்கை',
  open_manhole: 'திறந்த சாக்கடை குழி',
  broken_sidewalk: 'சேதமடைந்த நடைபாதை',
  construction_barrier: 'கட்டுமானத் தடுப்பு',
  roadside_obstacle: 'சாலையோரத் தடை',
  pedestrian_path_obstacle: 'நடைபாதைத் தடை',
  parked_two_wheeler: 'நிறுத்தப்பட்ட இருசக்கர வாகனம்',
  parked_motorcycle_scooter: 'நிறுத்தப்பட்ட இருசக்கர வாகனம்',
  parked_motorcycle: 'நிறுத்தப்பட்ட இருசக்கர வாகனம்',
  fire_hydrant: 'தீ அணைப்பு நீர்க்குழாய்',
  potted_plant: 'தொட்டிச் செடி',
  stop_sign: 'நிறுத்தக் குறியீடு',
};

export function localizeObjectName(
  objectName: string,
  language: VoiceLanguage
): string {
  if (language === 'en-IN') return objectName.replace(/[_-]+/g, ' ');
  const key = objectName.toLocaleLowerCase().trim().replace(/[ -]+/g, '_');
  return TAMIL_OBJECT_NAMES[key] ?? 'ஒரு பொருள்';
}

export function localizeHazardWarning(
  detection: HazardDetection,
  language: VoiceLanguage
): string {
  if (language === 'en-IN') return detection.warningMessage;
  const name = localizeObjectName(detection.objectName, language);
  const direction =
    detection.direction === 'LEFT'
      ? 'உங்கள் இடது பக்கத்தில்'
      : detection.direction === 'RIGHT'
        ? 'உங்கள் வலது பக்கத்தில்'
        : 'உங்களுக்கு முன்னால்';
  const warning = detection.warningStatus === 'CRITICAL' ? 'எச்சரிக்கை!' : 'கவனம்!';
  return `${warning} ${name} ${direction}.`;
}
