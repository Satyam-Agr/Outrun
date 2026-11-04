import { describe, it, expect } from 'vitest';
import { calculateDistanceMeters, calculateWeightedCentroid } from '../src/services/geolocation';
import { GeoPoint } from '../src/types/game';

describe('Geolocation Service Math', () => {
  it('calculates zero distance for identical coordinates', () => {
    const dist = calculateDistanceMeters(40.7829, -73.9654, 40.7829, -73.9654);
    expect(dist).toBe(0);
  });

  it('calculates expected physical distance between landmarks', () => {
    // Distance between two points in Central Park (~1.3km)
    const dist = calculateDistanceMeters(40.7738, -73.9708, 40.785, -73.965);
    expect(dist).toBeGreaterThan(1200);
    expect(dist).toBeLessThan(1400);
  });

  it('returns null for empty centroid samples', () => {
    const centroid = calculateWeightedCentroid([]);
    expect(centroid).toBeNull();
  });

  it('favors high-accuracy GPS fixes in weighted centroid', () => {
    const samples: GeoPoint[] = [
      { lat: 40.7829, lng: -73.9654, accuracy: 5.0, timestamp: Date.now() },
      { lat: 40.7900, lng: -73.9700, accuracy: 24.0, timestamp: Date.now() },
    ];
    const centroid = calculateWeightedCentroid(samples);
    expect(centroid).not.toBeNull();
    // High accuracy sample <= 6m should be chosen directly
    expect(centroid?.lat).toBe(40.7829);
    expect(centroid?.lng).toBe(-73.9654);
  });

  it('filters out samples with accuracy > 25m', () => {
    const samples: GeoPoint[] = [
      { lat: 40.7829, lng: -73.9654, accuracy: 12.0, timestamp: Date.now() },
      { lat: 40.9000, lng: -73.9000, accuracy: 80.0, timestamp: Date.now() }, // Discarded
    ];
    const centroid = calculateWeightedCentroid(samples);
    expect(centroid).not.toBeNull();
    expect(centroid?.lat).toBe(40.7829);
  });
});
