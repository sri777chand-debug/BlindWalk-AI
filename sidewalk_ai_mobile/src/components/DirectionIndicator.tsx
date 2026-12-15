import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppSettings } from '../context/SettingsContext';
import { Colors, Spacing, Typography } from '../theme/theme';
import { HazardDirection } from '../types/detection';
import type { ZoneAssessment } from '../ai/directionalDecisionEngine';

interface DirectionIndicatorProps {
  activeDirection: HazardDirection | null;
  zones?: Record<HazardDirection, ZoneAssessment>;
}

const REGIONS: {
  key: HazardDirection;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'LEFT', icon: 'arrow-back' },
  { key: 'CENTRE', icon: 'arrow-up' },
  { key: 'RIGHT', icon: 'arrow-forward' },
];

export const DirectionIndicator: React.FC<DirectionIndicatorProps> = ({
  activeDirection,
  zones,
}) => {
  const { fontScale } = useAppSettings();

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={
        zones
          ? `Camera zones: ${REGIONS.map(({ key }) => `${key} ${zones[key].status.replace(/_/g, ' ')}`).join(', ')}. A clear camera zone does not guarantee a clear walking path.`
          : activeDirection
          ? `Obstacle direction: ${activeDirection}`
          : 'No active obstacle direction'
      }
      style={styles.container}
    >
      {REGIONS.map(({ key, icon }) => {
        const zone = zones?.[key];
        const isActive = zone
          ? zone.status === 'OBSTACLE_DETECTED' || zone.status === 'BLOCKED'
          : activeDirection === key;
        const zoneStyle = zone?.status === 'BLOCKED'
          ? styles.cellBlocked
          : zone?.status === 'OBSTACLE_DETECTED'
            ? styles.cellObstacle
            : zone?.status === 'CLEAR_IN_VIEW'
              ? styles.cellClear
              : zone?.status === 'UNCERTAIN'
                ? styles.cellUncertain
                : null;
        return (
          <View
            key={key}
            style={[
              styles.cell,
              isActive ? styles.cellActive : styles.cellInactive,
              zoneStyle,
            ]}
          >
            <View style={styles.labelRow}>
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
            {zone ? (
              <Text style={styles.zoneStatus}>
                {zone.status.replace(/_/g, ' ')}
              </Text>
            ) : null}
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
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  labelRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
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
  cellClear: {
    backgroundColor: Colors.safeBg,
    borderColor: Colors.safeBorder,
  },
  cellObstacle: {
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
  },
  cellBlocked: {
    backgroundColor: Colors.criticalBg,
    borderColor: Colors.criticalBorder,
  },
  cellUncertain: {
    borderColor: Colors.warningBorder,
  },
  label: {
    fontWeight: '800',
    letterSpacing: 1,
  },
  zoneStatus: {
    color: Colors.textPrimary,
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 4,
  },
});
