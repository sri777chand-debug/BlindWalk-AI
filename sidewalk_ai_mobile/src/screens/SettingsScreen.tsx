import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccessibleButton } from '../components/AccessibleButton';
import { BottomNavBar } from '../components/BottomNavBar';
import { BurgundyGradient, FadeSlideIn } from '../components/BurgundySurface';
import { useAppSettings } from '../context/SettingsContext';
import {
  openEmergencyDialer,
  validateEmergencyPhoneNumber,
} from '../services/emergencyContactService';
import { loadSavedEmergencyContact } from '../services/storageService';
import { voiceAlertService } from '../services/ttsService';
import { Colors, Spacing, TouchTargets, Typography } from '../theme/theme';
import { AppSettings } from '../types/detection';

const VOLUME_OPTIONS = [0.25, 0.5, 0.75, 1.0] as const;
const LANGUAGE_OPTIONS: { code: AppSettings['language']; label: string }[] = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
];
const SPEECH_RATES: { value: AppSettings['speechRate']; label: string }[] = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
];

export const SettingsScreen: React.FC = () => {
  const { settings, fontScale, updateSettings } = useAppSettings();

  const savedEmergencyPhone = settings.emergencyContactPhone.trim();
  const savedValidation = validateEmergencyPhoneNumber(savedEmergencyPhone);
  const hasSavedContact = Boolean(savedEmergencyPhone) && savedValidation.valid;

  const [isEditingContact, setIsEditingContact] = useState(false);
  const [contactDraft, setContactDraft] = useState<string | null>(null);
  const contactInput = contactDraft ?? savedEmergencyPhone;
  const [contactFeedback, setContactFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isSavingContact, setIsSavingContact] = useState(false);
  const [isOpeningDialer, setIsOpeningDialer] = useState(false);

  const showEditor = !hasSavedContact || isEditingContact;
  const hasUnsavedChanges =
    showEditor && contactInput.trim() !== savedEmergencyPhone;

  const handleSaveEmergencyContact = async () => {
    const validation = validateEmergencyPhoneNumber(contactInput);
    if (!validation.valid) {
      setContactFeedback({
        type: 'error',
        message: validation.error ?? 'Enter a valid emergency phone number.',
      });
      return;
    }

    setIsSavingContact(true);
    try {
      await updateSettings({ emergencyContactPhone: validation.formatted });
      setContactDraft(null);
      setIsEditingContact(false);
      setContactFeedback({
        type: 'success',
        message: `Emergency contact saved: ${validation.formatted}`,
      });
    } catch {
      setContactFeedback({
        type: 'error',
        message: 'Could not save the emergency contact on this device. Please try again.',
      });
    } finally {
      setIsSavingContact(false);
    }
  };

  const handleCallEmergencyContact = async () => {
    setIsOpeningDialer(true);
    try {
      const persistedPhone = await loadSavedEmergencyContact();
      const targetPhone = persistedPhone || savedEmergencyPhone;

      if (!targetPhone) {
        const msg = 'No emergency contact is saved. Enter and save a phone number first.';
        setIsEditingContact(true);
        setContactFeedback({ type: 'error', message: msg });
        Alert.alert('Save Emergency Contact First', msg);
        return;
      }

      const result = await openEmergencyDialer(targetPhone);
      if (!result.ok) {
        setContactFeedback({ type: 'error', message: result.message });
        Alert.alert(
          result.reason === 'invalid-contact'
            ? 'Invalid Emergency Contact'
            : 'Phone Dialer Unavailable',
          result.message
        );
        return;
      }

      setContactFeedback({
        type: 'success',
        message: `Phone dialer opened for ${result.formattedNumber}. Confirm and tap call in your phone app.`,
      });
    } finally {
      setIsOpeningDialer(false);
    }
  };

  const activeLanguageLabel =
    settings.language === 'ta-IN' ? 'Tamil (தமிழ்)' : 'English (India)';

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Profile Header Card */}
          <FadeSlideIn delay={0}>
            <BurgundyGradient
              variant="blackToDeep"
              style={[
                styles.profileCard,
                { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
              ]}
            >
              <View style={styles.avatar}>
                <Ionicons name="shield-checkmark" size={28} color={Colors.textPrimary} />
              </View>
              <View style={styles.profileInfo}>
                <Text
                  style={[
                    styles.profileName,
                    { fontSize: Typography.sectionTitle * fontScale },
                  ]}
                >
                  BlindWalk AI Settings
                </Text>
                <Text style={styles.profileMeta}>
                  Language: {activeLanguageLabel}
                </Text>
                <View style={styles.profilePillRow}>
                  <View style={styles.profilePill}>
                    <Text style={styles.profilePillText}>
                      {settings.voiceAlertsEnabled ? 'Voice Alerts ON' : 'Voice Alerts OFF'}
                    </Text>
                  </View>
                  <View style={styles.profilePill}>
                    <Text style={styles.profilePillText}>
                      {hasSavedContact ? 'Emergency Contact Saved' : 'No Emergency Contact'}
                    </Text>
                  </View>
                </View>
              </View>
            </BurgundyGradient>
          </FadeSlideIn>

          {/* Emergency Contact Card */}
          <FadeSlideIn delay={40}>
            <View
              style={[
                styles.card,
                styles.emergencyCard,
                { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
              ]}
            >
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardTitleGroup}>
                  <Ionicons name="call" size={22} color={Colors.softRose} />
                  <Text
                    style={[
                      styles.cardTitle,
                      { fontSize: Typography.sectionTitle * fontScale },
                    ]}
                  >
                    Emergency Contact
                  </Text>
                </View>
                <View
                  accessible
                  accessibilityLabel={
                    hasSavedContact
                      ? 'Emergency contact status: Saved'
                      : 'Emergency contact status: Not set'
                  }
                  style={[
                    styles.statusBadge,
                    hasSavedContact ? styles.statusBadgeSaved : styles.statusBadgeEmpty,
                  ]}
                >
                  <Ionicons
                    name={hasSavedContact ? 'checkmark-circle' : 'alert-circle'}
                    size={14}
                    color={hasSavedContact ? Colors.safeBorder : Colors.warningBorder}
                  />
                  <Text
                    style={[
                      styles.statusBadgeText,
                      {
                        color: hasSavedContact
                          ? Colors.safeBorder
                          : Colors.warningBorder,
                      },
                    ]}
                  >
                    {hasSavedContact ? 'Saved' : 'Not Set'}
                  </Text>
                </View>
              </View>

              {hasSavedContact ? (
                <View style={styles.savedContactBox}>
                  <View style={styles.savedContactInfo}>
                    <Text style={styles.savedContactLabel}>Saved Contact Number</Text>
                    <Text
                      selectable
                      style={[
                        styles.savedContactNumber,
                        { fontSize: Typography.sectionTitle * fontScale },
                      ]}
                    >
                      {savedEmergencyPhone}
                    </Text>
                  </View>
                  <TouchableOpacity
                    accessible
                    accessibilityRole="button"
                    accessibilityLabel={
                      isEditingContact
                        ? 'Cancel editing emergency contact'
                        : 'Edit or update saved emergency contact'
                    }
                    onPress={() => {
                      if (isEditingContact) {
                        setIsEditingContact(false);
                        setContactDraft(null);
                        setContactFeedback(null);
                      } else {
                        setIsEditingContact(true);
                        setContactDraft(savedEmergencyPhone);
                        setContactFeedback(null);
                      }
                    }}
                    style={styles.editToggleButton}
                  >
                    <Ionicons
                      name={isEditingContact ? 'close' : 'create-outline'}
                      size={16}
                      color={Colors.textPrimary}
                    />
                    <Text style={styles.editToggleText}>
                      {isEditingContact ? 'Cancel' : 'Edit'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.cardDesc}>
                  Save a trusted phone number on this device for quick emergency dialing and voice-confirmed assistance.
                </Text>
              )}

              {showEditor ? (
                <View style={styles.editorBlock}>
                  <Text style={styles.inputLabel}>
                    {hasSavedContact ? 'Update Emergency Number' : 'Emergency Phone Number'}
                  </Text>
                  <TextInput
                    accessibilityLabel="Emergency contact phone number"
                    value={contactInput}
                    onChangeText={(text) => {
                      setContactDraft(text);
                      if (contactFeedback?.type === 'error') {
                        setContactFeedback(null);
                      }
                    }}
                    placeholder="e.g. +91 98765 43210"
                    placeholderTextColor={Colors.textMuted}
                    keyboardType="phone-pad"
                    autoCorrect={false}
                    style={styles.phoneInput}
                  />
                  <AccessibleButton
                    title={
                      isSavingContact
                        ? 'Saving Contact...'
                        : hasSavedContact
                          ? 'Update Contact'
                          : 'Save Contact'
                    }
                    iconName="save"
                    variant="secondary"
                    disabled={isSavingContact}
                    onPress={handleSaveEmergencyContact}
                  />
                </View>
              ) : null}

              {contactFeedback ? (
                <View
                  accessible
                  accessibilityLiveRegion="polite"
                  style={[
                    styles.feedbackBanner,
                    contactFeedback.type === 'success'
                      ? styles.feedbackSuccess
                      : styles.feedbackError,
                  ]}
                >
                  <Ionicons
                    name={
                      contactFeedback.type === 'success'
                        ? 'checkmark-circle'
                        : 'alert-circle'
                    }
                    size={18}
                    color={
                      contactFeedback.type === 'success'
                        ? Colors.safeBorder
                        : Colors.softRose
                    }
                  />
                  <Text
                    style={[
                      styles.feedbackText,
                      {
                        color:
                          contactFeedback.type === 'success'
                            ? Colors.safeBorder
                            : Colors.textPrimary,
                      },
                    ]}
                  >
                    {contactFeedback.message}
                  </Text>
                </View>
              ) : null}

              {hasUnsavedChanges && hasSavedContact ? (
                <Text style={styles.unsavedHint}>
                  Tap Update Contact above to save your changes before calling.
                </Text>
              ) : null}

              <AccessibleButton
                large
                title={isOpeningDialer ? 'Opening Phone Dialer...' : 'Call Emergency Contact'}
                subtitle={
                  hasSavedContact
                    ? `Opens phone dialer for ${savedEmergencyPhone}`
                    : 'Save a valid contact number first'
                }
                iconName="call"
                variant="primary"
                disabled={isOpeningDialer}
                accessibilityHint="Opens the Android phone dialer with your saved emergency contact number so you can confirm and place the call"
                onPress={handleCallEmergencyContact}
              />

              <Text style={styles.helperNote}>
                Voice emergency calling announces your saved contact and requires spoken confirmation twice before opening the phone dialer.
              </Text>
            </View>
          </FadeSlideIn>

          {/* Safety & Voice Alerts */}
          <FadeSlideIn delay={80}>
            <View
              style={[
                styles.card,
                { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
              ]}
            >
              <Text
                style={[
                  styles.cardTitle,
                  { fontSize: Typography.sectionTitle * fontScale },
                ]}
              >
                Safety & Alerts
              </Text>

              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.subSettingTitle}>Voice Alerts</Text>
                  <Text style={styles.cardDesc}>
                    Speak obstacle warnings aloud using Android Text-to-Speech
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Enable or disable voice alerts"
                  value={settings.voiceAlertsEnabled}
                  onValueChange={(val) => updateSettings({ voiceAlertsEnabled: val })}
                  trackColor={{ false: '#2C2226', true: Colors.roseBurgundy }}
                  thumbColor={Colors.textPrimary}
                />
              </View>

              <View style={styles.divider} />

              <View style={styles.switchRow}>
                <View style={styles.switchTextWrap}>
                  <Text style={styles.subSettingTitle}>
                    Auto-Report Hazards with GPS
                  </Text>
                  <Text style={styles.cardDesc}>
                    Share detected sidewalk obstacles and GPS location to the safety map
                  </Text>
                </View>
                <Switch
                  accessibilityLabel="Toggle automatic hazard reporting with GPS"
                  value={settings.autoReportToBackend}
                  onValueChange={(val) =>
                    updateSettings({ autoReportToBackend: val })
                  }
                  trackColor={{ false: '#2C2226', true: Colors.roseBurgundy }}
                  thumbColor={Colors.textPrimary}
                />
              </View>
            </View>
          </FadeSlideIn>

          {/* Language & Speech Preferences */}
          <View
            style={[
              styles.card,
              { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
            ]}
          >
            <Text
              style={[
                styles.cardTitle,
                { fontSize: Typography.sectionTitle * fontScale },
              ]}
            >
              Voice & Language
            </Text>

            <Text style={styles.subSettingTitle}>Language</Text>
            <View style={styles.chipRow}>
              {LANGUAGE_OPTIONS.map((lang) => {
                const selected = settings.language === lang.code;
                return (
                  <TouchableOpacity
                    key={lang.code}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => updateSettings({ language: lang.code })}
                    style={[styles.chip, selected && styles.chipSelected]}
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

            <View style={styles.divider} />

            <Text style={styles.subSettingTitle}>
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

            <AccessibleButton
              title="Test Voice Alerts"
              iconName="volume-high"
              variant="secondary"
              onPress={() =>
                voiceAlertService.speakResponse(
                  settings.language === 'ta-IN'
                    ? 'BlindWalk AI குரல் எச்சரிக்கைகள் செயல்பாட்டில் உள்ளன.'
                    : 'BlindWalk AI voice alerts are active.',
                  settings,
                  'BlindWalk AI voice alerts are active.'
                )
              }
            />
          </View>

          {/* Accessibility & Display */}
          <View
            style={[
              styles.card,
              { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
            ]}
          >
            <Text
              style={[
                styles.cardTitle,
                { fontSize: Typography.sectionTitle * fontScale },
              ]}
            >
              Accessibility & Display
            </Text>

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
                trackColor={{ false: '#2C2226', true: Colors.roseBurgundy }}
                thumbColor={Colors.textPrimary}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.subSettingTitle}>High-Contrast Borders</Text>
                <Text style={styles.cardDesc}>
                  Stronger borders around buttons and cards
                </Text>
              </View>
              <Switch
                accessibilityLabel="Toggle high contrast borders"
                value={settings.highContrastBorders}
                onValueChange={(val) => updateSettings({ highContrastBorders: val })}
                trackColor={{ false: '#2C2226', true: Colors.roseBurgundy }}
                thumbColor={Colors.textPrimary}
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
                trackColor={{ false: '#2C2226', true: Colors.roseBurgundy }}
                thumbColor={Colors.textPrimary}
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={styles.subSettingTitle}>Reduced Motion</Text>
                <Text style={styles.cardDesc}>
                  Disable decorative entrance and pulse animations
                </Text>
              </View>
              <Switch
                accessibilityLabel="Toggle reduced motion"
                value={Boolean(settings.reducedMotion)}
                onValueChange={(val) => updateSettings({ reducedMotion: val })}
                trackColor={{ false: '#2C2226', true: Colors.roseBurgundy }}
                thumbColor={Colors.textPrimary}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <BottomNavBar activeTab="Settings" />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    padding: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: TouchTargets.cardRadius,
    borderColor: Colors.roseBurgundy,
    padding: Spacing.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.primaryBurgundy,
    borderWidth: 1.5,
    borderColor: Colors.softRose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInfo: {
    flex: 1,
    gap: 4,
  },
  profileName: {
    color: Colors.textPrimary,
    fontWeight: '900',
  },
  profileMeta: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  profilePillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  profilePill: {
    backgroundColor: 'rgba(8, 8, 8, 0.55)',
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    borderRadius: TouchTargets.pillRadius,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  profilePillText: {
    color: Colors.softRose,
    fontSize: 11,
    fontWeight: '800',
  },
  card: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderRadius: TouchTargets.cardRadius,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  emergencyCard: {
    borderColor: Colors.roseBurgundy,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  cardTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 1,
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontWeight: '800',
    flexShrink: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: TouchTargets.pillRadius,
    borderWidth: 1,
  },
  statusBadgeSaved: {
    backgroundColor: Colors.safeBg,
    borderColor: Colors.safeBorder,
  },
  statusBadgeEmpty: {
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  savedContactBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    borderRadius: 14,
    padding: Spacing.sm,
  },
  savedContactInfo: {
    flex: 1,
    gap: 2,
  },
  savedContactLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  savedContactNumber: {
    color: Colors.textPrimary,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  editToggleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: Colors.burgundyTint,
    borderWidth: 1,
    borderColor: Colors.roseBurgundy,
  },
  editToggleText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  editorBlock: {
    gap: Spacing.xs,
  },
  inputLabel: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  phoneInput: {
    backgroundColor: Colors.background,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 12,
    color: Colors.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 48,
    fontSize: 16,
    fontWeight: '600',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: Spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: Colors.safeBg,
    borderColor: Colors.safeBorder,
  },
  feedbackError: {
    backgroundColor: Colors.criticalBg,
    borderColor: Colors.criticalBorder,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  unsavedHint: {
    color: Colors.warningBorder,
    fontSize: 12,
    fontWeight: '600',
  },
  helperNote: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  subSettingTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  cardDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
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
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  chip: {
    flexGrow: 1,
    minWidth: 70,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  chipSelected: {
    backgroundColor: Colors.primaryBurgundy,
    borderColor: Colors.softRose,
    borderWidth: 1.5,
  },
  chipText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
});
