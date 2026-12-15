# Voice Companion

Voice Companion adds spoken command recognition to the existing Sidewalk AI mobile app. It uses the existing Vision Camera and AI engines, navigation stack, location service, hazard API, AsyncStorage settings, and Expo Speech text-to-speech.

## Turn voice on

Open the app and use **Start Voice Companion** on Home, or the **Voice** control in any screen header. Grant microphone permission when Android asks. Once enabled, the app listens while it stays in the foreground. Say **help** to hear the command list. Use the same control to stop listening.

Voice Companion does not use a wake word and does not start recording automatically at app launch. It does not run a microphone service in the background. Android may stop recognition when another app takes the foreground; recognition restarts when BlindWalk AI returns to the foreground.

## Commands

Commands accept common English variations and a starter set of Tamil phrases. Recognition accuracy depends on the Android speech service and installed language models.

| Intent | English examples | Tamil examples |
| --- | --- | --- |
| Walking mode | Start walking mode; stop walking mode | நடக்கும் முறையை தொடங்கு; நடக்கும் முறையை நிறுத்து |
| Detection | Pause detection; resume detection | கண்டறிதலை இடைநிறுத்து; கண்டறிதலை தொடரு |
| Live camera questions | What is ahead?; what is on my left/right?; is it near?; repeat warning | முன்னால் என்ன; இடது பக்கம் என்ன; எச்சரிக்கையை மீண்டும் சொல் |
| Location and reports | Where am I?; find nearby hazards; are there obstacles nearby? | நான் எங்கே இருக்கிறேன்; அருகிலுள்ள அபாயங்கள் |
| Navigation | Go home; open history; open accessibility map; open settings; go back | முகப்புக்குச் செல்; வரலாற்றை திற; வரைபடத்தை திற; அமைப்புகளை திற |
| Preferences | Speak slower/faster; increase/decrease volume; change language to English/Tamil | மெதுவாக பேசு; வேகமாக பேசு; ஒலியை அதிகரி; தமிழில் பேசு |
| Emergency | Emergency; I need help; call my emergency contact; cancel | அவசரம்; எனக்கு உதவி வேண்டும்; ரத்து |

The voice language is `en-IN` or `ta-IN`; it is saved with the rest of the app settings. Speech rate and per-utterance speech volume are also saved. Tamil text-to-speech checks installed system voices and falls back to English when needed. Speech recognition reports an error and stops listening if the selected language is unavailable.

## Android development build

Speech recognition uses the native Android `SpeechRecognizer` through `expo-speech-recognition`. Expo Go does not include this native module. The app config plugin adds `RECORD_AUDIO`, speech recognition service visibility, and permission descriptions; it does not add a background microphone service.

From `sidewalk_ai_mobile/`, build and install a development client:

```powershell
npm install
npx expo prebuild --platform android
npx expo run:android
```

After installation, start Metro for the development client:

```powershell
npx expo start --dev-client
```

Use a physical Android device with the Google speech service available. For Tamil, install the device's Tamil speech recognition and text-to-speech language data. Emulator and simulator language availability may differ from a physical device.

## Data and safety behavior

- Live object questions read the current output from the connected AI engine. If the model is disconnected, unavailable, paused, or has no current detections, the assistant says so. An empty detection frame is not described as a clear or safe path.
- Proximity is the existing bounding-box image-size estimate, not a measured distance. Hazard alerts do not guarantee pedestrian safety.
- Nearby hazard queries require GPS permission and the Flask backend. They query registered reports within 500 metres and identify them as saved database reports, separate from live AI detections. The current backend response does not include reporter identity, so the assistant does not claim that a specific report came from another person.
- **Where am I?** reads the device's current GPS latitude and longitude. It does not reverse-geocode an address. Turn-by-turn directions are not implemented because this repository has no destination or routing service.
- Emergency calls require a phone number configured in Settings, a spoken confirmation, and a second spoken confirmation. BlindWalk AI opens the operating system dialer; the user reviews the number and places the call there. Location sharing requires a separate spoken confirmation and opens the system share sheet with the current GPS coordinates. BlindWalk AI cannot verify delivery. Missing contacts, GPS, or phone capabilities result in a spoken explanation without placing a call or sharing coordinates.
- The app does not send microphone recordings to its own backend. Recognition is provided by the device speech service; the Android provider may use network speech recognition depending on device configuration.

## Device test checklist

Test on a physical Android device after installing the development build:

1. Enable Voice Companion from Home and verify the permission and listening state.
2. Start, pause, resume, and stop walking mode by voice; verify the rear camera and actual model state.
3. Query ahead, left, right, proximity, and repeat warning with real camera detections. Verify an unconnected model never produces an invented result.
4. Query GPS and nearby backend reports with location permission granted, denied, and with the backend offline.
5. Navigate to Home, History, Accessibility Map, and Settings by voice.
6. Switch recognition and speech between `en-IN` and `ta-IN`; verify installed language data and spoken fallback behavior.
7. Exercise emergency confirmation, cancellation, invalid/missing contact, dialer opening, GPS denial, and share-sheet cancellation. Do not use a real call recipient during testing.
8. Background and foreground the app; confirm recognition stops in the background and resumes only after returning to the app.

Automated parser and localization tests do not replace this device test. No physical-device speech, camera, emergency, or Tamil language test is claimed by this implementation.
