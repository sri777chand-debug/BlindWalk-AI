import { HazardDetection } from '../types/detection';

export type RootStackParamList = {
  Home: undefined;
  LiveCamera: undefined;
  VoiceAssistant: undefined;
  DetectionResult: {
    detection: HazardDetection;
  };
  Settings: undefined;
  History: undefined;
  AccessibilityMap: undefined;
};
