import React, { useCallback, useMemo, useState } from 'react';
import {
  Linking,
  ScrollView,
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
import { AccessibleButton } from '../components/AccessibleButton';
import { BottomNavBar } from '../components/BottomNavBar';
import { BurgundyGradient, FadeSlideIn } from '../components/BurgundySurface';
import {
  getBackendBaseUrl,
  setBackendBaseUrl,
} from '../config/apiConfig';
import { useAppSettings } from '../context/SettingsContext';
import { RootStackParamList } from '../navigation/types';
import {
  BackendHazardRecord,
  GpsCoordinates,
  fetchAllBackendHazards,
  fetchNearbyHazards,
} from '../services/backendApiService';
import { getCurrentGpsCoordinates } from '../services/locationService';
import { loadDetectionHistory } from '../services/storageService';
import { Colors, Spacing, TouchTargets, Typography } from '../theme/theme';
import { HazardDetection, HazardDirection } from '../types/detection';

type Props = NativeStackScreenProps<RootStackParamList, 'AccessibilityMap'>;

const RADIUS_OPTIONS = [250, 500, 1000, 2500] as const;

export const AccessibilityMapScreen: React.FC<Props> = ({ navigation }) => {
  const { fontScale } = useAppSettings();
  const [history, setHistory] = useState<HazardDetection[]>([]);
  const [backendUrl, setBackendUrl] = useState('');
  const [radiusMeters, setRadiusMeters] = useState<number>(500);
  const [searchQuery, setSearchQuery] = useState('');
  const [gpsCoords, setGpsCoords] = useState<GpsCoordinates | null>(null);
  const [backendHazards, setBackendHazards] = useState<BackendHazardRecord[]>([]);
  const [backendStatus, setBackendStatus] = useState(
    'Tap "Find Nearby Hazards" to query SQLite hazards using GPS.'
  );

  useFocusEffect(
    useCallback(() => {
      loadDetectionHistory().then(setHistory);
      getBackendBaseUrl().then(setBackendUrl);
    }, [])
  );

  const countByDirection = (dir: HazardDirection) =>
    history.filter((item) => item.direction === dir).length;

  const filteredHazards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return backendHazards;
    return backendHazards.filter(
      (h) =>
        h.hazard_type.toLowerCase().includes(q) ||
        (h.description ?? '').toLowerCase().includes(q)
    );
  }, [backendHazards, searchQuery]);

  const handleSyncNearby = async () => {
    try {
      const normalized = await setBackendBaseUrl(backendUrl);
      setBackendUrl(normalized);
      setBackendStatus('Reading device GPS coordinates...');

      const gpsResult = await getCurrentGpsCoordinates(true);
      if (gpsResult.coords) {
        setGpsCoords(gpsResult.coords);
        setBackendStatus(
          `Querying hazards within ${radiusMeters}m of ${gpsResult.coords.latitude.toFixed(
            4
          )}, ${gpsResult.coords.longitude.toFixed(4)}...`
        );
        const nearby = await fetchNearbyHazards(gpsResult.coords, radiusMeters);
        setBackendHazards(nearby);
        setBackendStatus(
          `Found ${nearby.length} nearby hazard(s) within ${radiusMeters} m.`
        );
      } else {
        setGpsCoords(null);
        setBackendStatus(
          `${gpsResult.errorMessage ?? 'GPS unavailable'}. Loading all backend hazards...`
        );
        const allItems = await fetchAllBackendHazards();
        setBackendHazards(allItems);
        setBackendStatus(
          `GPS unavailable; loaded ${allItems.length} active hazard(s) from backend.`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      setBackendStatus(`Backend unreachable (${msg}). Showing local summary.`);
    }
  };

  const handleOpenWebMap = async () => {
    const normalized = await setBackendBaseUrl(backendUrl);
    Linking.openURL(`${normalized}/map`).catch(() => undefined);
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <FadeSlideIn delay={0}>
          <BurgundyGradient variant="blackToDeep" style={styles.heroInfoCard}>
            <View style={styles.headerRow}>
              <View style={styles.mapIconBox}>
                <Ionicons name="map" size={26} color={Colors.textPrimary} />
              </View>
              <View style={styles.headerTextWrap}>
                <Text
                  style={[
                    styles.title,
                    { fontSize: Typography.sectionTitle * fontScale },
                  ]}
                >
                  Smart Accessibility Map
                </Text>
                <Text style={styles.subtitle}>
                  GPS-filtered hazards & OpenStreetMap integration
                </Text>
              </View>
            </View>

            {gpsCoords ? (
              <View style={styles.gpsBadge}>
                <Ionicons name="location" size={16} color={Colors.safeBorder} />
                <Text style={styles.gpsLabel}>
                  GPS: {gpsCoords.latitude.toFixed(5)},{' '}
                  {gpsCoords.longitude.toFixed(5)}
                </Text>
              </View>
            ) : null}
          </BurgundyGradient>
        </FadeSlideIn>

        {/* Directional Sector Cards */}
        <FadeSlideIn delay={60}>
          <View style={styles.sectorRow}>
            {(['LEFT', 'CENTRE', 'RIGHT'] as HazardDirection[]).map((dir) => (
              <View key={dir} style={styles.sectorCard}>
                <Text style={styles.sectorTitle}>{dir}</Text>
                <Text style={styles.sectorCount}>{countByDirection(dir)}</Text>
                <Text style={styles.sectorSub}>local hazards</Text>
              </View>
            ))}
          </View>
        </FadeSlideIn>

        {/* Configurable Flask Backend Connection + Search & Nearby Filter */}
        <FadeSlideIn delay={120}>
          <View style={styles.infoCard}>
            <Text style={styles.fieldLabel}>Backend Server URL (PC LAN IP)</Text>
            <TextInput
              accessibilityLabel="Backend server URL"
              value={backendUrl}
              onChangeText={setBackendUrl}
              placeholder="http://192.168.1.7:5000"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.urlInput}
            />

            <Text style={styles.fieldLabel}>Search Radius</Text>
            <View style={styles.radiusRow}>
              {RADIUS_OPTIONS.map((r) => {
                const selected = radiusMeters === r;
                return (
                  <TouchableOpacity
                    key={r}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setRadiusMeters(r)}
                    style={[styles.radiusChip, selected && styles.radiusChipSelected]}
                  >
                    <Text
                      style={[
                        styles.radiusChipText,
                        selected && styles.radiusChipTextSelected,
                      ]}
                    >
                      {r >= 1000 ? `${r / 1000}km` : `${r}m`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.statusText}>{backendStatus}</Text>

            <AccessibleButton
              title="Find Nearby Hazards (GPS)"
              iconName="navigate"
              variant="primary"
              onPress={handleSyncNearby}
            />
            <AccessibleButton
              title="Open Interactive Leaflet Map"
              iconName="globe"
              variant="outline"
              onPress={handleOpenWebMap}
            />

            {backendHazards.length > 0 ? (
              <TextInput
                accessibilityLabel="Filter nearby hazards"
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Filter hazards by type or description..."
                placeholderTextColor={Colors.textMuted}
                style={styles.urlInput}
              />
            ) : null}

            {filteredHazards.slice(0, 8).map((item) => {
              const isHigh = item.confidence >= 0.75;
              return (
                <View key={item.id} style={styles.backendItem}>
                  <View style={styles.hazardMarkerRow}>
                    <View style={styles.hazardMarkerDot} />
                    <Text style={styles.backendItemTitle}>
                      {item.hazard_type.replace(/_/g, ' ')} (
                      {Math.round(item.confidence * 100)}%)
                      {typeof item.distance_meters === 'number'
                        ? ` • ${Math.round(item.distance_meters)} m`
                        : ''}
                    </Text>
                    <View
                      style={[
                        styles.severityPill,
                        isHigh ? styles.severityHigh : styles.severityMed,
                      ]}
                    >
                      <Text style={styles.severityText}>
                        {isHigh ? 'HIGH' : 'MOD'}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.backendItemMeta}>
                    GPS: {item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}
                  </Text>
                  {item.description ? (
                    <Text style={styles.backendItemDesc}>{item.description}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        </FadeSlideIn>

        <AccessibleButton
          large
          title="Scan Current Path"
          iconName="camera"
          variant="secondary"
          onPress={() => navigation.navigate('LiveCamera')}
        />
      </ScrollView>

      <BottomNavBar activeTab="AccessibilityMap" />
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
  heroInfoCard: {
    borderColor: Colors.roseBurgundy,
    borderWidth: 1.5,
    borderRadius: TouchTargets.cardRadius,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  mapIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.primaryBurgundy,
    borderWidth: 1,
    borderColor: Colors.softRose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  gpsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(8, 8, 8, 0.55)',
    borderRadius: TouchTargets.pillRadius,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  gpsLabel: {
    color: Colors.safeBorder,
    fontSize: 13,
    fontWeight: '700',
  },
  sectorRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  sectorCard: {
    flex: 1,
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.roseBurgundy,
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.md,
    alignItems: 'center',
  },
  sectorTitle: {
    color: Colors.softRose,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  sectorCount: {
    color: Colors.textPrimary,
    fontSize: 28,
    fontWeight: '900',
    marginVertical: 4,
  },
  sectorSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  infoCard: {
    backgroundColor: Colors.surfaceElevated,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: TouchTargets.cardRadius,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  fieldLabel: {
    color: Colors.softRose,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  urlInput: {
    backgroundColor: Colors.background,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 12,
    color: Colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
  },
  radiusRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  radiusChip: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radiusChipSelected: {
    backgroundColor: Colors.primaryBurgundy,
    borderColor: Colors.softRose,
    borderWidth: 1.5,
  },
  radiusChipText: {
    color: Colors.textSecondary,
    fontWeight: '700',
  },
  radiusChipTextSelected: {
    color: Colors.textPrimary,
    fontWeight: '800',
  },
  statusText: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  backendItem: {
    backgroundColor: Colors.surface,
    borderColor: Colors.surfaceBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  hazardMarkerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hazardMarkerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.softRose,
  },
  backendItemTitle: {
    flex: 1,
    color: Colors.textPrimary,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  severityPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  severityHigh: {
    backgroundColor: Colors.deepBurgundy,
    borderColor: Colors.softRose,
  },
  severityMed: {
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
  },
  severityText: {
    color: Colors.textPrimary,
    fontSize: 10,
    fontWeight: '800',
  },
  backendItemMeta: {
    color: Colors.softRose,
    fontSize: 12,
    fontWeight: '600',
  },
  backendItemDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
});
