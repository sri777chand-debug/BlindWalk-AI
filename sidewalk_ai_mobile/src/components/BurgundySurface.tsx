import React, { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { useAppSettings } from '../context/SettingsContext';
import { Colors } from '../theme/theme';

export type BurgundyGradientVariant =
  | 'deepToRich'
  | 'burgundyToRose'
  | 'blackToDeep';

interface BurgundyGradientProps {
  variant?: BurgundyGradientVariant;
  style?: ViewStyle | ViewStyle[];
  children?: React.ReactNode;
}

/**
 * Pure React Native layered gradient surface in the Black + Burgundy spectrum
 * (avoids extra native dependencies while delivering rich depth).
 */
export const BurgundyGradient: React.FC<BurgundyGradientProps> = ({
  variant = 'deepToRich',
  style,
  children,
}) => {
  const baseColor =
    variant === 'blackToDeep'
      ? Colors.background
      : variant === 'burgundyToRose'
        ? Colors.primaryBurgundy
        : Colors.deepBurgundy;

  const overlayColor =
    variant === 'blackToDeep'
      ? Colors.deepBurgundy
      : variant === 'burgundyToRose'
        ? Colors.roseBurgundy
        : Colors.richBurgundy;

  return (
    <View style={[styles.gradientRoot, { backgroundColor: baseColor }, style]}>
      <View
        pointerEvents="none"
        style={[styles.gradientLayerTop, { backgroundColor: overlayColor }]}
      />
      <View pointerEvents="none" style={styles.gradientSheen} />
      {children}
    </View>
  );
};

interface FadeSlideInProps {
  delay?: number;
  offsetY?: number;
  style?: ViewStyle | ViewStyle[];
  children: React.ReactNode;
}

/**
 * Subtle entrance animation that respects both app reducedMotion setting
 * and OS-level AccessibilityInfo reduce-motion preferences.
 */
export const FadeSlideIn: React.FC<FadeSlideInProps> = ({
  delay = 0,
  offsetY = 14,
  style,
  children,
}) => {
  const { settings } = useAppSettings();
  const opacity = useRef(new Animated.Value(settings.reducedMotion ? 1 : 0)).current;
  const translateY = useRef(
    new Animated.Value(settings.reducedMotion ? 0 : offsetY)
  ).current;

  useEffect(() => {
    let cancelled = false;

    const runAnimation = async () => {
      let osReduce = false;
      try {
        osReduce = await AccessibilityInfo.isReduceMotionEnabled();
      } catch {
        osReduce = false;
      }
      if (cancelled) return;

      if (settings.reducedMotion || osReduce) {
        opacity.setValue(1);
        translateY.setValue(0);
        return;
      }

      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 320,
          delay,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 340,
          delay,
          useNativeDriver: true,
        }),
      ]).start();
    };

    runAnimation();
    return () => {
      cancelled = true;
    };
  }, [delay, opacity, settings.reducedMotion, translateY]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

interface SkeletonBlockProps {
  height?: number;
  width?: number | `${number}%`;
  borderRadius?: number;
  style?: ViewStyle;
}

/**
 * Burgundy-tinted skeleton placeholder for loading states.
 */
export const SkeletonBlock: React.FC<SkeletonBlockProps> = ({
  height = 18,
  width = '100%',
  borderRadius = 10,
  style,
}) => {
  const { settings } = useAppSettings();
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (settings.reducedMotion) {
      pulse.setValue(0.65);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, settings.reducedMotion]);

  return (
    <Animated.View
      style={[
        {
          height,
          width,
          borderRadius,
          backgroundColor: Colors.surfaceElevated,
          borderWidth: 1,
          borderColor: Colors.surfaceBorder,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  gradientRoot: {
    overflow: 'hidden',
    position: 'relative',
  },
  gradientLayerTop: {
    position: 'absolute',
    top: '-30%',
    right: '-20%',
    width: '95%',
    height: '145%',
    borderRadius: 999,
    opacity: 0.55,
  },
  gradientSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
});
