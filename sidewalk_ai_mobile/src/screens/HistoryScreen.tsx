import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { normalizeHazardCategory } from '../ai/aiIntegration';
import { AccessibleButton } from '../components/AccessibleButton';
import { BottomNavBar } from '../components/BottomNavBar';
import {
  BurgundyGradient,
  FadeSlideIn,
  SkeletonBlock,
} from '../components/BurgundySurface';
import { useAppSettings } from '../context/SettingsContext';
import { RootStackParamList } from '../navigation/types';
import {
  BackendHazardRecord,
  fetchAllBackendHazards,
} from '../services/backendApiService';
import {
  clearDetectionHistory,
  loadDetectionHistory,
} from '../services/storageService';
import { Colors, Spacing, TouchTargets, Typography } from '../theme/theme';
import { HazardDetection } from '../types/detection';

type Props = NativeStackScreenProps<RootStackParamList, 'History'>;

interface UnifiedHistoryItem {
  key: string;
  source: 'local' | 'backend';
  detection: HazardDetection;
}

type HistoryFilter = 'ALL' | 'CRITICAL' | 'WARNING' | 'LOCAL' | 'BACKEND';

function backendRecordToDetection(record: BackendHazardRecord): HazardDetection {
  return {
    id: `backend_${record.id}`,
    objectName: record.hazard_type,
    hazardCategory: normalizeHazardCategory(record.hazard_type),
    confidence: record.confidence,
    bbox: [0, 0, 0, 0],
    direction: 'CENTRE',
    proximity: 'UNKNOWN',
    warningStatus:
      record.hazard_type === 'open_manhole' ||
      record.hazard_type === 'broken_sidewalk' ||
      record.hazard_type === 'construction_barrier'
        ? 'CRITICAL'
        : 'WARNING',
    warningMessage:
      record.description ||
      `Reported ${record.hazard_type.replace(/_/g, ' ')}`,
    frameWidth: 640,
    frameHeight: 480,
    latitude: record.latitude,
    longitude: record.longitude,
    backendSyncStatus: 'synced',
    detectedAtIso: record.reported_at ?? new Date().toISOString(),
    isMockData: false,
  };
}

export const HistoryScreen: React.FC<Props> = ({ navigation }) => {
  const { fontScale } = useAppSettings();
  const [items, setItems] = useState<UnifiedHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<HistoryFilter>('ALL');
  const [syncMessage, setSyncMessage] = useState<string>(
    'Showing local history. Tap Sync to include SQLite backend reports.'
  );

  const refreshHistory = useCallback(async () => {
    setIsLoading(true);
    const localList = await loadDetectionHistory();
    const localItems: UnifiedHistoryItem[] = localList.map((det) => ({
      key: `local_${det.id}`,
      source: 'local',
      detection: det,
    }));
    setItems(localItems);

    try {
      const backendList = await fetchAllBackendHazards();
      const backendItems: UnifiedHistoryItem[] = backendList.map((rec) => ({
        key: `backend_${rec.id}`,
        source: 'backend',
        detection: backendRecordToDetection(rec),
      }));
      const combined = [...localItems, ...backendItems].sort(
        (a, b) =>
          new Date(b.detection.detectedAtIso).getTime() -
          new Date(a.detection.detectedAtIso).getTime()
      );
      setItems(combined);
      setSyncMessage(
        `Synced ${localItems.length} local + ${backendItems.length} backend hazard(s).`
      );
    } catch {
      setSyncMessage(
        `Offline mode: showing ${localItems.length} local detection(s).`
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refreshHistory();
    }, [refreshHistory])
  );

  const handleClearLocal = () => {
    Alert.alert(
      'Clear Local History',
      'Remove all locally saved detection records from this device? Backend SQLite records will remain intact.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear History',
          style: 'destructive',
          onPress: async () => {
            await clearDetectionHistory();
            await refreshHistory();
          },
        },
      ]
    );
  };

  const criticalCount = useMemo(
    () => items.filter((i) => i.detection.warningStatus === 'CRITICAL').length,
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeFilter === 'CRITICAL' && item.detection.warningStatus !== 'CRITICAL') {
        return false;
      }
      if (activeFilter === 'WARNING' && item.detection.warningStatus !== 'WARNING') {
        return false;
      }
      if (activeFilter === 'LOCAL' && item.source !== 'local') {
        return false;
      }
      if (activeFilter === 'BACKEND' && item.source !== 'backend') {
        return false;
      }
      if (!q) return true;
      return (
        item.detection.objectName.toLowerCase().includes(q) ||
        item.detection.hazardCategory.toLowerCase().includes(q) ||
        item.detection.direction.toLowerCase().includes(q)
      );
    });
  }, [activeFilter, items, searchQuery]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <View style={styles.container}>
        {/* Summary Header */}
        <FadeSlideIn delay={0}>
          <BurgundyGradient variant="blackToDeep" style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryStat}>
                <Text style={styles.summaryValue}>{items.length}</Text>
                <Text style={styles.summaryLabel}>Total Logs</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryStat}>
                <Text style={[styles.summaryValue, { color: Colors.softRose }]}>
                  {criticalCount}
                </Text>
                <Text style={styles.summaryLabel}>Critical</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryStat}>
                <Text style={styles.summaryValue}>
                  {items.length - criticalCount}
                </Text>
                <Text style={styles.summaryLabel}>Warnings</Text>
              </View>
            </View>
            <Text style={styles.syncText}>{syncMessage}</Text>
          </BurgundyGradient>
        </FadeSlideIn>

        {/* Search & Filter Controls */}
        <TextInput
          accessibilityLabel="Search detection history"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search object, category, or direction..."
          placeholderTextColor={Colors.textMuted}
          style={styles.searchInput}
        />

        <View style={styles.filterRow}>
          {(['ALL', 'CRITICAL', 'WARNING', 'LOCAL', 'BACKEND'] as HistoryFilter[]).map(
            (filterKey) => {
              const selected = activeFilter === filterKey;
              return (
                <TouchableOpacity
                  key={filterKey}
                  accessible
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setActiveFilter(filterKey)}
                  style={[styles.filterChip, selected && styles.filterChipActive]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      selected && styles.filterChipTextActive,
                    ]}
                  >
                    {filterKey}
                  </Text>
                </TouchableOpacity>
              );
            }
          )}
        </View>

        {/* Skeleton Loading / Empty / List */}
        {isLoading && items.length === 0 ? (
          <View style={styles.skeletonList}>
            <SkeletonBlock height={88} borderRadius={16} />
            <SkeletonBlock height={88} borderRadius={16} />
            <SkeletonBlock height={88} borderRadius={16} />
          </View>
        ) : filteredItems.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="time-outline" size={38} color={Colors.softRose} />
            </View>
            <Text
              style={[
                styles.emptyTitle,
                { fontSize: Typography.sectionTitle * fontScale },
              ]}
            >
              {items.length === 0
                ? 'No Detection History Yet'
                : 'No Matching Detections'}
            </Text>
            <Text style={styles.emptyBody}>
              {items.length === 0
                ? 'Obstacles detected on your camera or stored in the Flask SQLite database will appear here with timestamps.'
                : 'Try clearing your search or selecting ALL to see every logged obstacle.'}
            </Text>
          </View>
        ) : (
          <FlatList
            data={filteredItems}
            keyExtractor={(item) => item.key}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => {
              const det = item.detection;
              const dt = new Date(det.detectedAtIso);
              const dateLabel = dt.toLocaleDateString();
              const timeLabel = dt.toLocaleTimeString();
              const confPct = Math.round(det.confidence * 100);
              const isCritical = det.warningStatus === 'CRITICAL';

              return (
                <TouchableOpacity
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`${det.objectName.replace(/_/g, ' ')}, ${det.direction}, ${det.warningStatus}, detected on ${dateLabel} at ${timeLabel}`}
                  onPress={() =>
                    navigation.navigate('DetectionResult', { detection: det })
                  }
                  style={styles.historyCard}
                >
                  <View style={styles.cardHeader}>
                    <Text
                      style={[
                        styles.hazardName,
                        { fontSize: Typography.bodyLarge * fontScale },
                      ]}
                    >
                      {det.objectName.replace(/_/g, ' ')}
                    </Text>
                    <View
                      style={[
                        styles.statusBadge,
                        isCritical ? styles.badgeCritical : styles.badgeWarning,
                      ]}
                    >
                      <Ionicons
                        name={isCritical ? 'alert-circle' : 'warning'}
                        size={12}
                        color={Colors.textPrimary}
                      />
                      <Text style={styles.badgeText}>{det.warningStatus}</Text>
                    </View>
                  </View>

                  <Text style={styles.metaRow}>
                    {item.source === 'backend' ? 'SQLite Backend' : 'Local Device'}{' '}
                    • {det.direction} • {confPct}%
                    {det.isMockData ? ' • [MOCK]' : ''}
                  </Text>
                  {det.latitude !== undefined && det.longitude !== undefined ? (
                    <Text style={styles.timestamp}>
                      GPS: {det.latitude.toFixed(5)}, {det.longitude.toFixed(5)}
                    </Text>
                  ) : null}
                  <Text style={styles.timestamp}>
                    {dateLabel} at {timeLabel}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        )}

        <View style={styles.footer}>
          <AccessibleButton
            title="Sync with Backend"
            iconName="refresh"
            variant="secondary"
            onPress={refreshHistory}
          />
          {items.some((i) => i.source === 'local') ? (
            <AccessibleButton
              title="Clear Local History"
              iconName="trash"
              variant="danger"
              onPress={handleClearLocal}
            />
          ) : null}
        </View>
      </View>

      <BottomNavBar activeTab="History" />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    flex: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  summaryCard: {
    borderRadius: TouchTargets.cardRadius,
    borderWidth: 1.5,
    borderColor: Colors.roseBurgundy,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  summaryStat: {
    alignItems: 'center',
    flex: 1,
  },
  summaryValue: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '900',
  },
  summaryLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  summaryDivider: {
    width: 1,
    height: 30,
    backgroundColor: Colors.surfaceBorder,
  },
  syncText: {
    color: Colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
  searchInput: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 12,
    color: Colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: {
    backgroundColor: Colors.primaryBurgundy,
    borderColor: Colors.softRose,
  },
  filterChipText: {
    color: Colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  skeletonList: {
    flex: 1,
    gap: Spacing.sm,
    paddingTop: Spacing.xs,
  },
  listContent: {
    gap: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  historyCard: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.md,
    gap: 5,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  hazardName: {
    color: Colors.textPrimary,
    fontWeight: '800',
    textTransform: 'capitalize',
    flex: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeCritical: {
    backgroundColor: Colors.criticalBg,
    borderColor: Colors.softRose,
  },
  badgeWarning: {
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
  },
  badgeText: {
    color: Colors.textPrimary,
    fontSize: 11,
    fontWeight: '800',
  },
  metaRow: {
    color: Colors.softRose,
    fontSize: 13,
    fontWeight: '700',
  },
  timestamp: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  emptyCard: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.burgundyTint,
    borderWidth: 1,
    borderColor: Colors.roseBurgundy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptyBody: {
    color: Colors.textSecondary,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  footer: {
    gap: Spacing.xs,
  },
});
