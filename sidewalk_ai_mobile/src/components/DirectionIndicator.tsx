import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing, Typography } from '../theme/theme';
import { HazardDirection } from '../types/detection';
import { useAppSettings } from '../context/SettingsContext';
import type { ZoneAssessment } from '../ai/directionalDecisionEngine';

interface DirectionIndicatorProps {
  activeDirection: HazardDirection | null;
  zones?: Record<HazardDirection, ZoneAssessment>;
}

const REGIONS: HazardDirection[] = ['LEFT', 'CENTRE', 'RIGHT'];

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
          ? `Camera zones: ${REGIONS.map((dir) => `${dir} ${zones[dir].status.replace(/_/g, ' ')}`).join(', ')}. A clear camera zone does not guarantee a clear walking path.`
          : activeDirection
          ? `Obstacle direction: ${activeDirection}`
          : 'No active obstacle direction'
      }
      style={styles.container}
    >
      {REGIONS.map((dir) => {
        const zone = zones?.[dir];
        const isActive = zone ? zone.status === 'OBSTACLE_DETECTED' || zone.status === 'BLOCKED' : activeDirection === dir;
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
            key={dir}
            style={[
              styles.cell,
              isActive ? styles.cellActive : styles.cellInactive,
              zoneStyle,
            ]}
          >
            <Text
              style={[
                styles.label,
                {
                  color: isActive ? Colors.whiteButtonText : Colors.textMuted,
                  fontSize: Typography.body * fontScale,
                },
              ]}
            >
              {dir}
            </Text>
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
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  cellActive: {
    backgroundColor: Colors.whiteButtonBg,
    borderColor: Colors.accentCyan,
  },
  cellInactive: {
    backgroundColor: Colors.surface,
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

