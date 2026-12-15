/**
 * Reserved AI Detection Bounding-Box Overlay Component.
 *
 * Renders:
 *  - Subtle LEFT | CENTRE | RIGHT region guide lines
 *  - Scaled bounding boxes [x1, y1, x2, y2] from IAIDetectionEngine
 *  - Object name, confidence percentage, direction, and [MOCK] badge if applicable
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors } from '../theme/theme';
import { HazardDetection } from '../types/detection';

interface DetectionOverlayProps {
  detections: HazardDetection[];
  containerWidth: number;
  containerHeight: number;
  showRegionGuides?: boolean;
}

function getBoxBorderColor(status: HazardDetection['warningStatus']): string {
  switch (status) {
    case 'CRITICAL':
      return Colors.softRose;
    case 'WARNING':
      return Colors.warningBorder;
    default:
      return Colors.roseBurgundy;
  }
}

export const DetectionOverlay: React.FC<DetectionOverlayProps> = ({
  detections,
  containerWidth,
  containerHeight,
  showRegionGuides = true,
}) => {
  if (containerWidth <= 0 || containerHeight <= 0) {
    return null;
  }

  return (
    <View
      pointerEvents="none"
      style={[
        styles.overlay,
        { width: containerWidth, height: containerHeight },
      ]}
    >
      {showRegionGuides ? (
        <>
          <View style={[styles.guideLine, { left: containerWidth / 3 }]} />
          <View style={[styles.guideLine, { left: (2 * containerWidth) / 3 }]} />
          <View style={styles.guideLabelsRow}>
            <Text style={styles.guideLabel}>LEFT</Text>
            <Text style={styles.guideLabel}>CENTRE</Text>
            <Text style={styles.guideLabel}>RIGHT</Text>
          </View>
        </>
      ) : null}

      {detections.map((det) => {
        const scaleX = det.frameWidth > 0 ? containerWidth / det.frameWidth : 1;
        const scaleY = det.frameHeight > 0 ? containerHeight / det.frameHeight : 1;

        const left = Math.max(0, det.bbox[0] * scaleX);
        const top = Math.max(0, det.bbox[1] * scaleY);
        const width = Math.max(24, (det.bbox[2] - det.bbox[0]) * scaleX);
        const height = Math.max(24, (det.bbox[3] - det.bbox[1]) * scaleY);
        const borderColor = getBoxBorderColor(det.warningStatus);
        const confPct = Math.round(det.confidence * 100);

        return (
          <View
            key={det.id}
            style={[
              styles.bbox,
              {
                left,
                top,
                width: Math.min(width, containerWidth - left),
                height: Math.min(height, containerHeight - top),
                borderColor,
              },
            ]}
          >
            <View style={[styles.labelPill, { backgroundColor: borderColor }]}>
              <Text style={styles.labelText} numberOfLines={1}>
                {det.isMockData ? '[MOCK] ' : ''}
                {det.objectName.replace(/_/g, ' ')} {confPct}% • {det.direction}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
  },
  guideLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(192, 74, 112, 0.35)',
  },
  guideLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 10,
  },
  guideLabel: {
    color: Colors.textPrimary,
    backgroundColor: 'rgba(8, 8, 8, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(192, 74, 112, 0.45)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    overflow: 'hidden',
  },
  bbox: {
    position: 'absolute',
    borderWidth: 2.5,
    borderRadius: 10,
    backgroundColor: 'rgba(158, 35, 75, 0.14)',
  },
  labelPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderBottomRightRadius: 8,
  },
  labelText: {
    color: '#080808',
    fontSize: 12,
    fontWeight: '800',
  },
});
