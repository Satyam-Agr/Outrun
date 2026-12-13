import { describe, expect, it } from "vitest";
import {
  averageCoordinates,
  classifyZone,
  computeCompromisedDurationMs,
  haversineDistanceMeters,
  randomPointInCircle,
} from "../src/geo";
import { validateCatchPayload, validateSessionConfigPayload } from "../src/validation";

describe("geo boundary helpers", () => {
  it("computes accurate Haversine distance in meters", () => {
    // 0.001 deg latitude is ~111.2m
    const d = haversineDistanceMeters(20.3555, 85.8189, 20.3565, 85.8189);
    expect(d).toBeGreaterThan(108);
    expect(d).toBeLessThan(114);
    expect(haversineDistanceMeters(20.3555, 85.8189, 20.3555, 85.8189)).toBe(0);
  });

  it("classifies PLAY_ZONE, YELLOW_ZONE, and RED_ZONE accurately", () => {
    expect(classifyZone(0, 300, 25)).toBe("PLAY_ZONE");
    expect(classifyZone(300, 300, 25)).toBe("PLAY_ZONE");
    expect(classifyZone(300.1, 300, 25)).toBe("YELLOW_ZONE");
    expect(classifyZone(325, 300, 25)).toBe("YELLOW_ZONE");
    expect(classifyZone(325.1, 300, 25)).toBe("RED_ZONE");
  });

  it("enforces radius and duration bounds in validateSessionConfigPayload", () => {
    expect(
      validateSessionConfigPayload({
        duration_sec: 600,
        zone_center_lat: 20.355,
        zone_center_lon: 85.818,
        zone_radius_m: 450,
      }).ok,
    ).toBe(true);

    expect(validateSessionConfigPayload({ zone_radius_m: 50 }).ok).toBe(false);
    expect(validateSessionConfigPayload({ zone_radius_m: 5000 }).ok).toBe(false);
    expect(validateSessionConfigPayload({ duration_sec: 60 }).ok).toBe(false);
    expect(validateSessionConfigPayload({ zone_center_lat: 20.355 }).ok).toBe(false);
    expect(validateSessionConfigPayload({}).ok).toBe(false);
  });

  it("places search circle center within 15m of averaged GPS and scales compromised timer by distance", () => {
    const avg = averageCoordinates([
      { lat: 20.3555, lon: 85.8189 },
      { lat: 20.3556, lon: 85.819 },
    ])!;
    expect(avg.lat).toBeCloseTo(20.35555, 5);

    for (let i = 0; i < 20; i++) {
      const pt = randomPointInCircle(avg.lat, avg.lon, 15);
      const dist = haversineDistanceMeters(avg.lat, avg.lon, pt.lat, pt.lon);
      expect(dist).toBeLessThanOrEqual(15.5);
    }

    // Equation: clamp(30 + floor(d / 10), 30, 120) seconds
    expect(computeCompromisedDurationMs(0)).toBe(30_000);
    expect(computeCompromisedDurationMs(100)).toBe(40_000);
    expect(computeCompromisedDurationMs(305)).toBe(60_000);
    expect(computeCompromisedDurationMs(2000)).toBe(120_000);

    expect(validateCatchPayload({ target_player_id: "p_1234", pin: "4829" }).ok).toBe(true);
    expect(validateCatchPayload({ target_player_id: "p_1234", pin: "12a4" }).ok).toBe(false);
  });
});
