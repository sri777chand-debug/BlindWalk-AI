import type { HazardDetection } from '../../types/detection';
import {
  MIN_GUIDANCE_CONFIDENCE,
  type DirectionalGuidance,
} from '../../ai/directionalDecisionEngine';
import { normalizeVoiceLanguage, type VoiceLanguage } from '../VoiceLanguage';
import { enIN } from './en-IN';
import { taIN } from './ta-IN';

export const voiceLocales = {
  'en-IN': enIN,
  'ta-IN': taIN,
};

export type VoiceCopy = typeof enIN;

export function getVoiceCopy(language: VoiceLanguage | string): VoiceCopy {
  return voiceLocales[normalizeVoiceLanguage(language)] as VoiceCopy;
}

export function getDirectionalGuidanceCopy(
  guidance: DirectionalGuidance,
  language: VoiceLanguage | string
): string {
  const normalizedLanguage = normalizeVoiceLanguage(language);
  const copy = getVoiceCopy(normalizedLanguage);
  const fallback = () => {
    if (guidance.kind === 'CRITICAL_HAZARD_STOP' && guidance.criticalHazardZone) {
      const zone = guidance.criticalHazardZone;
      const side = normalizedLanguage === 'ta-IN'
        ? zone === 'LEFT' ? 'இடது' : 'வலது'
        : zone === 'LEFT' ? 'left side' : 'right side';
      return copy.criticalHazardOnSide(normalizedLanguage === 'ta-IN' ? 'தடை' : 'hazard', side);
    }
    if (guidance.kind === 'MOVE_RIGHT_IF_SAFE' && guidance.zones.CENTRE.status === 'CLEAR_IN_VIEW') {
      return copy.obstacleOnLeftMoveRight;
    }
    if (guidance.kind === 'MOVE_LEFT_IF_SAFE' && guidance.zones.CENTRE.status === 'CLEAR_IN_VIEW') {
      return copy.obstacleOnRightMoveLeft;
    }
    return copy.directionalGuidance[guidance.messageKey];
  };

  const object = guidance.primaryObject;
  if (!object || object.confidence < MIN_GUIDANCE_CONFIDENCE ||
    guidance.kind === 'ASSESSING' || guidance.kind === 'NO_OBSTACLES') {
    return fallback();
  }

  const objectName = localizeGuidanceObjectName(object.objectName, normalizedLanguage);
  const position = normalizedLanguage === 'ta-IN'
    ? object.direction === 'LEFT' ? 'உங்கள் இடது பக்கத்தில்'
      : object.direction === 'RIGHT' ? 'உங்கள் வலது பக்கத்தில்' : 'நேராக முன்னால்'
    : object.direction === 'LEFT' ? 'on your left'
      : object.direction === 'RIGHT' ? 'on your right' : 'directly ahead';

  let message = guidance.identifiedObjectCount > 1
    ? `${copy.multipleObstaclesDetected()} ${copy.detectedObjectAt(objectName, position)}`
    : copy.detectedObjectAt(objectName, position);

  if (guidance.priority === 'CRITICAL') {
    message += ` ${copy.stopImmediately}`;
  } else if (guidance.kind === 'PATH_BLOCKED' || guidance.kind === 'CENTRE_BLOCKED' ||
    guidance.kind === 'DANGER_STOP' || guidance.kind === 'UNCERTAIN_STOP') {
    message += ` ${copy.stopWalking}`;
  } else if (guidance.recommendation) {
    const direction = normalizedLanguage === 'ta-IN'
      ? guidance.recommendation === 'LEFT' ? 'இடப்பக்கம்' : 'வலப்பக்கம்'
      : guidance.recommendation.toLocaleLowerCase();
    message += ` ${copy.moveOnlyIfSafe(direction)}`;
  }
  return message;
}

const TAMIL_OBJECT_NAMES: Record<string, string> = {
  person: 'ஒரு நபர்',
  pedestrian: 'ஒரு பாதசாரி',
  car: 'ஒரு கார்',
  motorcycle: 'ஒரு இருசக்கர வாகனம்',
  bicycle: 'ஒரு மிதிவண்டி',
  chair: 'நாற்காலி',
  table: 'மேசை',
  dining_table: 'மேசை',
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
  parking_meter: 'பார்க்கிங் மீட்டர்',
  backpack: 'முதுகுப்பை',
  umbrella: 'குடை',
  suitcase: 'பயணப்பெட்டி',
  handbag: 'கைப்பை',
  skateboard: 'ஸ்கேட்போர்டு',
  couch: 'சோபா',
  scooter: 'ஸ்கூட்டர்',
  cat: 'ஒரு பூனை',
  bottle: 'ஒரு பாட்டில்',
  traffic_light: 'போக்குவரத்து சிக்னல்',
};

export function localizeObjectName(
  objectName: string,
  language: VoiceLanguage | string
): string {
  const normalizedLanguage = normalizeVoiceLanguage(language);
  if (normalizedLanguage === 'en-IN') return objectName.replace(/[_-]+/g, ' ');
  const key = objectName.toLocaleLowerCase().trim().replace(/[ -]+/g, '_');
  return TAMIL_OBJECT_NAMES[key] ?? 'ஒரு பொருள்';
}

function localizeGuidanceObjectName(objectName: string, language: VoiceLanguage | string): string {
  const normalizedLanguage = normalizeVoiceLanguage(language);
  const readable = objectName.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (normalizedLanguage === 'en-IN') {
    return readable.replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
  }
  const key = readable.toLocaleLowerCase().replace(/[ -]+/g, '_');
  const translated = TAMIL_OBJECT_NAMES[key];
  return translated ?? readable.replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
}

export function localizeHazardWarning(
  detection: HazardDetection,
  language: VoiceLanguage | string
): string {
  const normalizedLanguage = normalizeVoiceLanguage(language);
  if (normalizedLanguage === 'en-IN') return detection.warningMessage;
  const name = localizeObjectName(detection.objectName, normalizedLanguage);
  const direction =
    detection.direction === 'LEFT'
      ? 'உங்கள் இடது பக்கத்தில்'
      : detection.direction === 'RIGHT'
        ? 'உங்கள் வலது பக்கத்தில்'
        : 'உங்களுக்கு முன்னால்';
  const warning = detection.warningStatus === 'CRITICAL' ? 'எச்சரிக்கை!' : 'கவனம்!';
  return `${warning} ${name} ${direction}.`;
}
