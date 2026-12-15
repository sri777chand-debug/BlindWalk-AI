import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/theme';
import { useVoiceAssistant } from '../voice/VoiceAssistantContext';

export const VoiceHeaderButton: React.FC = () => {
  const { isEnabled, phase, toggleVoiceAssistant } = useVoiceAssistant();
  const label = isEnabled ? 'Turn voice off' : 'Turn voice on';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${phase.toLocaleLowerCase()}`}
      accessibilityState={{ selected: isEnabled }}
      onPress={() => void toggleVoiceAssistant()}
      style={styles.button}
    >
      <Ionicons name={isEnabled ? 'mic' : 'mic-outline'} size={20} color={Colors.accentCyan} />
      <Text style={styles.label}>Voice</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, minHeight: 40 },
  label: { color: Colors.textPrimary, fontSize: 14, fontWeight: '700' },
});
