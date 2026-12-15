import React, { useRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppSettings } from '../context/SettingsContext';
import { Colors, Spacing, TouchTargets, Typography } from '../theme/theme';
import { BurgundyGradient } from './BurgundySurface';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'outline';

interface AccessibleButtonProps {
  title: string;
  subtitle?: string;
  iconName?: keyof typeof Ionicons.glyphMap;
  variant?: ButtonVariant;
  onPress: () => void;
  disabled?: boolean;
  accessibilityHint?: string;
  style?: ViewStyle;
  large?: boolean;
}

export const AccessibleButton: React.FC<AccessibleButtonProps> = ({
  title,
  subtitle,
  iconName,
  variant = 'primary',
  onPress,
  disabled = false,
  accessibilityHint,
  style,
  large = false,
}) => {
  const { settings, fontScale } = useAppSettings();
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    if (settings.reducedMotion || disabled) return;
    Animated.spring(scaleAnim, {
      toValue: 0.975,
      useNativeDriver: true,
      speed: 30,
      bounciness: 4,
    }).start();
  };

  const handlePressOut = () => {
    if (settings.reducedMotion) return;
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      speed: 28,
      bounciness: 4,
    }).start();
  };

  const isPrimary = variant === 'primary';
  const backgroundColor =
    variant === 'danger'
      ? Colors.deepBurgundy
      : variant === 'secondary'
        ? Colors.surfaceElevated
        : Colors.surface;

  const borderColor =
    variant === 'danger'
      ? Colors.softRose
      : isPrimary
        ? Colors.softRose
        : settings.highContrastBorders
          ? Colors.roseBurgundy
          : Colors.surfaceBorder;

  const content = (
    <View style={styles.row}>
      {iconName ? (
        <View
          style={[
            styles.iconBadge,
            isPrimary ? styles.iconBadgePrimary : styles.iconBadgeDefault,
          ]}
        >
          <Ionicons
            name={iconName}
            size={22}
            color={Colors.textPrimary}
          />
        </View>
      ) : null}
      <View style={styles.textWrap}>
        <Text
          style={[
            styles.title,
            {
              color: Colors.textPrimary,
              fontSize: Typography.buttonLabel * fontScale,
            },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            style={[
              styles.subtitle,
              {
                color: isPrimary ? '#F3DCE4' : Colors.textSecondary,
                fontSize: Typography.caption * fontScale,
              },
            ]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Ionicons
        name="chevron-forward"
        size={18}
        color={isPrimary ? '#F3DCE4' : Colors.textMuted}
      />
    </View>
  );

  return (
    <Animated.View style={[{ transform: [{ scale: scaleAnim }] }, style]}>
      <TouchableOpacity
        accessible
        accessibilityRole="button"
        accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        activeOpacity={0.88}
        disabled={disabled}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          styles.buttonWrap,
          {
            borderColor,
            borderWidth: settings.highContrastBorders ? 1.5 : 1,
            minHeight: large
              ? TouchTargets.largeButtonHeight
              : TouchTargets.minButtonHeight,
            opacity: disabled ? 0.45 : 1,
          },
          isPrimary && styles.primaryShadow,
        ]}
      >
        {isPrimary ? (
          <BurgundyGradient variant="burgundyToRose" style={styles.innerPad}>
            {content}
          </BurgundyGradient>
        ) : (
          <View style={[styles.innerPad, { backgroundColor }]}>{content}</View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  buttonWrap: {
    borderRadius: TouchTargets.borderRadius,
    overflow: 'hidden',
  },
  primaryShadow: {
    shadowColor: Colors.roseBurgundy,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  innerPad: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    justifyContent: 'center',
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  iconBadgePrimary: {
    backgroundColor: 'rgba(8, 8, 8, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  iconBadgeDefault: {
    backgroundColor: Colors.burgundyTint,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
  },
  textWrap: {
    flex: 1,
    paddingRight: Spacing.xs,
  },
  title: {
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  subtitle: {
    marginTop: 2,
    fontWeight: '500',
  },
});
