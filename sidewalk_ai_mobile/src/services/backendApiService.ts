/**
 * REST API client connecting React Native mobile app to the Flask hazard backend.
 */

import { getBackendBaseUrl } from '../config/apiConfig';
import { HazardDetection } from '../types/detection';

export interface BackendHazardRecord {
  id: number;
  hazard_type: string;
  latitude: number;
  longitude: number;
  confidence: number;
  description: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | string | null;
  photo_url?: string | null;
  reported_at: string | null;
  status: string;
  distance_meters?: number;
}

export interface BackendHazardCategory {
  id: string;
  name: string;
}

export interface WalkingRouteResult {
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  distance_m: number;
  duration_s: number;
  alternatives_considered: number;
  hazards_near_route: (BackendHazardRecord & { distance_to_route_m: number })[];
  hazard_aware: boolean;
  hazard_corridor_m: number;
  route_note: string;
}

async function readApiPayload<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = (payload as { error?: string }).error;
      throw new Error(detail || `Backend error HTTP ${response.status}`);
    }
    return payload as T;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Backend request timed out. Check the server URL and network.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function testBackendConnection(baseUrl?: string): Promise<void> {
  const base = (baseUrl || (await getBackendBaseUrl())).replace(/\/+$/, '');
  await readApiPayload<{ status: string }>(`${base}/api/health`);
}

export async function fetchHazardCategories(
  baseUrl?: string
): Promise<BackendHazardCategory[]> {
  const base = (baseUrl || (await getBackendBaseUrl())).replace(/\/+$/, '');
  const payload = await readApiPayload<{ categories?: BackendHazardCategory[] }>(
    `${base}/api/hazards/categories`
  );
  return payload.categories || [];
}

export interface GpsCoordinates {
  latitude: number;
  longitude: number;
}

export async function reportHazardToBackend(
  detection: HazardDetection,
  gps: GpsCoordinates
): Promise<{ duplicate: boolean; hazard: BackendHazardRecord }> {
  const baseUrl = await getBackendBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(`${baseUrl}/api/hazards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        hazard_type: detection.hazardCategory || detection.objectName,
        latitude: gps.latitude,
        longitude: gps.longitude,
        confidence: detection.confidence,
        description: detection.warningMessage,
        timestamp: detection.detectedAtIso,
      }),
    });

    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || `Backend error HTTP ${response.status}`);
    }
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchNearbyHazards(
  gps: GpsCoordinates,
  radiusMeters = 500
): Promise<BackendHazardRecord[]> {
  const baseUrl = await getBackendBaseUrl();
  const url = `${baseUrl}/api/hazards/nearby?latitude=${encodeURIComponent(
    gps.latitude
  )}&longitude=${encodeURIComponent(gps.longitude)}&radius=${encodeURIComponent(
    radiusMeters
  )}`;

  const payload = await readApiPayload<{ hazards?: BackendHazardRecord[] }>(url);
  return payload.hazards ?? [];
}

export async function fetchAllBackendHazards(): Promise<BackendHazardRecord[]> {
  const baseUrl = await getBackendBaseUrl();
  const payload = await readApiPayload<{ hazards?: BackendHazardRecord[] }>(
    `${baseUrl}/api/hazards?status=active`
  );
  return payload.hazards ?? [];
}

export async function submitCommunityHazardReport(input: {
  hazardType: string;
  gps: GpsCoordinates;
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  photoUri?: string | null;
}): Promise<{ duplicate: boolean; hazard: BackendHazardRecord }> {
  const baseUrl = await getBackendBaseUrl();
  const body = new FormData();
  body.append('hazard_type', input.hazardType);
  body.append('latitude', String(input.gps.latitude));
  body.append('longitude', String(input.gps.longitude));
  body.append('confidence', '1');
  body.append('severity', input.severity);
  body.append('description', input.description.trim());
  body.append('timestamp', new Date().toISOString());
  if (input.photoUri) {
    const fileName = input.photoUri.split('/').pop() || 'hazard-report.jpg';
    const extension = fileName.toLowerCase().split('.').pop();
    const mimeType = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
    body.append('photo', { uri: input.photoUri, name: fileName, type: mimeType } as never);
  }
  return readApiPayload(`${baseUrl}/api/hazards`, { method: 'POST', body });
}

export async function fetchWalkingRoute(
  start: GpsCoordinates,
  end: GpsCoordinates
): Promise<WalkingRouteResult> {
  const baseUrl = await getBackendBaseUrl();
  const query = new URLSearchParams({
    start_lat: String(start.latitude),
    start_lon: String(start.longitude),
    end_lat: String(end.latitude),
    end_lon: String(end.longitude),
  });
  return readApiPayload<WalkingRouteResult>(`${baseUrl}/api/route?${query.toString()}`);
}
