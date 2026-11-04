import { GeoPoint } from '../types/game';

export interface GeolocationProvider {
  getCurrentPosition(options?: PositionOptions): Promise<GeoPoint>;
  watchPosition(onSuccess: (pos: GeoPoint) => void, onError?: (err: GeolocationPositionError) => void, options?: PositionOptions): number;
  clearWatch(watchId: number): void;
}

/**
 * Standard Web Geolocation implementation.
 * For iOS / Android native apps, this interface can be seamlessly backed by:
 * - @capacitor/geolocation (Capacitor)
 * - react-native-geolocation-service (React Native)
 */
class BrowserGeolocationProvider implements GeolocationProvider {
  getCurrentPosition(options?: PositionOptions): Promise<GeoPoint> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by your browser/device.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(this.mapPosition(pos)),
        (err) => reject(err),
        options
      );
    });
  }

  watchPosition(
    onSuccess: (pos: GeoPoint) => void,
    onError?: (err: GeolocationPositionError) => void,
    options?: PositionOptions
  ): number {
    if (!navigator.geolocation) {
      throw new Error('Geolocation is not supported by your browser/device.');
    }
    return navigator.geolocation.watchPosition(
      (pos) => onSuccess(this.mapPosition(pos)),
      onError,
      options
    );
  }

  clearWatch(watchId: number): void {
    if (navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
    }
  }

  private mapPosition(pos: GeolocationPosition): GeoPoint {
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      heading: pos.coords.heading ?? 0,
      speed: pos.coords.speed ?? 0,
      timestamp: pos.timestamp || Date.now()
    };
  }
}

export const geoProvider: GeolocationProvider = new BrowserGeolocationProvider();

/**
 * Calculate Great-Circle distance in meters using Haversine formula.
 */
export function calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  if (lat1 === lat2 && lon1 === lon2) return 0;
  const R = 6371e3; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Accuracy-Weighted Centroid Algorithm:
 * Takes a burst of high-frequency GPS fixes, filters noisy multipath jitter,
 * and weights points by 1 / (accuracy^2).
 */
export function calculateWeightedCentroid(samples: GeoPoint[]): GeoPoint | null {
  if (!samples || samples.length === 0) return null;

  // Filter out any sample with accuracy > 25m
  const valid = samples.filter((s) => s.accuracy <= 25);
  const pool = valid.length > 0 ? valid : samples;

  if (pool.length === 1) return { ...pool[0] };

  let sumWeights = 0;
  let weightedLat = 0;
  let weightedLng = 0;
  let minAccuracy = Infinity;
  let best = pool[0];

  for (const s of pool) {
    if (s.accuracy < minAccuracy) {
      minAccuracy = s.accuracy;
      best = s;
    }
    const weight = 1 / Math.max(1, s.accuracy * s.accuracy);
    sumWeights += weight;
    weightedLat += s.lat * weight;
    weightedLng += s.lng * weight;
  }

  // If we captured an exceptional fix (<= 6m), use it directly
  if (best.accuracy <= 6) {
    return { ...best };
  }

  return {
    lat: weightedLat / sumWeights,
    lng: weightedLng / sumWeights,
    accuracy: minAccuracy,
    heading: best.heading,
    speed: best.speed,
    timestamp: Date.now()
  };
}
