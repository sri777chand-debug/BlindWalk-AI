import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import WebView, { WebViewMessageEvent } from 'react-native-webview';
import { AccessibleButton } from '../components/AccessibleButton';
import { BottomNavBar } from '../components/BottomNavBar';
import { getBackendBaseUrl, setBackendBaseUrl } from '../config/apiConfig';
import { useAppSettings } from '../context/SettingsContext';
import { RootStackParamList } from '../navigation/types';
import {
  BackendHazardCategory,
  BackendHazardRecord,
  GpsCoordinates,
  WalkingRouteResult,
  fetchHazardCategories,
  fetchNearbyHazards,
  fetchWalkingRoute,
  submitCommunityHazardReport,
  testBackendConnection,
} from '../services/backendApiService';
import { getCurrentGpsCoordinates } from '../services/locationService';
import { loadDetectionHistory } from '../services/storageService';
import { Colors, Spacing, Typography } from '../theme/theme';
import { HazardDetection, HazardDirection } from '../types/detection';

type Props = NativeStackScreenProps<RootStackParamList, 'AccessibilityMap'>;
const TypedWebView = WebView as unknown as React.ComponentType<any>;

const RADIUS_OPTIONS = [250, 500, 1000, 2500] as const;
const SEVERITY_OPTIONS = ['LOW', 'MEDIUM', 'HIGH'] as const;
const CATEGORY_COLORS: Record<string, string> = {
  open_manhole: '#ef4444',
  broken_sidewalk: '#f97316',
  construction_barrier: '#f59e0b',
  parked_two_wheeler: '#a855f7',
  parked_motorcycle_scooter: '#a855f7',
  roadside_obstacle: '#0ea5e9',
  pedestrian_path_obstacle: '#22d3ee',
  other_obstacle: '#94a3b8',
};

function coordinateText(coords: GpsCoordinates): string {
  return `${coords.latitude.toFixed(6)}, ${coords.longitude.toFixed(6)}`;
}

function parseCoordinates(value: string): GpsCoordinates | null {
  const match = value.trim().match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function haversineMeters(a: GpsCoordinates, b: GpsCoordinates): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const lat1 = rad(a.latitude);
  const lat2 = rad(b.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function severityColor(value?: string | null): string {
  switch (value?.toUpperCase()) {
    case 'HIGH': return Colors.criticalBorder;
    case 'MEDIUM': return Colors.warningBorder;
    case 'LOW': return Colors.safeBorder;
    default: return Colors.textMuted;
  }
}

export const AccessibilityMapScreen: React.FC<Props> = ({ navigation }) => {
  const { fontScale } = useAppSettings();
  const webViewRef = useRef<WebView>(null);
  const gpsSubscription = useRef<Location.LocationSubscription | null>(null);
  const gpsWatchRequested = useRef(false);
  const lastSearchLocation = useRef<GpsCoordinates | null>(null);

  const [history, setHistory] = useState<HazardDetection[]>([]);
  const [backendUrl, setBackendUrl] = useState('');
  const [radiusMeters, setRadiusMeters] = useState<number>(500);
  const [gpsCoords, setGpsCoords] = useState<GpsCoordinates | null>(null);
  const [gpsStatus, setGpsStatus] = useState('Location permission has not been requested.');
  const [backendStatus, setBackendStatus] = useState('Backend has not been checked.');
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [backendHazards, setBackendHazards] = useState<BackendHazardRecord[]>([]);
  const [categories, setCategories] = useState<BackendHazardCategory[]>([]);
  const [enabledCategories, setEnabledCategories] = useState<Set<string>>(new Set());
  const [isLoadingHazards, setIsLoadingHazards] = useState(false);
  const [isTestingBackend, setIsTestingBackend] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState('');
  const [reportSeverity, setReportSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [reportDescription, setReportDescription] = useState('');
  const [reportPhoto, setReportPhoto] = useState<string | null>(null);
  const [reportStatus, setReportStatus] = useState<string | null>(null);
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  const [routeStartInput, setRouteStartInput] = useState('');
  const [routeDestinationInput, setRouteDestinationInput] = useState('');
  const [routeResult, setRouteResult] = useState<WalkingRouteResult | null>(null);
  const [routeStatus, setRouteStatus] = useState<string | null>(null);
  const [isFindingRoute, setIsFindingRoute] = useState(false);
  const categoryFiltersInitialized = useRef(false);

  const visibleHazards = useMemo(
    () => backendHazards.filter((hazard) => enabledCategories.has(hazard.hazard_type)),
    [backendHazards, enabledCategories]
  );
  const mapUrl = useMemo(
    () => backendUrl ? `${backendUrl.replace(/\/+$/, '')}/map?embed=1&types=` : null,
    [backendUrl]
  );

  const syncMap = useCallback((center = false) => {
    if (!mapLoaded) return;
    const settings = {
      location: gpsCoords,
      radius: String(radiusMeters),
      types: Array.from(enabledCategories),
      center,
    };
    webViewRef.current?.injectJavaScript(
      `window.updateAccessibilityMap && window.updateAccessibilityMap(${JSON.stringify(settings)}); true;`
    );
  }, [enabledCategories, gpsCoords, mapLoaded, radiusMeters]);

  useEffect(() => { syncMap(); }, [syncMap]);
  useEffect(() => {
    if (mapLoaded) {
      webViewRef.current?.injectJavaScript(
        `window.updateRoute && window.updateRoute(${JSON.stringify(routeResult?.geometry || null)}); true;`
      );
    }
  }, [mapLoaded, routeResult]);

  const loadNearby = useCallback(async (coords: GpsCoordinates, searchRadius = radiusMeters) => {
    lastSearchLocation.current = coords;
    setIsLoadingHazards(true);
    try {
      const hazards = await fetchNearbyHazards(coords, searchRadius);
      setBackendHazards(hazards);
      setBackendOnline(true);
      setBackendStatus(`Loaded ${hazards.length} active report(s) within ${searchRadius} m.`);
      setLastUpdate(new Date().toLocaleTimeString());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to reach the backend.';
      setBackendHazards([]);
      setBackendOnline(false);
      setBackendStatus(`Backend/API error: ${message}`);
    } finally {
      setIsLoadingHazards(false);
    }
  }, [radiusMeters]);

  const startGpsWatch = useCallback(async () => {
    if (gpsSubscription.current || gpsWatchRequested.current) return;
    gpsWatchRequested.current = true;
    try {
      gpsSubscription.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.Balanced, timeInterval: 15000, distanceInterval: 25 },
        (position) => {
          const next = { latitude: position.coords.latitude, longitude: position.coords.longitude };
          setGpsCoords(next);
          setGpsStatus(`GPS updating: ${coordinateText(next)}`);
          const previous = lastSearchLocation.current;
          if (!previous || haversineMeters(previous, next) >= 75) void loadNearby(next);
        },
        () => setGpsStatus('GPS updates are unavailable. Tap Find Nearby Hazards to retry.')
      );
    } catch {
      setGpsStatus('GPS is unavailable. Check location services and permission.');
    } finally {
      gpsWatchRequested.current = false;
    }
  }, [loadNearby]);

  const handleTestBackend = useCallback(async () => {
    setIsTestingBackend(true);
    setBackendStatus('Testing Flask health endpoint and loading backend hazard categories...');
    try {
      const normalized = await setBackendBaseUrl(backendUrl);
      setBackendUrl(normalized);
      await testBackendConnection(normalized);
      const fetchedCategories = await fetchHazardCategories(normalized);
      setCategories(fetchedCategories);
      setEnabledCategories((current) => {
        const supported = new Set(fetchedCategories.map((category) => category.id));
        if (!categoryFiltersInitialized.current) {
          categoryFiltersInitialized.current = true;
          return supported;
        }
        return new Set([...current].filter((item) => supported.has(item)));
      });
      setBackendOnline(true);
      setBackendStatus(`Connected. ${fetchedCategories.length} backend-supported hazard categories loaded.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Connection failed.';
      setBackendOnline(false);
      setBackendStatus(`Backend unavailable: ${message}`);
    } finally {
      setIsTestingBackend(false);
    }
  }, [backendUrl]);

  const handleFindNearby = useCallback(async () => {
    try {
      const normalized = await setBackendBaseUrl(backendUrl);
      setBackendUrl(normalized);
      setGpsStatus('Requesting GPS permission and current coordinates...');
      const gpsResult = await getCurrentGpsCoordinates(true, false);
      const currentCoords = gpsResult.coords;
      if (!currentCoords) {
        const reason = gpsResult.permissionStatus === 'denied'
          ? 'GPS permission denied. Allow location access in Android settings and try again.'
          : gpsResult.errorMessage || 'Current location is unavailable.';
        setGpsCoords(null);
        setBackendHazards([]);
        setGpsStatus(reason);
        setBackendStatus('Nearby search was not sent because a current GPS position is required.');
        return;
      }
      setGpsCoords(currentCoords);
      setRouteStartInput((current) => current || coordinateText(currentCoords));
      setGpsStatus(`GPS active: ${coordinateText(currentCoords)}`);
      await loadNearby(currentCoords);
      void startGpsWatch();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to read GPS.';
      setGpsStatus(`Location unavailable: ${message}`);
      setBackendHazards([]);
    }
  }, [backendUrl, loadNearby, startGpsWatch]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setMapLoaded(false);
      setMapError(null);
      loadDetectionHistory().then((items) => { if (active) setHistory(items); });
      getBackendBaseUrl().then((url) => { if (active) setBackendUrl(url); });

      const startWatch = async () => {
        try {
          const permission = await Location.getForegroundPermissionsAsync();
          if (!active) return;
          if (!permission.granted) {
            setGpsStatus(permission.status === 'denied'
              ? 'GPS permission denied. Tap Find Nearby Hazards to request it again.'
              : 'GPS permission has not been requested.');
            return;
          }
          const current = await getCurrentGpsCoordinates(false, false);
          if (current.coords && active) {
            setGpsCoords(current.coords);
            setGpsStatus(`GPS active: ${coordinateText(current.coords)}`);
            void loadNearby(current.coords);
          }
          await startGpsWatch();
        } catch {
          if (active) setGpsStatus('GPS is unavailable. Check location services and permission.');
        }
      };
      void startWatch();
      return () => {
        active = false;
        gpsSubscription.current?.remove();
        gpsSubscription.current = null;
        gpsWatchRequested.current = false;
      };
    }, [loadNearby, startGpsWatch])
  );

  const countByDirection = (direction: HazardDirection) =>
    history.filter((item) => item.direction === direction && !item.isMockData).length;

  const toggleCategory = (categoryId: string) => {
    setEnabledCategories((current) => {
      const next = new Set(current);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  };

  const handleMapMessage = (_event: WebViewMessageEvent) => {
    // Leaflet popups contain the current backend record details directly.
  };

  const choosePhoto = async (capture: boolean) => {
    try {
      if (capture) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setReportStatus('Camera permission denied. Allow camera access or choose an existing photo.');
          return;
        }
      }
      const result = capture
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) setReportPhoto(result.assets[0].uri);
    } catch (error) {
      setReportStatus(error instanceof Error ? error.message : 'Unable to access the photo picker.');
    }
  };

  const submitReport = async () => {
    if (!gpsCoords) {
      setReportStatus('A current GPS fix is required before submitting a report.');
      return;
    }
    if (!reportCategory) {
      setReportStatus('Hazard categories are not available. Test the backend connection first.');
      return;
    }
    if (reportDescription.trim().length < 5) {
      setReportStatus('Add a description with at least five characters.');
      return;
    }
    setIsSubmittingReport(true);
    setReportStatus('Saving report to the Flask backend...');
    try {
      const normalized = await setBackendBaseUrl(backendUrl);
      setBackendUrl(normalized);
      const result = await submitCommunityHazardReport({
        hazardType: reportCategory,
        gps: gpsCoords,
        description: reportDescription,
        severity: reportSeverity,
        photoUri: reportPhoto,
      });
      setReportStatus(result.duplicate ? 'A matching recent report was updated.' : 'Hazard report saved.');
      setReportDescription('');
      setReportPhoto(null);
      setReportOpen(false);
      await loadNearby(gpsCoords);
      Alert.alert('Report saved', result.duplicate
        ? 'A recent report at this location was updated.'
        : 'Your hazard report was saved to the backend.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to submit the report.';
      setReportStatus(`Report failed: ${message}`);
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const findRoute = async () => {
    const start = parseCoordinates(routeStartInput) || gpsCoords;
    const destination = parseCoordinates(routeDestinationInput);
    if (!start) {
      setRouteStatus('Set a starting coordinate or acquire a current GPS location.');
      return;
    }
    if (!destination) {
      setRouteStatus('Enter the destination as latitude, longitude. Example: 12.971600, 77.594600');
      return;
    }
    setIsFindingRoute(true);
    setRouteStatus('Requesting a walking route and checking active backend reports along returned alternatives...');
    try {
      const normalized = await setBackendBaseUrl(backendUrl);
      setBackendUrl(normalized);
      const result = await fetchWalkingRoute(start, destination);
      setRouteResult(result);
      setRouteStatus(result.route_note);
    } catch (error) {
      setRouteResult(null);
      setRouteStatus(`Routing unavailable: ${error instanceof Error ? error.message : 'The route service did not respond.'}`);
    } finally {
      setIsFindingRoute(false);
    }
  };

  const mapSettings = {
    location: gpsCoords,
    radius: String(radiusMeters),
    types: Array.from(enabledCategories),
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.infoCard}>
          <Ionicons name="map" size={32} color={Colors.accentCyan} />
          <Text style={[styles.title, { fontSize: Typography.sectionTitle * fontScale }]}>Sidewalk Accessibility Map</Text>
          <Text style={styles.body}>Nearby reports come from the Flask backend. Direction counts below are local camera detection history.</Text>
          <Text style={[styles.statusLine, { color: gpsCoords ? Colors.safeBorder : Colors.warningBorder }]}>{gpsStatus}</Text>
          {gpsCoords ? <Text style={styles.coordinateText}>Current GPS: {coordinateText(gpsCoords)}</Text> : null}
        </View>

        <View style={styles.sectorRow}>
          {(['LEFT', 'CENTRE', 'RIGHT'] as HazardDirection[]).map((direction) => (
            <View key={direction} style={styles.sectorCard}>
              <Text style={styles.sectorTitle}>{direction}</Text>
              <Text style={styles.sectorCount}>{countByDirection(direction)}</Text>
              <Text style={styles.sectorSub}>local detections</Text>
            </View>
          ))}
        </View>

        <View style={styles.mapCard}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Nearby hazard map</Text>
              <Text style={styles.sectionSub}>{backendHazards.length} nearby report(s) · {radiusMeters >= 1000 ? `${radiusMeters / 1000} km` : `${radiusMeters} m`}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Center map on current location" style={styles.iconButton} onPress={() => gpsCoords ? syncMap(true) : handleFindNearby()}>
              <Ionicons name="locate" size={22} color={Colors.accentCyan} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh GPS and nearby hazards" style={styles.iconButton} onPress={handleFindNearby}>
              <Ionicons name="refresh" size={22} color={Colors.textPrimary} />
            </TouchableOpacity>
          </View>
          <View style={styles.mapFrame}>
            {mapUrl ? (
              <TypedWebView
                key={backendUrl}
                ref={webViewRef}
                source={{ uri: mapUrl }}
                javaScriptEnabled
                domStorageEnabled
                originWhitelist={['*']}
                mixedContentMode="always"
                onLoadStart={() => { setMapLoaded(false); setMapError(null); }}
                onLoadEnd={() => {
                  setMapLoaded(true);
                  setMapError(null);
                  setTimeout(() => {
                    webViewRef.current?.injectJavaScript(
                      `window.updateAccessibilityMap && window.updateAccessibilityMap(${JSON.stringify(mapSettings)}); true;`
                    );
                    if (routeResult) {
                      webViewRef.current?.injectJavaScript(
                        `window.updateRoute && window.updateRoute(${JSON.stringify(routeResult.geometry)}); true;`
                      );
                    }
                  }, 250);
                }}
                onError={(event: { nativeEvent: { description?: string } }) => { setMapLoaded(false); setMapError(event.nativeEvent.description || 'Map could not load.'); }}
                onMessage={handleMapMessage}
                setSupportMultipleWindows={false}
                style={styles.webView}
              />
            ) : (
              <View style={styles.mapUnavailable}>
                <Text style={styles.body}>Set a backend URL to load the interactive Leaflet map.</Text>
              </View>
            )}
            {(!mapLoaded || mapError) ? (
              <View pointerEvents="none" style={styles.mapStatusOverlay}>
                {mapError ? <Text style={styles.mapError}>{mapError}</Text> : <ActivityIndicator color={Colors.accentCyan} />}
              </View>
            ) : null}
          </View>
          <View style={styles.mapLegend}>
            <View style={styles.legendRow}><View style={[styles.legendDot, { backgroundColor: Colors.accentCyan }]} /><Text style={styles.legendText}>Fill color = backend hazard category</Text></View>
            <Text style={styles.legendText}>Outline = recorded severity; gray means not recorded</Text>
          </View>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>Find Nearby Hazards (GPS)</Text>
          <View style={styles.radiusRow}>
            {RADIUS_OPTIONS.map((radius) => {
              const selected = radiusMeters === radius;
              return (
                <TouchableOpacity key={radius} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { setRadiusMeters(radius); if (gpsCoords) void loadNearby(gpsCoords, radius); }} style={[styles.radiusChip, selected && styles.radiusChipSelected]}>
                  <Text style={[styles.radiusChipText, selected && styles.radiusChipTextSelected]}>{radius >= 1000 ? `${radius / 1000} km` : `${radius} m`}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <AccessibleButton title={isLoadingHazards ? 'Searching nearby hazards...' : 'Find Nearby Hazards (GPS)'} iconName="navigate" variant="primary" onPress={handleFindNearby} />
          {isLoadingHazards ? <ActivityIndicator color={Colors.accentCyan} style={styles.spinner} /> : null}
          <Text style={[styles.statusLine, { color: backendOnline === false ? Colors.criticalBorder : Colors.textSecondary }]}>{backendStatus}</Text>
          <Text style={styles.countLine}>Nearby backend reports: {backendHazards.length} · Matching enabled categories: {visibleHazards.length}</Text>
          {lastUpdate ? <Text style={styles.mutedText}>Last successful update: {lastUpdate}</Text> : null}
        </View>

        <View style={styles.infoCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Hazard categories</Text>
            <Text style={styles.mutedText}>{categories.length} supported</Text>
          </View>
          {categories.length ? (
            <View style={styles.chipWrap}>
              {categories.map((category) => {
                const enabled = enabledCategories.has(category.id);
                const color = CATEGORY_COLORS[category.id] || Colors.textMuted;
                return (
                  <TouchableOpacity key={category.id} accessibilityRole="checkbox" accessibilityState={{ checked: enabled }} onPress={() => toggleCategory(category.id)} style={[styles.categoryChip, { borderColor: enabled ? color : Colors.surfaceBorder, opacity: enabled ? 1 : 0.55 }]}>
                    <View style={[styles.legendDot, { backgroundColor: color }]} />
                    <Text style={styles.chipText}>{category.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : <Text style={styles.mutedText}>Categories load from GET /api/hazards/categories after a backend connection test.</Text>}
        </View>

        <View style={styles.infoCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Nearby report details ({visibleHazards.length})</Text>
            <AccessibleButton title="Report a hazard" iconName="add-circle" variant="outline" onPress={() => {
              setReportStatus(null);
              setReportCategory((current) => current || categories[0]?.id || '');
              setReportOpen(true);
            }} />
          </View>
          {!gpsCoords ? <Text style={styles.mutedText}>A GPS location is required for nearby report details. The screen will not substitute all database records for a nearby result.</Text> : null}
          {gpsCoords && !visibleHazards.length && !isLoadingHazards ? <Text style={styles.mutedText}>No active reports match this radius and the enabled categories.</Text> : null}
          {visibleHazards.map((hazard) => {
            const category = categories.find((item) => item.id === hazard.hazard_type)?.name || hazard.hazard_type.replace(/_/g, ' ');
            const photoUri = hazard.photo_url ? `${backendUrl.replace(/\/+$/, '')}${hazard.photo_url}` : null;
            return (
              <View key={hazard.id} style={[styles.hazardItem, { borderLeftColor: severityColor(hazard.severity) }]}>
                <Text style={styles.hazardTitle}>{category} · {hazard.severity || 'Severity not recorded'}</Text>
                <Text style={styles.coordinateText}>{typeof hazard.distance_meters === 'number' ? `${hazard.distance_meters.toFixed(1)} m from current GPS` : 'Distance not returned by backend'}</Text>
                <Text style={styles.hazardMeta}>Coordinates: {hazard.latitude.toFixed(6)}, {hazard.longitude.toFixed(6)}</Text>
                <Text style={styles.hazardMeta}>Reported: {hazard.reported_at ? new Date(hazard.reported_at).toLocaleString() : 'Date not recorded'}</Text>
                <Text style={styles.body}>{hazard.description || 'No description provided.'}</Text>
                {photoUri ? <Image source={{ uri: photoUri }} style={styles.reportPhotoPreview} resizeMode="cover" /> : null}
              </View>
            );
          })}
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>Walking route</Text>
          <Text style={styles.mutedText}>Enter coordinate pairs. The backend requests OSM foot routes and checks active reports on returned alternatives.</Text>
          <Text style={styles.fieldLabel}>Starting coordinates</Text>
          <TextInput value={routeStartInput} onChangeText={setRouteStartInput} placeholder="Use current GPS or enter lat, lon" placeholderTextColor={Colors.textMuted} autoCapitalize="none" keyboardType="numbers-and-punctuation" style={styles.urlInput} />
          <TouchableOpacity onPress={() => gpsCoords && setRouteStartInput(coordinateText(gpsCoords))} disabled={!gpsCoords} style={[styles.smallButton, !gpsCoords && styles.disabledButton]}>
            <Text style={styles.smallButtonText}>Use current GPS as start</Text>
          </TouchableOpacity>
          <Text style={styles.fieldLabel}>Destination coordinates</Text>
          <TextInput value={routeDestinationInput} onChangeText={setRouteDestinationInput} placeholder="e.g. 12.971600, 77.594600" placeholderTextColor={Colors.textMuted} autoCapitalize="none" keyboardType="numbers-and-punctuation" style={styles.urlInput} />
          <AccessibleButton title={isFindingRoute ? 'Finding walking route...' : 'Find walking route'} iconName="walk" variant="outline" onPress={findRoute} />
          {isFindingRoute ? <ActivityIndicator color={Colors.accentCyan} style={styles.spinner} /> : null}
          {routeResult ? (
            <View style={styles.routeSummary}>
              <Text style={styles.hazardTitle}>Route: {(routeResult.distance_m / 1000).toFixed(2)} km · about {Math.max(1, Math.round(routeResult.duration_s / 60))} min</Text>
              <Text style={styles.hazardMeta}>Alternatives considered: {routeResult.alternatives_considered} · Active reports within {routeResult.hazard_corridor_m} m: {routeResult.hazards_near_route.length}</Text>
              {routeResult.hazards_near_route.map((hazard) => <Text key={hazard.id} style={styles.hazardMeta}>• {hazard.hazard_type.replace(/_/g, ' ')} {hazard.distance_to_route_m.toFixed(1)} m from route</Text>)}
              <Text style={styles.routeNote}>{routeResult.route_note}</Text>
            </View>
          ) : null}
          {routeStatus ? <Text style={styles.statusLine}>{routeStatus}</Text> : null}
        </View>

        <View style={styles.infoCard}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: advancedOpen }} onPress={() => setAdvancedOpen((open) => !open)} style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Advanced settings and status</Text>
            <Ionicons name={advancedOpen ? 'chevron-up' : 'chevron-down'} size={22} color={Colors.accentCyan} />
          </TouchableOpacity>
          <Text style={[styles.statusLine, { color: backendOnline === false ? Colors.criticalBorder : backendOnline ? Colors.safeBorder : Colors.textSecondary }]}>
            Flask backend: {backendOnline === true ? 'Connected' : backendOnline === false ? 'Unavailable' : 'Not checked'}
          </Text>
          {advancedOpen ? (
            <>
              <Text style={styles.fieldLabel}>Backend Server URL (PC LAN IP)</Text>
              <TextInput accessibilityLabel="Backend server URL" value={backendUrl} onChangeText={setBackendUrl} placeholder="http://192.168.1.7:5000" placeholderTextColor={Colors.textMuted} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={styles.urlInput} />
              <AccessibleButton title={isTestingBackend ? 'Testing backend...' : 'Test Backend Connection'} iconName="pulse" variant="outline" onPress={handleTestBackend} />
              <Text style={styles.mutedText}>Health endpoint: GET /api/health · Nearby reports require GPS and GET /api/hazards/nearby.</Text>
            </>
          ) : null}
        </View>

        <AccessibleButton large title="Scan Current Path" iconName="camera" variant="secondary" onPress={() => navigation.navigate('LiveCamera')} />
      </ScrollView>

      <BottomNavBar activeTab="AccessibilityMap" />

      <Modal visible={reportOpen} animationType="slide" onRequestClose={() => setReportOpen(false)}>
        <SafeAreaView style={styles.modalSafeArea}>
          <KeyboardAvoidingView style={styles.modalFlex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <View style={styles.sectionHeader}>
                <Text style={styles.title}>Report a hazard</Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close report form" onPress={() => setReportOpen(false)} style={styles.iconButton}>
                  <Ionicons name="close" size={24} color={Colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <Text style={styles.statusLine}>{gpsCoords ? `GPS: ${coordinateText(gpsCoords)}` : 'No GPS fix. Find Nearby Hazards first to acquire coordinates.'}</Text>
              <Text style={styles.fieldLabel}>Backend-supported category</Text>
              <View style={styles.chipWrap}>
                {categories.map((category) => (
                  <TouchableOpacity key={category.id} onPress={() => setReportCategory(category.id)} style={[styles.categoryChip, reportCategory === category.id && styles.categoryChipSelected]}>
                    <Text style={styles.chipText}>{category.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Severity</Text>
              <View style={styles.radiusRow}>
                {SEVERITY_OPTIONS.map((severity) => (
                  <TouchableOpacity key={severity} onPress={() => setReportSeverity(severity)} style={[styles.radiusChip, reportSeverity === severity && styles.radiusChipSelected]}>
                    <Text style={[styles.radiusChipText, reportSeverity === severity && styles.radiusChipTextSelected]}>{severity}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Description</Text>
              <TextInput value={reportDescription} onChangeText={setReportDescription} multiline textAlignVertical="top" placeholder="Describe where the hazard is and how it affects the footpath." placeholderTextColor={Colors.textMuted} style={[styles.urlInput, styles.descriptionInput]} />
              <View style={styles.photoActions}>
                <TouchableOpacity onPress={() => void choosePhoto(true)} style={styles.smallButton}><Ionicons name="camera" size={18} color={Colors.accentCyan} /><Text style={styles.smallButtonText}>Take photo</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => void choosePhoto(false)} style={styles.smallButton}><Ionicons name="image" size={18} color={Colors.accentCyan} /><Text style={styles.smallButtonText}>Choose photo</Text></TouchableOpacity>
              </View>
              {reportPhoto ? (
                <View style={styles.photoPreviewWrap}>
                  <Image source={{ uri: reportPhoto }} style={styles.reportPhotoPreview} resizeMode="cover" />
                  <TouchableOpacity onPress={() => setReportPhoto(null)}><Text style={styles.removePhoto}>Remove photo</Text></TouchableOpacity>
                </View>
              ) : <Text style={styles.mutedText}>Photo is optional. JPEG, PNG, or WebP up to 7 MB.</Text>}
              {reportStatus ? <Text style={styles.statusLine}>{reportStatus}</Text> : null}
              <AccessibleButton title={isSubmittingReport ? 'Saving report...' : 'Submit hazard report'} iconName="send" variant="primary" onPress={submitReport} />
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  container: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md },
  infoCard: { backgroundColor: Colors.surface, borderColor: Colors.surfaceBorder, borderWidth: 1, borderRadius: 16, padding: Spacing.md, gap: Spacing.sm },
  mapCard: { backgroundColor: Colors.surface, borderColor: Colors.surfaceBorder, borderWidth: 1, borderRadius: 16, padding: Spacing.sm, gap: Spacing.sm },
  mapFrame: { height: 380, borderRadius: 12, overflow: 'hidden', backgroundColor: Colors.surfaceElevated, borderColor: Colors.surfaceBorder, borderWidth: 1 },
  webView: { flex: 1, backgroundColor: Colors.surfaceElevated },
  mapStatusOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(6,19,37,0.55)' },
  mapError: { color: Colors.criticalBorder, padding: Spacing.md, textAlign: 'center' },
  mapUnavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.md },
  title: { color: Colors.textPrimary, fontSize: Typography.sectionTitle, fontWeight: '800' },
  body: { color: Colors.textSecondary, fontSize: 15, lineHeight: 22 },
  statusLine: { color: Colors.textSecondary, fontSize: 14, lineHeight: 20 },
  coordinateText: { color: Colors.safeBorder, fontSize: 14, fontWeight: '700' },
  fieldLabel: { color: Colors.accentCyan, fontSize: 14, fontWeight: '700', marginTop: 4 },
  urlInput: { backgroundColor: Colors.surfaceElevated, borderColor: Colors.surfaceBorder, borderWidth: 1, borderRadius: 10, color: Colors.textPrimary, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, minHeight: 46 },
  descriptionInput: { minHeight: 100, paddingTop: 12 },
  radiusRow: { flexDirection: 'row', gap: Spacing.xs, flexWrap: 'wrap' },
  radiusChip: { flexGrow: 1, minWidth: 72, minHeight: 44, borderRadius: 10, backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.surfaceBorder, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  radiusChipSelected: { backgroundColor: Colors.whiteButtonBg, borderColor: Colors.accentCyan, borderWidth: 2 },
  radiusChipText: { color: Colors.textPrimary, fontWeight: '700' },
  radiusChipTextSelected: { color: Colors.whiteButtonText, fontWeight: '800' },
  sectorRow: { flexDirection: 'row', gap: Spacing.xs },
  sectorCard: { flex: 1, backgroundColor: Colors.surfaceElevated, borderColor: Colors.accentCyan, borderWidth: 1, borderRadius: 14, paddingVertical: Spacing.md, paddingHorizontal: Spacing.xs, alignItems: 'center' },
  sectorTitle: { color: Colors.accentCyan, fontSize: 14, fontWeight: '800', letterSpacing: 0.8 },
  sectorCount: { color: Colors.textPrimary, fontSize: 28, fontWeight: '900', marginVertical: 4 },
  sectorSub: { color: Colors.textMuted, fontSize: 11, textAlign: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  sectionTitle: { color: Colors.accentCyan, fontSize: 18, fontWeight: '800', flexShrink: 1 },
  sectionSub: { color: Colors.textMuted, fontSize: 13, marginTop: 2 },
  iconButton: { minWidth: 44, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceElevated, borderColor: Colors.surfaceBorder, borderWidth: 1 },
  mapLegend: { gap: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 11, height: 11, borderRadius: 6 },
  legendText: { color: Colors.textSecondary, fontSize: 12 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  categoryChip: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 11, borderRadius: 22, borderWidth: 1, borderColor: Colors.surfaceBorder, backgroundColor: Colors.surfaceElevated },
  categoryChipSelected: { borderColor: Colors.accentCyan, backgroundColor: '#153654' },
  chipText: { color: Colors.textPrimary, fontSize: 13, fontWeight: '700' },
  countLine: { color: Colors.textPrimary, fontSize: 15, fontWeight: '700' },
  mutedText: { color: Colors.textMuted, fontSize: 13, lineHeight: 19 },
  hazardItem: { backgroundColor: Colors.surfaceElevated, borderColor: Colors.surfaceBorder, borderLeftWidth: 4, borderWidth: 1, borderRadius: 10, padding: 12, gap: 5 },
  hazardTitle: { color: Colors.textPrimary, fontSize: 16, fontWeight: '800', textTransform: 'capitalize' },
  hazardMeta: { color: Colors.textSecondary, fontSize: 13, lineHeight: 18 },
  reportPhotoPreview: { width: '100%', height: 180, borderRadius: 10, marginTop: 6 },
  routeSummary: { backgroundColor: Colors.surfaceElevated, borderWidth: 1, borderColor: Colors.surfaceBorder, borderRadius: 10, padding: 12, gap: 6 },
  routeNote: { color: Colors.warningBorder, fontSize: 13, lineHeight: 19 },
  spinner: { marginVertical: 4 },
  smallButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 42, borderRadius: 10, borderWidth: 1, borderColor: Colors.surfaceBorder, paddingHorizontal: 12 },
  smallButtonText: { color: Colors.accentCyan, fontWeight: '700' },
  disabledButton: { opacity: 0.45 },
  modalSafeArea: { flex: 1, backgroundColor: Colors.background },
  modalFlex: { flex: 1 },
  modalContent: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md },
  photoActions: { flexDirection: 'row', gap: Spacing.sm },
  photoPreviewWrap: { gap: 6 },
  removePhoto: { color: Colors.criticalBorder, fontWeight: '700' },
});
