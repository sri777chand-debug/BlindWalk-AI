import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppSettings } from '../context/SettingsContext';
import { Colors, Spacing, Typography } from '../theme/theme';
import { HazardDirection } from '../types/detection';

interface DirectionIndicatorProps {
  activeDirection: HazardDirection | null;
}

const REGIONS: Array<{
  key: HazardDirection;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'LEFT', icon: 'arrow-back' },
  { key: 'CENTRE', icon: 'arrow-up' },
  { key: 'RIGHT', icon: 'arrow-forward' },
];

export const DirectionIndicator: React.FC<DirectionIndicatorProps> = ({
  activeDirection,
}) => {
  const { fontScale } = useAppSettings();

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={
        activeDirection
          ? `Obstacle direction: ${activeDirection}`
          : 'No active obstacle direction'
      }
      style={styles.container}
    >
      {REGIONS.map(({ key, icon }) => {
        const isActive = activeDirection === key;
        return (
          <View
            key={key}
            style={[
              styles.cell,
              isActive ? styles.cellActive : styles.cellInactive,
            ]}
          >
            <Ionicons
              name={icon}
              size={16}
              color={isActive ? Colors.textPrimary : Colors.textMuted}
            />
            <Text
              style={[
                styles.label,
                {
                  color: isActive ? Colors.textPrimary : Colors.textMuted,
                  fontSize: Typography.caption * fontScale,
                },
              ]}
            >
              {key}
            </Text>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  cell: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  cellActive: {
    backgroundColor: Colors.primaryBurgundy,
    borderColor: Colors.softRose,
    shadowColor: Colors.roseBurgundy,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 4,
  },
  cellInactive: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
  },
  label: {
    fontWeight: '800',
    letterSpacing: 1,
  },
});
