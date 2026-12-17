export const enIN = {
  companionEnabled:
    'Voice companion is on. I will listen while the app is open. Say help for commands.',
  companionDisabled: 'Voice companion is off.',
  permissionDenied:
    'Microphone permission is required for voice commands. Enable it in Android settings and try again.',
  recognitionUnavailable:
    'Speech recognition is unavailable on this device. You can still use the touch controls.',
  recognitionError: 'I could not hear that clearly. Please try again.',
  languageUnavailable:
    'Speech recognition does not support the selected language on this device. Choose English or Tamil in settings.',
  unknownCommand: 'I did not understand that command. Say help to hear examples.',
  help:
    'You can say: start or stop walking mode, pause or resume detection, what is ahead, what is on my left or right, is it near, repeat warning, where am I, find nearby hazards, go home, open history, open the accessibility map, open settings, speak slower or faster, change language to English or Tamil, emergency, or cancel.',
  openingCamera: 'Opening the camera. I will start detection when it is ready.',
  walkingStarted:
    'Walking mode is active. Camera detection is running. I will speak detected obstacle warnings. AI estimates do not guarantee a safe path.',
  cameraPermissionDenied:
    'Walking mode did not start because camera permission was denied. Enable camera access in settings and try again.',
  cameraUnavailable:
    'Walking mode did not start because the rear camera is unavailable.',
  modelUnavailable:
    'The camera is available, but the detection model could not start. I cannot describe obstacles until detection is ready.',
  detectionFailure:
    'Live detection stopped after repeated camera or AI errors. I cannot report current obstacles. Check the camera and model, then start walking mode again.',
  walkingStopped: 'Walking mode stopped. Camera detection has stopped.',
  detectionPaused: 'Detection paused. Say resume detection to continue.',
  detectionResumed: 'Detection resumed.',
  startDetectionFirst:
    'Walking mode is not active. Say start walking mode before asking about live detections.',
  detectionIsPaused:
    'Detection is paused. Say resume detection before asking about live detections.',
  noObjectsDetected:
    'No objects are detected in the current camera view. This does not mean the path is clear.',
  directionalGuidance: {
    ASSESSING: 'I am assessing the camera view. Stop until there is enough visual evidence.',
    NO_OBSTACLES: 'No obstacles are detected in the camera view. Continue carefully; the camera cannot confirm the walking path is clear.',
    MOVE_LEFT_IF_SAFE: 'The centre appears obstructed. The left side appears clearer in the camera view. Move left only if you can confirm it is safe from your surroundings.',
    MOVE_RIGHT_IF_SAFE: 'The centre appears obstructed. The right side appears clearer in the camera view. Move right only if you can confirm it is safe from your surroundings.',
    CRITICAL_HAZARD_STOP: 'A critical hazard is detected in the camera view. Stop immediately while I assess the surrounding zones.',
    CENTRE_BLOCKED: 'An obstacle is detected in the centre. I cannot identify a clearly preferable direction from the camera view. Stop.',
    PATH_BLOCKED: 'Obstacles are detected on both sides. The camera view suggests the path may be blocked. Stop walking.',
    DANGER_STOP: 'Danger. Obstacles are detected across the camera view. Stop immediately.',
    UNCERTAIN_STOP: 'Unable to determine a safe direction from the camera view. Please stop.',
  },
  obstacleOnLeftMoveRight: 'An obstacle is detected on your left. The right side appears clearer in the camera view. Move right only if you can confirm it is safe from your surroundings.',
  obstacleOnRightMoveLeft: 'An obstacle is detected on your right. The left side appears clearer in the camera view. Move left only if you can confirm it is safe from your surroundings.',
  criticalHazardOnSide: (objectName: string, side: string) =>
    `Critical ${objectName} detected on your ${side}. Stop immediately while I assess the surrounding camera zones.`,
  detectedObjectAt: (objectName: string, position: string) =>
    `${objectName} detected ${position}.`,
  multipleObstaclesDetected: () => 'Multiple obstacles detected ahead.',
  moveOnlyIfSafe: (direction: string) =>
    `Move ${direction} only if you can confirm it is safe from your surroundings.`,
  stopWalking: 'Stop.',
  stopImmediately: 'Stop immediately.',
  noObjectsInDirection: (direction: string) =>
    `No objects are detected ${direction} in the current camera view. This does not mean the path is clear.`,
  objectsInDirection: (direction: string, objects: string) =>
    `The camera currently detects ${objects} ${direction}. These are AI detections, not registered reports.`,
  noRecentWarning: 'There is no recent obstacle warning to repeat.',
  approximateProximity: (name: string, proximity: string) =>
    `The image-size estimate for the ${name} is ${proximity.toLowerCase()} proximity. It is approximate and is not a measured distance.`,
  proximityUnknown:
    'The current detection does not have a reliable proximity estimate.',
  locationPermissionDenied:
    'Location permission is not available. Enable location access to read your GPS position.',
  gpsUnavailable: 'I could not get a current GPS position. Please try again outdoors.',
  currentLocation: (latitude: string, longitude: string) =>
    `Your device GPS reports latitude ${latitude} and longitude ${longitude}. This is a coordinate reading, not turn-by-turn guidance.`,
  backendUnavailable:
    'The hazard database cannot be reached right now. Nearby registered reports are unavailable.',
  noNearbyHazards:
    'No registered hazards were found within 500 metres. This does not mean the path is clear.',
  nearbyHazards: (count: number, details: string) =>
    `The shared hazard database has ${count} registered report${count === 1 ? '' : 's'} within 500 metres: ${details}. These are saved database reports, separate from live camera detections.`,
  directionsUnavailable:
    'Turn-by-turn directions are not connected. Set a destination in a navigation service before travelling.',
  navigationConfirmed: (destination: string) => `Opening ${destination}.`,
  navigationUnavailable: 'I could not open that screen. Please try again.',
  alreadyHome: 'You are already on the home screen.',
  rateSlower: 'Speech rate set slower.',
  rateFaster: 'Speech rate set faster.',
  rateMinimum: 'Speech is already at its slowest setting.',
  rateMaximum: 'Speech is already at its fastest setting.',
  volumeIncreased: 'Speech volume increased.',
  volumeDecreased: 'Speech volume decreased.',
  volumeMaximum: 'Speech volume is already at maximum.',
  volumeMinimum: 'Speech volume is already at minimum.',
  languageEnglish: 'Language set to English, India.',
  languageTamil: 'Language set to Tamil, India.',
  emergencyConfirm:
    'Emergency assistance requested. Say yes to continue, or say cancel.',
  emergencyAboutToContact: (phone: string) =>
    `About to contact your saved emergency contact ${phone}. Say yes for the first confirmation, or say cancel.`,
  emergencyNoContact:
    'No emergency contact is saved. Add a valid phone number in settings before using voice calling. No call or location was shared.',
  emergencyInvalidContact:
    'The saved emergency contact is not a valid phone number. Update it in settings. No call was started.',
  emergencyConfirmCall: (phone: string) =>
    `First confirmation received. Please confirm a second time to open the phone dialer for ${phone}. Say confirm call or yes to proceed, or say cancel.`,
  emergencyConfirmLocation:
    'The phone dialer was opened. Review the number and place the call there. Do you also want to share your current GPS coordinates? Say confirm location or cancel.',
  emergencyCallOpened:
    'The phone dialer is open with your saved emergency contact. Check the number and complete the call in the phone app.',
  emergencyDialerUnavailable:
    'I could not open the phone dialer on this device. No call was placed.',
  emergencyCancelled: 'Emergency assistance cancelled. No call or location was shared.',
  emergencyNotConfirmedCancelled:
    'Emergency call was not confirmed and has been cancelled. No call was placed.',
  emergencyTimedOut:
    'Emergency confirmation timed out and was cancelled. No call was placed.',
  emergencyLocationUnavailable:
    'I could not get a current GPS position, so I did not share a location.',
  emergencyLocationShareOpened:
    'The device share sheet returned after your choice. BlindWalk AI cannot verify whether the recipient received your coordinates.',
  emergencyLocationCancelled:
    'Location sharing was cancelled. No coordinates were shared through the device share sheet.',
} as const;
