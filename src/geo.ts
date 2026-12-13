import type { ZoneStatus } from "./types";

const EARTH_RADIUS_M = 6_371_000;

export const MIN_ZONE_RADIUS_M = 100;
export const MAX_ZONE_RADIUS_M = 2_000;
export const DEFAULT_ZONE_RADIUS_M = 300;

/**
 * Yellow zone buffer width in meters, sized for typical outdoor smartphone GPS
 * horizontal accuracy error (~10–25m including urban multipath drift).
 */
export const DEFAULT_YELLOW_ZONE_M = 25;

export const MIN_DURATION_SEC = 180; // 3 minutes
export const MAX_DURATION_SEC = 7_200; // 2 hours
export const DEFAULT_DURATION_SEC = 900; // 15 minutes

export const MIN_HIDE_TIME_SEC = 15; // 15 seconds (fast testing)
export const MAX_HIDE_TIME_SEC = 600; // 10 minutes
export const DEFAULT_HIDE_TIME_SEC = 120; // 2 minutes

export const MIN_INFECTION_DETAINED_SEC = 15; // 15 seconds
export const MAX_INFECTION_DETAINED_SEC = 600; // 10 minutes
export const DEFAULT_INFECTION_DETAINED_SEC = 60; // 1 minute

export const DEFAULT_RED_ZONE_TIMEOUT_MS = 30_000;

// Hide & Seek Search Circle constants
export const SAMPLING_DURATION_MS = 5_000; // 1s polling over 5s
export const SEARCH_OFFSET_RADIUS_M = 15; // random dot within 15m of averaged point
export const SEARCH_CIRCLE_RADIUS_M = 20; // 20m radius search circle around that dot
export const DEFAULT_COLD_COOLDOWN_MS = 40_000; // 40s after trail goes cold before recreating circle
export const DEFAULT_HUNTER_PULSE_MS = 15_000; // hunters pulse to runners every 15s
export const DEFAULT_COMPROMISED_MIN_SEC = 30;
export const DEFAULT_COMPROMISED_MAX_SEC = 120;
export const COMPROMISED_METERS_PER_EXTRA_SEC = 10;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters between two WGS84 coordinates
 * using the Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Classifies a distance from the play-zone center into:
 * - PLAY_ZONE:   distance <= playRadiusM
 * - YELLOW_ZONE: playRadiusM < distance <= playRadiusM + yellowWidthM
 * - RED_ZONE:    distance > playRadiusM + yellowWidthM
 */
export function classifyZone(
  distanceM: number,
  playRadiusM: number,
  yellowWidthM: number,
): ZoneStatus {
  if (distanceM <= playRadiusM) {
    return "PLAY_ZONE";
  }
  if (distanceM <= playRadiusM + yellowWidthM) {
    return "YELLOW_ZONE";
  }
  return "RED_ZONE";
}

/**
 * Offsets a WGS84 coordinate by (northMeters, eastMeters).
 */
export function offsetCoordinatesMeters(
  lat: number,
  lon: number,
  northMeters: number,
  eastMeters: number,
): { lat: number; lon: number } {
  const dLat = (northMeters / EARTH_RADIUS_M) * (180 / Math.PI);
  const cosLat = Math.max(0.01, Math.cos(toRadians(lat)));
  const dLon = (eastMeters / (EARTH_RADIUS_M * cosLat)) * (180 / Math.PI);
  return {
    lat: Number((lat + dLat).toFixed(6)),
    lon: Number((lon + dLon).toFixed(6)),
  };
}

/**
 * Picks a uniformly distributed random point inside a circle of `radiusM`
 * centered at (lat, lon) — used to place the search circle center within 15m
 * of the runner's averaged GPS location.
 */
export function randomPointInCircle(
  lat: number,
  lon: number,
  radiusM = SEARCH_OFFSET_RADIUS_M,
  rng: () => number = Math.random,
): { lat: number; lon: number } {
  const r = radiusM * Math.sqrt(Math.max(0, Math.min(1, rng())));
  const theta = 2 * Math.PI * rng();
  return offsetCoordinatesMeters(lat, lon, r * Math.cos(theta), r * Math.sin(theta));
}

/**
 * Computes the compromised live-feed duration (in milliseconds) when a Runner
 * leaves their search circle, scaled by initial distance `d0` (meters) to the
 * nearest active Hunter:
 *
 *   T_sec(d0) = clamp(minSec + floor(d0 / 10), minSec, maxSec)
 *
 * Default: minSec = 30s, maxSec = 120s (+1s per 10m of separation).
 */
export function computeCompromisedDurationMs(
  initialDistanceMeters: number,
  minSec = DEFAULT_COMPROMISED_MIN_SEC,
  maxSec = DEFAULT_COMPROMISED_MAX_SEC,
): number {
  const safeDist = Number.isFinite(initialDistanceMeters)
    ? Math.max(0, initialDistanceMeters)
    : 0;
  const extraSec = Math.floor(safeDist / COMPROMISED_METERS_PER_EXTRA_SEC);
  const totalSec = Math.min(maxSec, Math.max(minSec, minSec + extraSec));
  return totalSec * 1000;
}

/**
 * Computes the arithmetic mean of GPS samples.
 */
export function averageCoordinates(
  samples: Array<{ lat: number; lon: number }>,
): { lat: number; lon: number } | null {
  if (samples.length === 0) return null;
  let sumLat = 0;
  let sumLon = 0;
  for (const s of samples) {
    sumLat += s.lat;
    sumLon += s.lon;
  }
  return {
    lat: Number((sumLat / samples.length).toFixed(6)),
    lon: Number((sumLon / samples.length).toFixed(6)),
  };
}
