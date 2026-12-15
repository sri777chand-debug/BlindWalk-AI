import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccessibleButton } from '../components/AccessibleButton';
import {
  getBackendBaseUrl,
  setBackendBaseUrl,
} from '../config/apiConfig';
import { useAppSettings } from '../context/SettingsContext';
import { voiceAlertService } from '../services/ttsService';
import { Colors, Spacing, Typography } from '../theme/theme';
import { AIInferenceMode, AppSettings } from '../types/detection';

const VOLUME_OPTIONS = [0.25, 0.5, 0.75, 1.0] as const;
const LANGUAGE_OPTIONS: { code: AppSettings['language']; label: string }[] = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'ta-IN', label: 'Tamil (India)' },
];
const SPEECH_RATES: { value: AppSettings['speechRate']; label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
];
const AI_MODES: { value: AIInferenceMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'onnx', label: 'ONNX Mobile' },
  { value: 'backend', label: 'Flask Server' },
];

export const SettingsScreen: React.FC = () => {
  const { settings, fontScale, updateSettings } = useAppSettings();
  const [backendUrl, setBackendUrl] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [emergencyPhoneDraft, setEmergencyPhoneDraft] = useState<string | null>(null);
  const emergencyPhone = emergencyPhoneDraft ?? settings.emergencyContactPhone;

  useEffect(() => {
    getBackendBaseUrl().then(setBackendUrl);
  }, []);

  const handleSaveBackendUrl = async () => {
    const normalized = await setBackendBaseUrl(backendUrl);
    setBackendUrl(normalized);
    setSavedNotice(`Saved backend URL: ${normalized}`);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Voice Alert Toggle */}
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text
                style={[
                  styles.cardTitle,
                  { fontSize: Typography.sectionTitle * fontScale },
                ]}
              >
                Voice Alerts
              </Text>
              <Text style={styles.cardDesc}>
                Speak obstacle warnings aloud using Android Text-to-Speech
              </Text>
            </View>
            <Switch
              accessibilityLabel="Enable or disable voice alerts"
              value={settings.voiceAlertsEnabled}
              onValueChange={(val) => updateSettings({ voiceAlertsEnabled: val })}
              trackColor={{ false: '#334155', true: Colors.primaryBlueBright }}
              thumbColor={Colors.whiteButtonBg}
            />
          </View>
        </View>

        {/* AI Inference Engine & Backend Reporting */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            AI & Backend Integration
          </Text>
          <Text style={styles.subSettingTitle}>Inference Engine Mode</Text>
          <View style={styles.chipRow}>
            {AI_MODES.map((mode) => {
              const selected = settings.aiInferenceMode === mode.value;
              return (
                <TouchableOpacity
                  key={mode.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => updateSettings({ aiInferenceMode: mode.value })}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {mode.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.subSettingTitle}>
                Auto-Report Hazards with GPS
              </Text>
              <Text style={styles.cardDesc}>
                Send detected obstacles and GPS coordinates to Flask SQLite
              </Text>
            </View>
            <Switch
              accessibilityLabel="Toggle automatic backend hazard reporting"
              value={settings.autoReportToBackend}
              onValueChange={(val) =>
                updateSettings({ autoReportToBackend: val })
              }
              trackColor={{ false: '#334155', true: Colors.primaryBlueBright }}
              thumbColor={Colors.whiteButtonBg}
            />
          </View>

          <View style={styles.divider} />

          <Text style={styles.subSettingTitle}>Flask Backend URL (LAN IP)</Text>
          <TextInput
            accessibilityLabel="Flask backend URL"
            value={backendUrl}
            onChangeText={setBackendUrl}
            placeholder="http://192.168.1.7:5000"
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.urlInput}
          />
          {savedNotice ? <Text style={styles.savedText}>{savedNotice}</Text> : null}
          <AccessibleButton
            title="Save Backend URL"
            iconName="save"
            variant="secondary"
            onPress={handleSaveBackendUrl}
          />
        </View>

        {/* Confirmation-based emergency contact */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            Emergency Contact
          </Text>
          <Text style={styles.cardDesc}>
            Stored on this device. Voice calling requires spoken confirmation twice and opens the phone dialer for you to complete the call.
          </Text>
          <TextInput
            accessibilityLabel="Emergency contact phone number"
            value={emergencyPhone}
            onChangeText={setEmergencyPhoneDraft}
            placeholder="Enter a trusted contact number"
            placeholderTextColor={Colors.textMuted}
            keyboardType="phone-pad"
            autoCorrect={false}
            style={styles.urlInput}
          />
          <AccessibleButton
            title="Save Emergency Contact"
            iconName="call"
            variant="secondary"
            onPress={async () => {
              await updateSettings({ emergencyContactPhone: emergencyPhone.trim() });
              setEmergencyPhoneDraft(null);
              setSavedNotice('Emergency contact saved on this device.');
            }}
          />
        </View>

        {/* Alert Volume */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            Alert Volume ({Math.round(settings.alertVolume * 100)}%)
          </Text>
          <View style={styles.chipRow}>
            {VOLUME_OPTIONS.map((vol) => {
              const selected = Math.abs(settings.alertVolume - vol) < 0.05;
              return (
                <TouchableOpacity
                  key={vol}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => updateSettings({ alertVolume: vol })}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {Math.round(vol * 100)}%
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Language Selection */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            Language
          </Text>
          <View style={styles.chipGrid}>
            {LANGUAGE_OPTIONS.map((lang) => {
              const selected = settings.language === lang.code;
              return (
                <TouchableOpacity
                  key={lang.code}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => updateSettings({ language: lang.code })}
                  style={[styles.langChip, selected && styles.chipSelected]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {lang.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Accessibility Settings */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            Accessibility Settings
          </Text>

          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.subSettingTitle}>High-Contrast Borders</Text>
              <Text style={styles.cardDesc}>
                Stronger bright borders around buttons and cards
              </Text>
            </View>
            <Switch
              accessibilityLabel="Toggle high contrast borders"
              value={settings.highContrastBorders}
              onValueChange={(val) => updateSettings({ highContrastBorders: val })}
              trackColor={{ false: '#334155', true: Colors.primaryBlueBright }}
              thumbColor={Colors.whiteButtonBg}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.subSettingTitle}>Large Text Mode</Text>
              <Text style={styles.cardDesc}>
                Increase label and button font size across screens
              </Text>
            </View>
            <Switch
              accessibilityLabel="Toggle large text mode"
              value={settings.largeTextMode}
              onValueChange={(val) => updateSettings({ largeTextMode: val })}
              trackColor={{ false: '#334155', true: Colors.primaryBlueBright }}
              thumbColor={Colors.whiteButtonBg}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.switchTextWrap}>
              <Text style={styles.subSettingTitle}>Haptic Feedback</Text>
              <Text style={styles.cardDesc}>
                Vibrate on critical hazard detection when supported
              </Text>
            </View>
            <Switch
              accessibilityLabel="Toggle haptic feedback"
              value={settings.hapticFeedbackEnabled}
              onValueChange={(val) =>
                updateSettings({ hapticFeedbackEnabled: val })
              }
              trackColor={{ false: '#334155', true: Colors.primaryBlueBright }}
              thumbColor={Colors.whiteButtonBg}
            />
          </View>

          <View style={styles.divider} />

          <Text style={styles.subSettingTitle}>Speech Rate</Text>
          <View style={styles.chipRow}>
            {SPEECH_RATES.map((rate) => {
              const selected = settings.speechRate === rate.value;
              return (
                <TouchableOpacity
                  key={rate.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => updateSettings({ speechRate: rate.value })}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {rate.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <AccessibleButton
          title="Test Voice Settings"
          iconName="volume-high"
          variant="primary"
          onPress={() => voiceAlertService.speakResponse(
            settings.language === 'ta-IN'
              ? 'Sidewalk AI குரல் எச்சரிக்கைகள் செயல்பாட்டில் உள்ளன.'
              : 'Sidewalk AI voice alerts are active.',
            settings,
            'Sidewalk AI voice alerts are active.'
          )}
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
  card: {
    backgroundColor: Colors.surface,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  subSettingTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  cardDesc: {
    color: Colors.textSecondary,
    fontSize: 14,
    marginTop: 2,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  switchTextWrap: {
    flex: 1,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.surfaceBorder,
    marginVertical: 4,
  },
  urlInput: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 10,
    color: Colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  savedText: {
    color: Colors.safeBorder,
    fontSize: 13,
    fontWeight: '700',
  },
  chipRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  chip: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  langChip: {
    width: '48%',
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  chipSelected: {
    backgroundColor: Colors.whiteButtonBg,
    borderColor: Colors.accentCyan,
    borderWidth: 2,
  },
  chipText: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: Colors.whiteButtonText,
    fontWeight: '800',
  },
});
