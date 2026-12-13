import { describe, expect, it } from "vitest";
import {
  bearingDegrees,
  circlePolygon,
  haversineMeters,
  radiusForZoom,
  zoneMaskPolygon,
  zoomForRadius,
} from "../src/lib/geo";

describe("geo helpers", () => {
  it("computes haversine distance accurately", () => {
    const d = haversineMeters(20.3555, 85.8189, 20.3564, 85.8189);
    expect(d).toBeGreaterThan(95);
    expect(d).toBeLessThan(105);
  });

  it("computes cardinal bearings", () => {
    expect(bearingDegrees(20, 85, 21, 85)).toBeCloseTo(0, 0);
    expect(bearingDegrees(20, 85, 20, 86)).toBeCloseTo(90, 0);
    expect(bearingDegrees(20, 85, 19, 85)).toBeCloseTo(180, 0);
  });

  it("round-trips MapLibre zoom and radius", () => {
    const lat = 20.3555;
    const ringPx = 100;
    const z = zoomForRadius(lat, 300, ringPx);
    expect(radiusForZoom(lat, z, ringPx)).toBe(300);
  });

  it("generates closed circle and zone mask polygons", () => {
    const poly = circlePolygon(20.3555, 85.8189, 300, 32);
    expect(poly.geometry.coordinates[0]).toHaveLength(33);
    const mask = zoneMaskPolygon(20.3555, 85.8189, 300, 32);
    expect(mask.geometry.coordinates).toHaveLength(2);
  });
});
