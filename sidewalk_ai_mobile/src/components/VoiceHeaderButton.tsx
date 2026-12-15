import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/theme';
import { useVoiceAssistant } from '../voice/VoiceAssistantContext';

export const VoiceHeaderButton: React.FC = () => {
  const { isSpeechEnabled, phase, toggleSpeechOutput } = useVoiceAssistant();
  const label = isSpeechEnabled ? 'Mute assistant' : 'Resume speaking';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${phase.toLocaleLowerCase()}`}
      accessibilityState={{ selected: isSpeechEnabled }}
      onPress={toggleSpeechOutput}
      style={styles.button}
    >
      <Ionicons name={isSpeechEnabled ? 'volume-high' : 'volume-mute'} size={20} color={Colors.accentCyan} />
      <Text style={styles.label}>{isSpeechEnabled ? 'Mute' : 'Speak'}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, minHeight: 40 },
  label: { color: Colors.textPrimary, fontSize: 14, fontWeight: '700' },
});
