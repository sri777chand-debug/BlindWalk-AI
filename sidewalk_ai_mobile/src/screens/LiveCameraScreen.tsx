import React, { useEffect, useState } from 'react';
import {
  AppState,
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Camera } from 'react-native-vision-camera';
import { Ionicons } from '@expo/vector-icons';
import { AccessibleButton } from '../components/AccessibleButton';
import { DetectionOverlay } from '../components/DetectionOverlay';
import { DirectionIndicator } from '../components/DirectionIndicator';
import { useAppSettings } from '../context/SettingsContext';
import { useSidewalkCamera } from '../hooks/useSidewalkCamera';
import { RootStackParamList } from '../navigation/types';
import { Colors, Spacing, Typography } from '../theme/theme';
import { DetectionEngineStatus } from '../types/detection';
import { VoiceCompanionPanel } from '../components/VoiceCompanionPanel';
import { useVoiceAssistant } from '../voice/VoiceAssistantContext';
import { getDirectionalGuidanceCopy, getVoiceCopy } from '../voice/locales';
import { voiceAlertService } from '../services/ttsService';

type Props = NativeStackScreenProps<RootStackParamList, 'LiveCamera'>;

function formatStatusLabel(status: DetectionEngineStatus): string {
  switch (status) {
    case 'SCANNING':
      return 'SCANNING SIDEWALK';
    case 'PAUSED':
      return 'DETECTION PAUSED';
    case 'OBSTACLE_DETECTED':
      return 'OBSTACLE DETECTED';
    case 'AI_DISCONNECTED':
      return 'CAMERA ACTIVE • AI ENGINE STANDBY';
    case 'MODEL_LOAD_ERROR':
      return 'AI MODEL LOAD FAILED';
    case 'PERMISSION_DENIED':
      return 'CAMERA PERMISSION DENIED';
    case 'CAMERA_UNAVAILABLE':
      return 'REAR CAMERA UNAVAILABLE';
    default:
      return 'READY (IDLE)';
  }
}

export const LiveCameraScreen: React.FC<Props> = ({ navigation }) => {
  const { settings, fontScale } = useAppSettings();
  const isFocused = useIsFocused();
  const [appIsActive, setAppIsActive] = useState(
    AppState.currentState === 'active'
  );
  const [cameraPreviewStarted, setCameraPreviewStarted] = useState(false);
  const [cameraPreviewError, setCameraPreviewError] = useState<string | null>(null);
  const {
    cameraRef,
    rearDevice,
    hasPermission,
    permissionDeniedExplicitly,
    isDetecting,
    isPaused,
    status,
    detections,
    latestDetection,
    guidance,
    engineName,
    engineConnected,
    engineError,
    gpsStatusMessage,
    handleRequestPermission,
    openSystemSettings,
    startDetection,
    stopDetection,
    pauseDetection,
    resumeDetection,
    triggerMockUITest,
  } = useSidewalkCamera(settings);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppIsActive(nextState === 'active');
    });
    return () => subscription.remove();
  }, []);

  const cameraIsActive =
    hasPermission && !!rearDevice && isFocused && appIsActive;

  const { registerCameraControls, updateCameraSnapshot } = useVoiceAssistant();

  useEffect(() => registerCameraControls({
    start: startDetection,
    stop: stopDetection,
    pause: pauseDetection,
    resume: resumeDetection,
  }), [registerCameraControls, startDetection, stopDetection, pauseDetection, resumeDetection]);

  useEffect(() => {
    updateCameraSnapshot({
      walking: isDetecting,
      paused: isPaused,
      engineConnected,
      detections,
      latestDetection,
      guidance,
    });
  }, [detections, engineConnected, guidance, isDetecting, isPaused, latestDetection, updateCameraSnapshot]);

  const handleTouchStart = async () => {
    const result = await startDetection();
    if (!result.ok) {
      const copy = getVoiceCopy(settings.language);
      const english = getVoiceCopy('en-IN');
      const key = result.reason === 'camera-permission'
        ? 'cameraPermissionDenied'
        : result.reason === 'camera-unavailable'
          ? 'cameraUnavailable'
          : 'modelUnavailable';
      await voiceAlertService.speakResponse(copy[key], settings, english[key]);
    }
  };

  const [previewSize, setPreviewSize] = useState({ width: 0, height: 0 });

  const handlePreviewLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setPreviewSize({ width, height });
  };

  const activeDirection = latestDetection?.direction ?? null;
  const guidanceMessage = guidance.navigationStatus === 'DETECTION_INACTIVE'
    ? 'Start detection to assess the camera view.'
    : getDirectionalGuidanceCopy(guidance, settings.language);
  const guidanceStatusLabel: Record<typeof guidance.navigationStatus, string> = {
    DETECTION_INACTIVE: 'Detection inactive',
    ASSESSING_VISUAL_EVIDENCE: 'Assessing camera evidence',
    CONTINUE_CAREFULLY: 'No obstacles in camera view • Continue carefully',
    MOVE_LEFT_ONLY_IF_SAFE: 'Move left only if you can confirm it is safe',
    MOVE_RIGHT_ONLY_IF_SAFE: 'Move right only if you can confirm it is safe',
    STOP_PATH_BLOCKED: 'Stop • The path may be blocked',
    STOP_IMMEDIATELY: 'Danger • Stop immediately',
    STOP_DIRECTION_UNCLEAR: 'Stop • A direction cannot be determined',
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <VoiceCompanionPanel />

        {/* Status Banner */}
        <View
          accessible
          accessibilityLiveRegion="polite"
          style={[
            styles.statusBanner,
            status === 'OBSTACLE_DETECTED'
              ? styles.statusAlert
              : status === 'PERMISSION_DENIED' || status === 'MODEL_LOAD_ERROR'
                ? styles.statusCritical
                : styles.statusNormal,
          ]}
        >
          <Ionicons
            name={
              status === 'OBSTACLE_DETECTED' || status === 'MODEL_LOAD_ERROR'
                ? 'warning'
                : isDetecting && !isPaused
                  ? 'radio-button-on'
                  : 'shield-checkmark'
            }
            size={22}
            color={Colors.textPrimary}
          />
          <View style={styles.statusTextWrap}>
            <Text
              style={[
                styles.statusTitle,
                { fontSize: Typography.body * fontScale },
              ]}
            >
              {formatStatusLabel(status)}
            </Text>
            <Text style={styles.statusSub}>
              AI: {engineName} ({engineConnected ? 'Active' : 'Standby'})
            </Text>
            <Text style={styles.statusSub}>{gpsStatusMessage}</Text>
            {engineError ? (
              <Text style={styles.errorText}>{engineError}</Text>
            ) : null}
          </View>
        </View>

        {/* Rear Camera Preview + Reserved Bounding Box Overlay */}
        <View style={styles.cameraContainer} onLayout={handlePreviewLayout}>
          {!hasPermission ? (
            <View style={styles.permissionBox}>
              <Ionicons name="camera-outline" size={48} color={Colors.accentCyan} />
              <Text
                style={[
                  styles.permissionTitle,
                  { fontSize: Typography.sectionTitle * fontScale },
                ]}
              >
                {permissionDeniedExplicitly
                  ? 'Camera Permission Required'
                  : 'Allow Rear Camera Access'}
              </Text>
              <Text
                style={[
                  styles.permissionBody,
                  { fontSize: Typography.body * fontScale },
                ]}
              >
                Sidewalk AI uses the smartphone rear camera to detect obstacles ahead.
                No video is recorded or uploaded.
              </Text>
              <View style={styles.permissionActions}>
                <AccessibleButton
                  title="Grant Camera Permission"
                  iconName="checkmark-circle"
                  variant="primary"
                  onPress={handleRequestPermission}
                />
                {permissionDeniedExplicitly ? (
                  <AccessibleButton
                    title="Open Android Settings"
                    iconName="settings"
                    variant="outline"
                    onPress={openSystemSettings}
                  />
                ) : null}
              </View>
            </View>
          ) : !rearDevice ? (
            <View style={styles.permissionBox}>
              <Ionicons name="alert-circle" size={48} color={Colors.warningBorder} />
              <Text style={styles.permissionTitle}>Rear Camera Not Found</Text>
              <Text style={styles.permissionBody}>
                No physical rear camera was reported on this device or emulator.
              </Text>
            </View>
          ) : (
            <Camera
              ref={cameraRef}
              style={StyleSheet.absoluteFill}
              device={rearDevice}
              isActive={cameraIsActive}
              implementationMode="compatible"
              onStarted={() => {
                setCameraPreviewStarted(false);
                setCameraPreviewError(null);
              }}
              onStopped={() => setCameraPreviewStarted(false)}
              onPreviewStarted={() => {
                setCameraPreviewStarted(true);
                setCameraPreviewError(null);
              }}
              onPreviewStopped={() => setCameraPreviewStarted(false)}
              onError={(error) => {
                setCameraPreviewStarted(false);
                setCameraPreviewError(error.message);
              }}
            />
          )}

          {cameraPreviewError ? (
            <View pointerEvents="none" style={styles.previewStatusBadge}>
              <Text style={styles.previewStatusText} accessibilityLiveRegion="assertive">
                Camera preview failed: {cameraPreviewError}
              </Text>
            </View>
          ) : cameraIsActive && !cameraPreviewStarted ? (
            <View pointerEvents="none" style={styles.previewStatusBadge}>
              <Text style={styles.previewStatusText} accessibilityLiveRegion="polite">
                Starting rear camera preview…
              </Text>
            </View>
          ) : null}

          {/* Bounding-Box & LEFT/CENTRE/RIGHT Overlay */}
          <DetectionOverlay
            detections={detections}
            containerWidth={previewSize.width}
            containerHeight={previewSize.height}
            showRegionGuides={true}
          />
        </View>

        {/* Obstacle Direction Bar (LEFT | CENTRE | RIGHT) */}
        <View style={styles.sectionCard}>
          <Text
            style={[
              styles.sectionLabel,
              { fontSize: Typography.body * fontScale },
            ]}
          >
            Obstacle Direction
          </Text>
          <DirectionIndicator activeDirection={activeDirection} zones={guidance.zones} />
          <Text style={styles.obstacleMeta}>
            Green means no obstacle was detected in that camera zone; it does not confirm a clear walking path.
          </Text>
          <View style={styles.zoneDetails}>
            {(['LEFT', 'CENTRE', 'RIGHT'] as const).map((zone) => {
              const item = guidance.zones[zone];
              const objectSummary = item.objects.length
                ? item.objects.map((object) =>
                  `${object.objectName.replace(/_/g, ' ')} (${Math.round(object.confidence * 100)}% confidence, ${Math.round(object.bboxAreaRatio * 100)}% of image, ${object.proximity.toLowerCase()} image-size estimate)`
                ).join(', ')
                : 'No detections in camera zone';
              return (
                <Text key={zone} style={styles.obstacleMeta}>
                  {zone}: {objectSummary} • Image occupancy {Math.round(item.occupancyRatio * 100)}%
                </Text>
              );
            })}
          </View>
          <View
            accessible
            accessibilityRole="text"
            style={guidance.kind === 'DANGER_STOP' || guidance.kind === 'PATH_BLOCKED' || guidance.kind === 'CENTRE_BLOCKED' || guidance.kind === 'CRITICAL_HAZARD_STOP'
              ? styles.guidanceCritical
              : guidance.kind === 'MOVE_LEFT_IF_SAFE' || guidance.kind === 'MOVE_RIGHT_IF_SAFE' || guidance.kind === 'UNCERTAIN_STOP'
                ? styles.guidanceWarning
                : styles.guidanceNormal}
          >
            <Text style={styles.guidanceStatus}>
              Navigation status: {guidanceStatusLabel[guidance.navigationStatus]}
            </Text>
            <Text style={styles.guidanceStatus}>
              Recommended direction: {guidance.recommendation
                ? `${guidance.recommendation} (only if confirmed safe)`
                : 'None'}
            </Text>
            <Text style={styles.guidanceMessage}>{guidanceMessage}</Text>
          </View>
        </View>

        {/* Latest Obstacle Info Card */}
        <View style={styles.sectionCard}>
          <Text
            style={[
              styles.sectionLabel,
              { fontSize: Typography.body * fontScale },
            ]}
          >
            Detected Obstacle Information
          </Text>
          {latestDetection ? (
            <View style={styles.obstacleInfo}>
              {latestDetection.isMockData ? (
                <View style={styles.mockPill}>
                  <Text style={styles.mockPillText}>
                    MOCK DATA • UI TESTING ONLY
                  </Text>
                </View>
              ) : null}
              <Text
                style={[
                  styles.obstacleName,
                  { fontSize: Typography.sectionTitle * fontScale },
                ]}
              >
                {latestDetection.objectName.replace(/_/g, ' ').toUpperCase()}
              </Text>
              <Text style={styles.obstacleMeta}>
                Confidence: {Math.round(latestDetection.confidence * 100)}% •
                Direction: {latestDetection.direction} • Proximity:{' '}
                {latestDetection.proximity}
              </Text>
              <Text style={styles.obstacleMeta}>
                Status: {latestDetection.warningStatus} • Backend:{' '}
                {latestDetection.backendSyncStatus ?? 'local_only'}
              </Text>
              <Text style={styles.obstacleMessage}>
                {latestDetection.warningMessage}
              </Text>
              <AccessibleButton
                title="Open Detection Result"
                iconName="document-text"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('DetectionResult', {
                    detection: latestDetection,
                  })
                }
              />
            </View>
          ) : (
            <Text style={styles.emptyInfo}>
              Tap Start Detection to run live YOLO inference (On-Device ONNX or
              Flask Server), or use the Mock UI Test button below to preview overlays.
            </Text>
          )}
        </View>

        {/* Primary Detection Controls */}
        <View style={styles.controlsRow}>
          <AccessibleButton
            large
            title="Start Detection"
            iconName="play"
            variant="primary"
            disabled={isDetecting}
            style={styles.controlHalf}
            onPress={handleTouchStart}
          />
          <AccessibleButton
            large
            title="Stop Detection"
            iconName="stop"
            variant="danger"
            disabled={!isDetecting && detections.length === 0}
            style={styles.controlHalf}
            onPress={stopDetection}
          />
        </View>
        <AccessibleButton
          title={isPaused ? 'Resume Detection' : 'Pause Detection'}
          iconName={isPaused ? 'play' : 'pause'}
          variant="outline"
          disabled={!isDetecting}
          onPress={() => isPaused ? resumeDetection() : pauseDetection()}
        />

        {/* Explicit UI-Testing Mock Trigger */}
        <AccessibleButton
          title="Simulate Mock Hazard (UI Test Only)"
          subtitle="Previews bounding box, LEFT/CENTRE/RIGHT & TTS without real AI"
          iconName="flask"
          variant="outline"
          onPress={triggerMockUITest}
        />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: 12,
    borderWidth: 2,
  },
  statusNormal: {
    backgroundColor: Colors.surface,
    borderColor: Colors.surfaceBorder,
  },
  statusAlert: {
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
  },
  statusCritical: {
    backgroundColor: Colors.criticalBg,
    borderColor: Colors.criticalBorder,
  },
  statusTextWrap: {
    flex: 1,
  },
  statusTitle: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  statusSub: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  errorText: {
    color: '#FECACA',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
  },
  cameraContainer: {
    height: 320,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.accentCyan,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewStatusBadge: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.sm,
    right: Spacing.sm,
    alignItems: 'center',
  },
  previewStatusText: {
    color: Colors.textPrimary,
    backgroundColor: 'rgba(6, 19, 37, 0.9)',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: 8,
  },
  permissionBox: {
    padding: Spacing.md,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  permissionTitle: {
    color: Colors.textPrimary,
    fontWeight: '800',
    textAlign: 'center',
  },
  permissionBody: {
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  permissionActions: {
    width: '100%',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  sectionCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  sectionLabel: {
    color: Colors.accentCyan,
    fontWeight: '700',
  },
  obstacleInfo: {
    gap: Spacing.xs,
  },
  mockPill: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.mockBadgeBg,
    borderColor: Colors.mockBadgeBorder,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  mockPillText: {
    color: '#E0E7FF',
    fontSize: 12,
    fontWeight: '800',
  },
  obstacleName: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  obstacleMeta: {
    color: Colors.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
  zoneDetails: {
    gap: 3,
  },
  guidanceNormal: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 10,
    padding: Spacing.sm,
    gap: Spacing.xs,
  },
  guidanceWarning: {
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
    borderWidth: 2,
    borderRadius: 10,
    padding: Spacing.sm,
    gap: Spacing.xs,
  },
  guidanceCritical: {
    backgroundColor: Colors.criticalBg,
    borderColor: Colors.criticalBorder,
    borderWidth: 2,
    borderRadius: 10,
    padding: Spacing.sm,
    gap: Spacing.xs,
  },
  guidanceStatus: {
    color: Colors.textPrimary,
    fontWeight: '800',
    fontSize: Typography.body,
  },
  guidanceMessage: {
    color: Colors.textSecondary,
    fontSize: Typography.body,
    lineHeight: 22,
  },
  obstacleMessage: {
    color: Colors.warningBorder,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
  emptyInfo: {
    color: Colors.textMuted,
    fontSize: 15,
    lineHeight: 22,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  controlHalf: {
    flex: 1,
  },
});
