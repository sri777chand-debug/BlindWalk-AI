# Sidewalk AI – Integrated System Setup, Run & Android APK Build Guide

This workspace integrates all three modules into one end-to-end Android accessibility application:

1. **Mobile Frontend (`sidewalk_ai_mobile/`)** — React Native (Expo Dev Build, TypeScript, Vision Camera v5, `onnxruntime-react-native`, `expo-location`, `expo-speech`, `AsyncStorage`).
2. **AI / ML Module (`sidewalk_ai/`)** — Python YOLO (`yolov8n.pt` + exported `sidewalk_yolo.onnx`), `LEFT`/`CENTRE`/`RIGHT` direction detection, approximate proximity estimation, priority alerts, and training/export scripts.
3. **Backend, GPS & Map (`backend/`)** — Flask REST API, SQLAlchemy + SQLite (`hazards.db`), Haversine GPS nearby search, `/api/detect` YOLO inference bridge, and Leaflet.js/OpenStreetMap accessibility map.

---

## Architecture & Data Flow

The mobile Voice Companion listens only while enabled and the app is foregrounded. It uses native speech recognition in the Android development build, shares the existing camera/AI, GPS, and backend services, and pauses recognition while TTS alerts or responses play. See [`sidewalk_ai_mobile/docs/VOICE_COMPANION.md`](sidewalk_ai_mobile/docs/VOICE_COMPANION.md) for commands, safety behavior, and device setup.

```text
Android Rear Camera (react-native-vision-camera v5)
   │
   ├─► Inference Mode ('auto' | 'onnx' | 'backend')
   │      ├── On-Device: onnxruntime-react-native + assets/models/sidewalk_yolo.onnx
   │      └── Server:    POST http://<PC_LAN_IP>:5000/api/detect -> sidewalk_ai YOLO
   │
   ├─► Bounding Boxes + LEFT/CENTRE/RIGHT + Proximity -> DetectionOverlay
   ├─► Warning Message -> expo-speech (android.speech.tts.TextToSpeech)
   ├─► GPS (expo-location) + Hazard -> POST /api/hazards -> backend/hazards.db
   ├─► HistoryScreen -> Synced Local AsyncStorage + GET /api/hazards (SQLite)
   └─► AccessibilityMapScreen -> GET /api/hazards/nearby + Leaflet /map
```

---

## 1. Running the Integrated Backend (Windows)

```powershell
cd backend
python -m pip install -r requirements.txt
python app.py
```

- Web Accessibility Map: `http://localhost:5000/map`
- API Health Check: `http://localhost:5000/api/health`
- AI Engine Status: `http://localhost:5000/api/detect/status?load=true`

### Configuring Local Network IP for Physical Android Devices
1. Run `ipconfig` in PowerShell and note your Wi-Fi **IPv4 Address** (e.g., `192.168.1.7`).
2. Allow Python/port `5000` through Windows Firewall on your private Wi-Fi network.
3. In the mobile app (**Settings** or **Accessibility Map** screen), set **Flask Backend URL** to `http://192.168.1.7:5000` (do **not** use `localhost`).

---

## 2. Running All Tests

```powershell
# AI/ML module tests (11 tests)
cd sidewalk_ai
python -m pytest tests/ -v

# Backend + E2E AI-to-SQLite integration tests
cd ..\backend
python -m pytest tests/ -v

# Mobile TypeScript unit tests, typecheck & Android Metro bundle verification
cd ..\sidewalk_ai_mobile
npm test
npm run typecheck
npx expo export --platform android
```

---

## 3. Running on Android & Building an APK

> **Prerequisite:** Install **Android Studio** with Android SDK Platform Tools (`adb`), set `ANDROID_HOME`, and enable USB Debugging on your Android phone (or create an Android Emulator with camera & GPS enabled).

### Option A: Build & Run Debug App Directly via USB / Emulator
```powershell
cd sidewalk_ai_mobile
npm install
npx expo prebuild --platform android
npx expo run:android
```

### Option B: Build a Standalone Release / Installable APK Locally (Gradle)
```powershell
cd sidewalk_ai_mobile
npx expo prebuild --platform android
cd android
.\gradlew assembleRelease
```
The generated APK will be output to:
`sidewalk_ai_mobile/android/app/build/outputs/apk/release/app-release.apk`

*(For debug APK testing, run `.\gradlew assembleDebug` -> `android/app/build/outputs/apk/debug/app-debug.apk`.)*

### Option C: Cloud APK Build via EAS (No Local Android SDK Required)
```powershell
cd sidewalk_ai_mobile
npm install -g eas-cli
eas login
eas build -p android --profile preview
```
