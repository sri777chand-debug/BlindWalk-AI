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
  reported_at: string | null;
  status: string;
  distance_meters?: number;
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
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || `Backend error HTTP ${response.status}`);
    }
    return payload.hazards ?? [];
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllBackendHazards(): Promise<BackendHazardRecord[]> {
  const baseUrl = await getBackendBaseUrl();
  const response = await fetch(`${baseUrl}/api/hazards?status=active`);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || `Backend error HTTP ${response.status}`);
  }
  return payload.hazards ?? [];
}
