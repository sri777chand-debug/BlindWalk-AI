import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RootStackParamList } from '../navigation/types';
import { Colors, Spacing } from '../theme/theme';

export type NavTabKey =
  | 'Home'
  | 'LiveCamera'
  | 'VoiceAssistant'
  | 'AccessibilityMap'
  | 'History'
  | 'Settings';

interface BottomNavBarProps {
  activeTab: NavTabKey;
}

const NAV_ITEMS: Array<{
  route: NavTabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
  a11yLabel: string;
}> = [
  {
    route: 'Home',
    label: 'Home',
    icon: 'home-outline',
    activeIcon: 'home',
    a11yLabel: 'Home Dashboard',
  },
  {
    route: 'LiveCamera',
    label: 'Detect',
    icon: 'scan-outline',
    activeIcon: 'scan',
    a11yLabel: 'AI Object Detection',
  },
  {
    route: 'VoiceAssistant',
    label: 'Voice',
    icon: 'mic-outline',
    activeIcon: 'mic',
    a11yLabel: 'Voice Assistant',
  },
  {
    route: 'AccessibilityMap',
    label: 'Map',
    icon: 'map-outline',
    activeIcon: 'map',
    a11yLabel: 'Smart Map',
  },
  {
    route: 'History',
    label: 'History',
    icon: 'time-outline',
    activeIcon: 'time',
    a11yLabel: 'Detection History',
  },
  {
    route: 'Settings',
    label: 'Profile',
    icon: 'person-outline',
    activeIcon: 'person',
    a11yLabel: 'Profile and Settings',
  },
];

export const BottomNavBar: React.FC<BottomNavBarProps> = ({ activeTab }) => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.bar,
        { paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      {NAV_ITEMS.map((item) => {
        const isActive = activeTab === item.route;
        return (
          <TouchableOpacity
            key={item.route}
            accessible
            accessibilityRole="tab"
            accessibilityLabel={item.a11yLabel}
            accessibilityState={{ selected: isActive }}
            activeOpacity={0.8}
            onPress={() => {
              if (!isActive) {
                navigation.navigate(item.route);
              }
            }}
            style={[styles.tab, isActive && styles.tabActive]}
          >
            {isActive ? <View style={styles.activeIndicator} /> : null}
            <Ionicons
              name={isActive ? item.activeIcon : item.icon}
              size={20}
              color={isActive ? Colors.textPrimary : Colors.textSecondary}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                isActive ? styles.labelActive : styles.labelInactive,
              ]}
            >
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: Colors.backgroundSecondary,
    borderTopWidth: 1,
    borderTopColor: Colors.surfaceBorder,
    paddingTop: 6,
    paddingHorizontal: Spacing.xs,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tab: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 2,
    position: 'relative',
  },
  tabActive: {
    backgroundColor: Colors.burgundyTint,
    borderWidth: 1,
    borderColor: Colors.roseBurgundy,
  },
  activeIndicator: {
    position: 'absolute',
    top: 2,
    width: 22,
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.softRose,
  },
  label: {
    fontSize: 11,
    marginTop: 2,
    letterSpacing: 0.2,
  },
  labelActive: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  labelInactive: {
    color: Colors.textSecondary,
    fontWeight: '600',
  },
});
