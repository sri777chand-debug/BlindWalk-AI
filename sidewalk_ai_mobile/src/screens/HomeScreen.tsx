import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { AccessibleButton } from '../components/AccessibleButton';
import { useAppSettings } from '../context/SettingsContext';
import { RootStackParamList } from '../navigation/types';
import { Colors, Spacing, Typography } from '../theme/theme';
import { VoiceCompanionPanel } from '../components/VoiceCompanionPanel';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { settings, fontScale } = useAppSettings();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Application Logo & Title */}
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel="Sidewalk AI, Smart Accessibility Assistant"
          style={[
            styles.brandCard,
            { borderWidth: settings.highContrastBorders ? 2 : 1 },
          ]}
        >
          <View style={styles.logoBadge}>
            <Ionicons name="walk" size={40} color={Colors.whiteButtonText} />
            <Ionicons
              name="eye"
              size={20}
              color={Colors.primaryBlue}
              style={styles.logoEye}
            />
          </View>
          <Text
            style={[
              styles.appName,
              { fontSize: Typography.appTitle * fontScale },
            ]}
          >
            Sidewalk AI
          </Text>
          <Text
            style={[
              styles.appSubtitle,
              { fontSize: Typography.body * fontScale },
            ]}
          >
            Smart Accessibility Assistant
          </Text>
          <View style={styles.voicePill}>
            <Ionicons
              name={settings.voiceAlertsEnabled ? 'volume-high' : 'volume-mute'}
              size={18}
              color={Colors.accentCyan}
            />
            <Text style={styles.voicePillText}>
              Voice Alerts: {settings.voiceAlertsEnabled ? 'ON' : 'OFF'}
            </Text>
          </View>
        </View>

        <VoiceCompanionPanel />

        {/* Primary Navigation Actions */}
        <View style={styles.actionsList}>
          <AccessibleButton
            large
            title="Start Detection"
            subtitle="Open rear camera for real-time sidewalk guidance"
            iconName="camera"
            variant="primary"
            accessibilityHint="Opens the live camera screen to detect obstacles"
            onPress={() => navigation.navigate('LiveCamera')}
          />

          <AccessibleButton
            large
            title="Accessibility Map"
            subtitle="View directional path safety & hazard summary"
            iconName="map"
            variant="secondary"
            accessibilityHint="Opens the sidewalk accessibility summary screen"
            onPress={() => navigation.navigate('AccessibilityMap')}
          />

          <AccessibleButton
            large
            title="Detection History"
            subtitle="Review past obstacles with timestamps"
            iconName="time"
            variant="secondary"
            accessibilityHint="Opens previously detected sidewalk hazards"
            onPress={() => navigation.navigate('History')}
          />

          <AccessibleButton
            large
            title="Settings"
            subtitle="Voice alerts, volume, language & accessibility"
            iconName="settings"
            variant="outline"
            accessibilityHint="Opens voice and accessibility preferences"
            onPress={() => navigation.navigate('Settings')}
          />
        </View>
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
    gap: Spacing.lg,
  },
  brandCard: {
    backgroundColor: Colors.surface,
    borderColor: Colors.surfaceBorder,
    borderRadius: 18,
    padding: Spacing.lg,
    alignItems: 'center',
  },
  logoBadge: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: Colors.whiteButtonBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
    borderWidth: 3,
    borderColor: Colors.accentCyan,
  },
  logoEye: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: Colors.whiteButtonBg,
    borderRadius: 10,
  },
  appName: {
    color: Colors.textPrimary,
    fontWeight: '800',
    textAlign: 'center',
  },
  appSubtitle: {
    color: Colors.accentCyan,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  voicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
  },
  voicePillText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  actionsList: {
    gap: Spacing.md,
  },
});

