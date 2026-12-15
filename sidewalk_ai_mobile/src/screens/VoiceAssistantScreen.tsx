import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AccessibleButton } from '../components/AccessibleButton';
import { BottomNavBar } from '../components/BottomNavBar';
import { BurgundyGradient, FadeSlideIn } from '../components/BurgundySurface';
import { useAppSettings } from '../context/SettingsContext';
import { voiceAlertService } from '../services/ttsService';
import { Colors, Spacing, TouchTargets, Typography } from '../theme/theme';
import { AppSettings } from '../types/detection';

const VOICE_LANGUAGES: Array<{ code: AppSettings['language']; label: string }> = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'ta-IN', label: 'Tamil (தமிழ்)' },
  { code: 'en-GB', label: 'English (UK)' },
];

const SPEECH_RATES: Array<{ value: AppSettings['speechRate']; label: string }> = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
];

const VOLUME_OPTIONS = [0.25, 0.5, 0.75, 1.0] as const;

const WAVE_BARS = [0.45, 0.75, 1.0, 0.65, 0.9, 0.55, 0.8];

export const VoiceAssistantScreen: React.FC = () => {
  const { settings, fontScale, updateSettings } = useAppSettings();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [lastSpoken, setLastSpoken] = useState<string>(
    () =>
      voiceAlertService.getLastAnnouncement() ||
      'BlindWalk AI Voice Assistant is ready.'
  );

  const pulseAnim = useRef(new Animated.Value(1)).current;
  const waveAnims = useRef(
    WAVE_BARS.map((val) => new Animated.Value(val * 0.4))
  ).current;

  useEffect(() => {
    if (!isSpeaking || settings.reducedMotion) {
      pulseAnim.setValue(1);
      waveAnims.forEach((anim, idx) => anim.setValue(WAVE_BARS[idx] * 0.4));
      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.14,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1.0,
          duration: 650,
          useNativeDriver: true,
        }),
      ])
    );

    const waveLoops = waveAnims.map((anim, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(anim, {
            toValue: WAVE_BARS[index],
            duration: 280 + index * 55,
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0.28,
            duration: 280 + index * 55,
            useNativeDriver: true,
          }),
        ])
      )
    );

    pulseLoop.start();
    waveLoops.forEach((l) => l.start());

    return () => {
      pulseLoop.stop();
      waveLoops.forEach((l) => l.stop());
    };
  }, [isSpeaking, pulseAnim, settings.reducedMotion, waveAnims]);

  const speakMessage = async (msg: string) => {
    setLastSpoken(msg);
    setIsSpeaking(true);
    await voiceAlertService.speakAnnouncement(msg, settings);
    setTimeout(() => {
      setIsSpeaking(false);
    }, 2200);
  };

  const handleMicPress = async () => {
    if (isSpeaking) {
      await voiceAlertService.stop();
      setIsSpeaking(false);
      return;
    }
    const greeting =
      settings.language === 'ta-IN'
        ? 'BlindWalk AI குரல் உதவியாளர் தயாராக உள்ளது.'
        : 'BlindWalk AI Voice Assistant is active. Path guidance is ready.';
    await speakMessage(greeting);
  };

  const handleRepeatLast = async () => {
    const cached = voiceAlertService.getLastAnnouncement() || lastSpoken;
    await speakMessage(cached);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Status Cards */}
        <FadeSlideIn delay={0}>
          <View style={styles.statusRow}>
            <View style={styles.statusMiniCard}>
              <Ionicons
                name={settings.voiceAlertsEnabled ? 'volume-high' : 'volume-mute'}
                size={20}
                color={Colors.softRose}
              />
              <Text style={styles.statusMiniLabel}>Voice Alerts</Text>
              <Text style={styles.statusMiniValue}>
                {settings.voiceAlertsEnabled ? 'ACTIVE' : 'MUTED'}
              </Text>
            </View>

            <View style={styles.statusMiniCard}>
              <Ionicons name="language" size={20} color={Colors.softRose} />
              <Text style={styles.statusMiniLabel}>Language</Text>
              <Text style={styles.statusMiniValue}>
                {settings.language === 'ta-IN' ? 'Tamil' : settings.language}
              </Text>
            </View>

            <View style={styles.statusMiniCard}>
              <Ionicons name="speedometer" size={20} color={Colors.softRose} />
              <Text style={styles.statusMiniLabel}>Speed</Text>
              <Text style={styles.statusMiniValue}>
                {settings.speechRate.toUpperCase()}
              </Text>
            </View>
          </View>
        </FadeSlideIn>

        {/* Microphone Hero & Animated Audio Waveform */}
        <FadeSlideIn delay={60}>
          <BurgundyGradient variant="blackToDeep" style={styles.micCard}>
            <Text
              style={[
                styles.micHeading,
                { fontSize: Typography.sectionTitle * fontScale },
              ]}
            >
              {isSpeaking ? 'Speaking Announcement...' : 'Tap Microphone to Speak'}
            </Text>

            <View style={styles.micContainer}>
              <Animated.View
                style={[
                  styles.micGlowRing,
                  { transform: [{ scale: pulseAnim }] },
                ]}
              />
              <TouchableOpacity
                accessible
                accessibilityRole="button"
                accessibilityLabel={
                  isSpeaking
                    ? 'Stop voice announcement'
                    : 'Activate voice assistant'
                }
                activeOpacity={0.85}
                onPress={handleMicPress}
                style={styles.micButton}
              >
                <BurgundyGradient
                  variant="burgundyToRose"
                  style={styles.micButtonInner}
                >
                  <Ionicons
                    name={isSpeaking ? 'stop' : 'mic'}
                    size={46}
                    color={Colors.textPrimary}
                  />
                </BurgundyGradient>
              </TouchableOpacity>
            </View>

            {/* Animated Waveform */}
            <View
              accessible
              accessibilityLabel="Audio waveform indicator"
              style={styles.waveformRow}
            >
              {waveAnims.map((anim, idx) => (
                <Animated.View
                  key={idx}
                  style={[
                    styles.waveBar,
                    {
                      transform: [{ scaleY: anim }],
                    },
                  ]}
                />
              ))}
            </View>

            <View style={styles.lastAnnouncementBox}>
              <Text style={styles.lastLabel}>LAST ANNOUNCEMENT</Text>
              <Text style={styles.lastText}>{lastSpoken}</Text>
            </View>
          </BurgundyGradient>
        </FadeSlideIn>

        {/* Repeat Last Announcement */}
        <AccessibleButton
          large
          title="Repeat Last Announcement"
          subtitle="Replays the most recent hazard or navigation cue"
          iconName="repeat"
          variant="primary"
          onPress={handleRepeatLast}
        />

        {/* Language Selector (Tamil & English) */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            Voice Language (Tamil & English)
          </Text>
          <View style={styles.chipGrid}>
            {VOICE_LANGUAGES.map((lang) => {
              const selected = settings.language === lang.code;
              return (
                <TouchableOpacity
                  key={lang.code}
                  accessible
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

        {/* Speech Speed Controls */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            Speech Speed
          </Text>
          <View style={styles.chipRow}>
            {SPEECH_RATES.map((rate) => {
              const selected = settings.speechRate === rate.value;
              return (
                <TouchableOpacity
                  key={rate.value}
                  accessible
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

        {/* Voice Volume Controls */}
        <View style={styles.card}>
          <Text
            style={[
              styles.cardTitle,
              { fontSize: Typography.sectionTitle * fontScale },
            ]}
          >
            Voice Volume ({Math.round(settings.alertVolume * 100)}%)
          </Text>
          <View style={styles.chipRow}>
            {VOLUME_OPTIONS.map((vol) => {
              const selected = Math.abs(settings.alertVolume - vol) < 0.05;
              return (
                <TouchableOpacity
                  key={vol}
                  accessible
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
      </ScrollView>

      <BottomNavBar activeTab="VoiceAssistant" />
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
  statusRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  statusMiniCard: {
    flex: 1,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.sm,
    alignItems: 'center',
    gap: 4,
  },
  statusMiniLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  statusMiniValue: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  micCard: {
    borderRadius: TouchTargets.cardRadius,
    borderWidth: 1.5,
    borderColor: Colors.roseBurgundy,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.md,
  },
  micHeading: {
    color: Colors.textPrimary,
    fontWeight: '800',
    textAlign: 'center',
  },
  micContainer: {
    width: 148,
    height: 148,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micGlowRing: {
    position: 'absolute',
    width: 144,
    height: 144,
    borderRadius: 72,
    backgroundColor: Colors.burgundyGlow,
    borderWidth: 1.5,
    borderColor: Colors.softRose,
  },
  micButton: {
    width: 114,
    height: 114,
    borderRadius: 57,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: Colors.textPrimary,
  },
  micButtonInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
  },
  waveBar: {
    width: 6,
    height: 38,
    borderRadius: 3,
    backgroundColor: Colors.softRose,
  },
  lastAnnouncementBox: {
    width: '100%',
    backgroundColor: 'rgba(8, 8, 8, 0.55)',
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    borderRadius: 14,
    padding: Spacing.sm,
    gap: 4,
  },
  lastLabel: {
    color: Colors.softRose,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  lastText: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  card: {
    backgroundColor: Colors.surfaceElevated,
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
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  langChip: {
    width: '48%',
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
