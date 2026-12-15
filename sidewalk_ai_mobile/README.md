# Sidewalk AI – Smart Accessibility Assistant (React Native Android)

Accessible dark-blue-and-white React Native TypeScript mobile application helping visually impaired pedestrians detect sidewalk obstacles using the rear smartphone camera and native Android Text-to-Speech.

> **Technology Choice:** Built with **Expo Development Build (`expo-dev-client` + Expo Prebuild)**, **TypeScript**, **React Navigation**, **React Native Vision Camera**, **Expo Speech** (`android.speech.tts.TextToSpeech`), and **AsyncStorage**.
> Because `react-native-vision-camera` requires native Android camera APIs, it runs in a **Development Build / Native Android build** (`npx expo run:android`), not in standard Expo Go.

---

## Project Structure

```text
sidewalk_ai_mobile/
├── App.tsx
├── app.json
├── package.json
├── tsconfig.json
├── docs/
│   └── AI_INTEGRATION.md            # Guide for connecting ONNX/YOLO AI modules
└── src/
    ├── ai/
    │   ├── aiIntegration.ts         # IAIDetectionEngine contract, direction & warning mapper
    │   └── mockTestFixtures.ts      # UI-testing-only mock hazard fixtures
    ├── components/
    │   ├── AccessibleButton.tsx     # High-contrast large button with accessibility props
    │   ├── DetectionOverlay.tsx     # Reserved AI bounding-box & LEFT|CENTRE|RIGHT overlay
    │   └── DirectionIndicator.tsx   # Visual LEFT | CENTRE | RIGHT indicator
    ├── context/
    │   └── SettingsContext.tsx      # Global settings & large-text scale provider
    ├── hooks/
    │   └── useSidewalkCamera.ts     # Camera permissions, rear device, start/stop loop
    ├── navigation/
    │   ├── AppNavigator.tsx
    │   └── types.ts
    ├── screens/
    │   ├── HomeScreen.tsx
    │   ├── LiveCameraScreen.tsx
    │   ├── DetectionResultScreen.tsx
    │   ├── SettingsScreen.tsx
    │   ├── HistoryScreen.tsx
    │   └── AccessibilityMapScreen.tsx
    ├── services/
    │   ├── cameraService.ts         # Frame processing pipeline separated from UI
    │   ├── storageService.ts        # AsyncStorage persistence for settings & history
    │   └── ttsService.ts            # Voice alert & cooldown wrapper over expo-speech
    ├── theme/
    │   └── theme.ts                 # Dark blue & white high-contrast tokens
    └── types/
        └── detection.ts             # Core TypeScript types
```

---

## Installation Commands

```bash
cd sidewalk_ai_mobile
npm install
```

*(Dependencies were installed via `npx expo install` for Expo SDK 58 / React Native 0.88 compatibility.)*

---

## Verification Commands

```bash
# 1. TypeScript type check
npx tsc --noEmit

# 2. Bundle Android JS/assets via Metro (does not require Android SDK)
npx expo export --platform android
```

---

## Running on Android (Requires Android SDK / Android Studio)

1. Install **Android Studio** with Android SDK & Platform Tools (`adb`), and set `ANDROID_HOME`.
2. Connect an Android device via USB (USB debugging enabled) or start an Android Emulator with a virtual rear camera.
3. Generate the native `android/` project and build/install the Development Client onto your Android device:
   ```bash
   npx expo prebuild --platform android
   npx expo run:android
   ```
4. For subsequent JS/TS edits without native dependency changes, start Metro:
   ```bash
   npx expo start --dev-client
   ```

---

## Connecting the AI Detection Module

See [docs/AI_INTEGRATION.md](docs/AI_INTEGRATION.md) for the `IAIDetectionEngine` contract and instructions to connect `sidewalk_ai/models/exported/sidewalk_yolo.onnx`.

## Voice Companion

The app includes hands-free English (India) and Tamil (India) voice commands for walking mode, live detection questions, location and registered nearby hazards, app navigation, speech settings, and confirmation-based emergency assistance. Enable it from Home or the Voice control in any screen header. Native speech recognition requires an Android development build; it is not available in Expo Go. See [docs/VOICE_COMPANION.md](docs/VOICE_COMPANION.md) for the Android build steps, privacy behavior, supported commands, and device test checklist.

