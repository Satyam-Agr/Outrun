const EARTH_RADIUS_M = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/** MapLibre uses 512px tiles at z0 -> half of Leaflet's 256px constant. */
const MAPLIBRE_METERS_PER_PX_Z0 = 78_271.51696;

export const MIN_ZONE_RADIUS_M = 100;
export const MAX_ZONE_RADIUS_M = 2000;

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Compass bearing in degrees [0, 360) from point 1 toward point 2. */
export function bearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const y = Math.sin(dLon) * Math.cos(rLat2);
  const x =
    Math.cos(rLat1) * Math.sin(rLat2) -
    Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * RAD_TO_DEG) + 360) % 360;
}

export function metersPerPx(lat: number, zoom: number): number {
  return (MAPLIBRE_METERS_PER_PX_Z0 * Math.cos(lat * DEG_TO_RAD)) / 2 ** zoom;
}

export function zoomForRadius(
  lat: number,
  radiusM: number,
  ringPx: number,
): number {
  const cosLat = Math.max(0.01, Math.cos(lat * DEG_TO_RAD));
  return Math.log2((MAPLIBRE_METERS_PER_PX_Z0 * cosLat * ringPx) / radiusM);
}

export function radiusForZoom(
  lat: number,
  zoom: number,
  ringPx: number,
): number {
  const raw = ringPx * metersPerPx(lat, zoom);
  return Math.min(MAX_ZONE_RADIUS_M, Math.max(MIN_ZONE_RADIUS_M, Math.round(raw)));
}

/** Generate a closed GeoJSON coordinate ring ([lon, lat][]) for a circle. */
export function circleRing(
  lat: number,
  lon: number,
  radiusM: number,
  steps = 64,
): [number, number][] {
  const coords: [number, number][] = [];
  const latRad = lat * DEG_TO_RAD;
  const dLat = (radiusM / EARTH_RADIUS_M) * RAD_TO_DEG;
  const dLon = dLat / Math.max(0.01, Math.cos(latRad));

  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    coords.push([
      lon + Math.cos(theta) * dLon,
      lat + Math.sin(theta) * dLat,
    ]);
  }
  return coords;
}

export interface PolygonFeature {
  type: "Feature";
  properties: Record<string, unknown>;
  geometry: {
    type: "Polygon";
    coordinates: [number, number][][];
  };
}

export interface LineStringFeature {
  type: "Feature";
  properties: Record<string, unknown>;
  geometry: {
    type: "LineString";
    coordinates: [number, number][];
  };
}

export function circlePolygon(
  lat: number,
  lon: number,
  radiusM: number,
  steps = 64,
): PolygonFeature {
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [circleRing(lat, lon, radiusM, steps)],
    },
  };
}

/** World polygon with a circular hole punched out to dim everything outside the Play Zone. */
export function zoneMaskPolygon(
  lat: number,
  lon: number,
  radiusM: number,
  steps = 64,
): PolygonFeature {
  const outer: [number, number][] = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];
  const hole = circleRing(lat, lon, radiusM, steps).reverse();
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "Polygon",
      coordinates: [outer, hole],
    },
  };
}

/** Bounding box [[west, south], [east, north]] covering a circle + padding factor. */
export function circleBounds(
  lat: number,
  lon: number,
  radiusM: number,
  padFactor = 1.25,
): [[number, number], [number, number]] {
  const r = radiusM * padFactor;
  const dLat = (r / EARTH_RADIUS_M) * RAD_TO_DEG;
  const dLon = dLat / Math.max(0.01, Math.cos(lat * DEG_TO_RAD));
  return [
    [lon - dLon, lat - dLat],
    [lon + dLon, lat + dLat],
  ];
}
