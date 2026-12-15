/**
 * Device GPS Location Service wrapping `expo-location`.
 *
 * Handles foreground location permission requests, permission denial, and
 * unavailable GPS errors cleanly without exposing private location history.
 */

import * as Location from 'expo-location';
import { GpsCoordinates } from './backendApiService';

export interface LocationReadResult {
  coords: GpsCoordinates | null;
  permissionStatus: 'granted' | 'denied' | 'undetermined';
  errorMessage?: string;
}

export async function requestLocationPermission(): Promise<boolean> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === Location.PermissionStatus.GRANTED;
  } catch {
    return false;
  }
}

export async function getLocationPermissionStatus(): Promise<
  'granted' | 'denied' | 'undetermined'
> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status === Location.PermissionStatus.GRANTED) {
      return 'granted';
    }
    if (status === Location.PermissionStatus.DENIED) {
      return 'denied';
    }
    return 'undetermined';
  } catch {
    return 'undetermined';
  }
}

export async function getCurrentGpsCoordinates(
  requestIfNeeded = false,
  allowLastKnown = true
): Promise<LocationReadResult> {
  try {
    let status = await getLocationPermissionStatus();
    if (status !== 'granted' && requestIfNeeded) {
      const granted = await requestLocationPermission();
      status = granted ? 'granted' : 'denied';
    }

    if (status !== 'granted') {
      return {
        coords: null,
        permissionStatus: status,
        errorMessage: 'Location permission denied. Enable GPS to tag and query nearby hazards.',
      };
    }

    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      return {
        coords: null,
        permissionStatus: 'granted',
        errorMessage: 'Device GPS location services are turned off.',
      };
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    return {
      coords: {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      },
      permissionStatus: 'granted',
    };
  } catch {
    // Fallback to last known position if real-time fix times out indoors
    if (allowLastKnown) {
      try {
        const lastKnown = await Location.getLastKnownPositionAsync();
        if (lastKnown) {
          return {
            coords: {
              latitude: lastKnown.coords.latitude,
              longitude: lastKnown.coords.longitude,
            },
            permissionStatus: 'granted',
          };
        }
      } catch {
        // Ignore fallback failure
      }
    }
    return {
      coords: null,
      permissionStatus: 'granted',
      errorMessage: 'Unable to retrieve current GPS fix.',
    };
  }
}
