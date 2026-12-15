import React, { useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { AccessibleButton } from '../components/AccessibleButton';
import { BottomNavBar } from '../components/BottomNavBar';
import { BurgundyGradient, FadeSlideIn } from '../components/BurgundySurface';
import { useAppSettings } from '../context/SettingsContext';
import { RootStackParamList } from '../navigation/types';
import { VoiceCompanionPanel } from '../components/VoiceCompanionPanel';
import { loadDetectionHistory } from '../services/storageService';
import { Colors, Spacing, TouchTargets, Typography } from '../theme/theme';
import { HazardDetection } from '../types/detection';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { settings, fontScale } = useAppSettings();
  const [recentItems, setRecentItems] = useState<HazardDetection[]>([]);

  useFocusEffect(
    useCallback(() => {
      loadDetectionHistory().then((items) => setRecentItems(items.slice(0, 3)));
    }, [])
  );

  const quickActions: {
    title: string;
    subtitle: string;
    icon: keyof typeof Ionicons.glyphMap;
    route: keyof RootStackParamList;
    hint: string;
  }[] = [
    {
      title: 'AI Detection',
      subtitle: 'Live obstacle scan',
      icon: 'scan',
      route: 'LiveCamera',
      hint: 'Opens live camera object detection',
    },
    {
      title: 'Voice Assistant',
      subtitle: settings.language === 'ta-IN' ? 'Tamil & English' : 'Speech & alerts',
      icon: 'mic',
      route: 'VoiceAssistant',
      hint: 'Opens voice assistant and speech controls',
    },
    {
      title: 'Smart Map',
      subtitle: 'GPS hazard radar',
      icon: 'map',
      route: 'AccessibilityMap',
      hint: 'Opens smart accessibility map',
    },
    {
      title: 'History',
      subtitle: `${recentItems.length} recent logs`,
      icon: 'time',
      route: 'History',
      hint: 'Opens detection history',
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Welcome & Brand Header */}
        <FadeSlideIn delay={0}>
          <BurgundyGradient
            variant="blackToDeep"
            style={[
              styles.heroCard,
              { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
            ]}
          >
            <View style={styles.heroTopRow}>
              <View style={styles.brandRow}>
                <View style={styles.logoCircle}>
                  <Ionicons name="walk" size={24} color={Colors.textPrimary} />
                </View>
                <View>
                  <Text style={styles.brandTag}>BLINDWALK AI</Text>
                  <Text style={styles.brandSub}>Smart Navigation Assistant</Text>
                </View>
              </View>

              <View
                accessible
                accessibilityLabel={`Voice alerts ${settings.voiceAlertsEnabled ? 'enabled' : 'disabled'}`}
                style={styles.statusPill}
              >
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: settings.voiceAlertsEnabled
                        ? Colors.safeBorder
                        : Colors.textMuted,
                    },
                  ]}
                />
                <Text style={styles.statusPillText}>
                  {settings.voiceAlertsEnabled ? 'VOICE ON' : 'VOICE OFF'}
                </Text>
              </View>
            </View>

            <Text
              accessible
              accessibilityRole="header"
              style={[
                styles.heroHeading,
                { fontSize: Typography.heroTitle * fontScale },
              ]}
            >
              WALK WITH CONFIDENCE.
            </Text>

            <Text
              style={[
                styles.heroLead,
                { fontSize: Typography.body * fontScale },
              ]}
            >
              Real-time sidewalk hazard detection, directional guidance, and
              spoken alerts designed for effortless mobility.
            </Text>

            <AccessibleButton
              large
              title="Start Detection"
              subtitle="Launch rear camera & AI obstacle guidance"
              iconName="camera"
              variant="primary"
              accessibilityHint="Opens the live camera screen to detect obstacles"
              onPress={() => navigation.navigate('LiveCamera')}
            />
          </BurgundyGradient>
        </FadeSlideIn>

        <FadeSlideIn delay={35}>
          <VoiceCompanionPanel />
        </FadeSlideIn>

        {/* Live Camera Preview Card */}
        <FadeSlideIn delay={70}>
          <TouchableOpacity
            accessible
            accessibilityRole="button"
            accessibilityLabel="Live Camera Preview Card. Tap to open AI Object Detection"
            activeOpacity={0.86}
            onPress={() => navigation.navigate('LiveCamera')}
            style={[
              styles.previewCard,
              { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
            ]}
          >
            <View style={styles.previewHeader}>
              <View style={styles.previewBadge}>
                <Ionicons name="videocam" size={16} color={Colors.softRose} />
                <Text style={styles.previewBadgeText}>AI VISION READY</Text>
              </View>
              <Text style={styles.engineChip}>
                Engine: {settings.aiInferenceMode.toUpperCase()}
              </Text>
            </View>

            <View style={styles.previewFrame}>
              <View style={styles.reticleBox}>
                <Ionicons
                  name="scan-outline"
                  size={44}
                  color={Colors.softRose}
                />
                <Text
                  style={[
                    styles.previewTitle,
                    { fontSize: Typography.sectionTitle * fontScale },
                  ]}
                >
                  Tap to Activate Live Camera
                </Text>
                <Text style={styles.previewDesc}>
                  Detects vehicles, open manholes, poles & obstacles across LEFT,
                  CENTRE, and RIGHT zones.
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        </FadeSlideIn>

        {/* Quick Access Feature Cards */}
        <FadeSlideIn delay={140}>
          <View style={styles.sectionHeaderRow}>
            <Text
              style={[
                styles.sectionHeading,
                { fontSize: Typography.sectionTitle * fontScale },
              ]}
            >
              Quick Access
            </Text>
            <TouchableOpacity
              accessible
              accessibilityRole="button"
              accessibilityLabel="Open Profile and Settings"
              onPress={() => navigation.navigate('Settings')}
              style={styles.profileChip}
            >
              <Ionicons name="person-circle" size={18} color={Colors.softRose} />
              <Text style={styles.profileChipText}>Profile & Settings</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.grid}>
            {quickActions.map((item) => (
              <TouchableOpacity
                key={item.title}
                accessible
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${item.subtitle}`}
                accessibilityHint={item.hint}
                activeOpacity={0.85}
                onPress={() => {
                  if (item.route !== 'DetectionResult') {
                    navigation.navigate(item.route);
                  }
                }}
                style={[
                  styles.gridCard,
                  { borderWidth: settings.highContrastBorders ? 1.5 : 1 },
                ]}
              >
                <View style={styles.gridIconBox}>
                  <Ionicons name={item.icon} size={22} color={Colors.softRose} />
                </View>
                <Text
                  style={[
                    styles.gridTitle,
                    { fontSize: Typography.body * fontScale },
                  ]}
                >
                  {item.title}
                </Text>
                <Text style={styles.gridSub}>{item.subtitle}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </FadeSlideIn>

        {/* Recent Activity Section */}
        <FadeSlideIn delay={200}>
          <View style={styles.sectionHeaderRow}>
            <Text
              style={[
                styles.sectionHeading,
                { fontSize: Typography.sectionTitle * fontScale },
              ]}
            >
              Recent Activity
            </Text>
            <TouchableOpacity
              accessible
              accessibilityRole="button"
              accessibilityLabel="View all detection history"
              onPress={() => navigation.navigate('History')}
            >
              <Text style={styles.linkText}>View All</Text>
            </TouchableOpacity>
          </View>

          {recentItems.length === 0 ? (
            <View style={styles.emptyActivityCard}>
              <Ionicons
                name="shield-checkmark-outline"
                size={28}
                color={Colors.softRose}
              />
              <View style={styles.emptyActivityTextWrap}>
                <Text style={styles.emptyActivityTitle}>
                  No recent obstacles logged
                </Text>
                <Text style={styles.emptyActivitySub}>
                  Start AI detection to monitor your path and record hazards.
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.activityList}>
              {recentItems.map((det) => (
                <TouchableOpacity
                  key={det.id}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`${det.objectName.replace(/_/g, ' ')}, ${det.direction}, ${det.warningStatus}`}
                  onPress={() =>
                    navigation.navigate('DetectionResult', { detection: det })
                  }
                  style={styles.activityCard}
                >
                  <View style={styles.activityIcon}>
                    <Ionicons
                      name={
                        det.warningStatus === 'CRITICAL'
                          ? 'alert-circle'
                          : 'warning'
                      }
                      size={20}
                      color={
                        det.warningStatus === 'CRITICAL'
                          ? Colors.softRose
                          : Colors.warningBorder
                      }
                    />
                  </View>
                  <View style={styles.activityBody}>
                    <Text style={styles.activityTitle}>
                      {det.objectName.replace(/_/g, ' ')}
                    </Text>
                    <Text style={styles.activityMeta}>
                      {det.direction} • {Math.round(det.confidence * 100)}% •{' '}
                      {new Date(det.detectedAtIso).toLocaleTimeString()}
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={Colors.textMuted}
                  />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </FadeSlideIn>
      </ScrollView>

      <BottomNavBar activeTab="Home" />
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
  heroCard: {
    borderRadius: TouchTargets.cardRadius,
    borderColor: Colors.roseBurgundy,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  logoCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primaryBurgundy,
    borderWidth: 1.5,
    borderColor: Colors.softRose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTag: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  brandSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(8, 8, 8, 0.65)',
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: TouchTargets.pillRadius,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusPillText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  heroHeading: {
    color: Colors.textPrimary,
    fontWeight: '900',
    letterSpacing: 0.6,
    lineHeight: 40,
  },
  heroLead: {
    color: Colors.textSecondary,
    lineHeight: 23,
    fontWeight: '500',
  },
  previewCard: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderRadius: TouchTargets.cardRadius,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.burgundyTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: TouchTargets.pillRadius,
    borderWidth: 1,
    borderColor: Colors.deepBurgundy,
  },
  previewBadgeText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  engineChip: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  previewFrame: {
    borderRadius: 14,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    padding: Spacing.lg,
    alignItems: 'center',
  },
  reticleBox: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  previewTitle: {
    color: Colors.textPrimary,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 4,
  },
  previewDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  sectionHeading: {
    color: Colors.textPrimary,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  profileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: TouchTargets.pillRadius,
  },
  profileChipText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  linkText: {
    color: Colors.softRose,
    fontSize: 14,
    fontWeight: '700',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  gridCard: {
    width: '48%',
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderRadius: 16,
    padding: Spacing.md,
    minHeight: 114,
    justifyContent: 'space-between',
  },
  gridIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.burgundyTint,
    borderWidth: 1,
    borderColor: Colors.deepBurgundy,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  gridTitle: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  gridSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  emptyActivityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.md,
  },
  emptyActivityTextWrap: {
    flex: 1,
  },
  emptyActivityTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  emptyActivitySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  activityList: {
    gap: Spacing.xs,
  },
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: Spacing.sm,
    minHeight: 62,
  },
  activityIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.burgundyTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityBody: {
    flex: 1,
  },
  activityTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  activityMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
});
