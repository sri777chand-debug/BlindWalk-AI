import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppSettings } from '../context/SettingsContext';
import { voiceAlertService } from '../services/ttsService';
import { getVoiceCopy } from '../voice/locales';
import { AccessibleButton } from './AccessibleButton';
import { Colors, Spacing } from '../theme/theme';
import { useVoiceAssistant } from '../voice/VoiceAssistantContext';

const STATUS_LABELS: Record<string, string> = {
  IDLE: 'Voice companion is off',
  LISTENING: 'Listening for a command',
  PROCESSING: 'Understanding your command',
  SPEAKING: 'Speaking',
  ERROR: 'Voice companion needs attention',
};

export const VoiceCompanionPanel: React.FC = () => {
  const { settings } = useAppSettings();
  const {
    phase,
    isEnabled,
    microphonePermission,
    errorMessage,
    lastTranscript,
    walkingModeActive,
    detectionPaused,
    enableVoiceAssistant,
    toggleVoiceAssistant,
  } = useVoiceAssistant();
  const copy = getVoiceCopy(settings.language);
  const english = getVoiceCopy('en-IN');

  const handleHelp = () => {
    void voiceAlertService.speakResponse(copy.help, settings, english.help);
  };

  return (
    <View
      style={styles.card}
    >
      <View style={styles.headingRow}>
        <Ionicons
          name={phase === 'LISTENING' ? 'mic' : phase === 'SPEAKING' ? 'volume-high' : 'mic-outline'}
          size={28}
          color={phase === 'ERROR' ? Colors.criticalBorder : Colors.accentCyan}
        />
        <View style={styles.textColumn}>
          <Text style={styles.title}>Voice Companion</Text>
          <Text style={styles.status}>{STATUS_LABELS[phase]}</Text>
        </View>
      </View>

      <Text style={styles.detail}>
        Microphone: {microphonePermission} · Language: {settings.language}
      </Text>
      <Text style={styles.detail}>
        Walking mode: {walkingModeActive ? detectionPaused ? 'paused' : 'active' : 'off'}
      </Text>
      {lastTranscript ? (
        <Text style={styles.transcript} accessibilityLiveRegion="polite">
          Heard: {lastTranscript}
        </Text>
      ) : null}
      {errorMessage ? (
        <Text style={styles.error} accessibilityLiveRegion="assertive">
          {errorMessage}
        </Text>
      ) : null}

      <AccessibleButton
        large
        title={microphonePermission === 'denied'
          ? 'Open Microphone Settings'
          : isEnabled ? phase === 'ERROR' ? 'Retry Voice Companion' : 'Turn Off Voice Companion' : 'Start Voice Companion'}
        subtitle={isEnabled ? 'Hands-free while BlindWalk AI is open' : 'Allow microphone access to speak commands'}
        iconName={isEnabled ? 'mic-off' : 'mic'}
        variant={isEnabled ? 'secondary' : 'primary'}
        onPress={() => {
          if (microphonePermission === 'denied') void Linking.openSettings();
          else if (phase === 'ERROR') void enableVoiceAssistant();
          else void toggleVoiceAssistant();
        }}
      />
      <AccessibleButton
        title="Hear Voice Commands"
        iconName="help-circle"
        variant="outline"
        onPress={handleHelp}
      />
      <Text style={styles.note}>
        Voice recognition runs only while enabled and the app is open. It does not run as a background microphone service.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderColor: Colors.accentCyan,
    borderWidth: 2,
    borderRadius: 16,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  textColumn: { flex: 1, gap: 2 },
  title: { color: Colors.textPrimary, fontSize: 20, fontWeight: '800' },
  status: { color: Colors.accentCyan, fontSize: 16, fontWeight: '700' },
  detail: { color: Colors.textSecondary, fontSize: 14 },
  transcript: { color: Colors.textPrimary, fontSize: 15, fontWeight: '700' },
  error: { color: Colors.criticalBorder, fontSize: 14, fontWeight: '700' },
  note: { color: Colors.textMuted, fontSize: 13, lineHeight: 19 },
});
