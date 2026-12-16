import { describe, expect, it } from "vitest";
import {
  computeDeadzoneTargetScreenCenter,
  DEFAULT_MAP_ZOOM,
  FOLLOW_DEADZONE_RADIUS_PX,
  isEnvFlagEnabled,
} from "../src/map/camera";

describe("map camera deadzone & config", () => {
  it("exposes a valid default zoom and deadzone radius", () => {
    expect(DEFAULT_MAP_ZOOM).toBe(17);
    expect(FOLLOW_DEADZONE_RADIUS_PX).toBeGreaterThan(0);
  });

  it("parses env flag values cleanly", () => {
    expect(isEnvFlagEnabled("true")).toBe(true);
    expect(isEnvFlagEnabled("TRUE")).toBe(true);
    expect(isEnvFlagEnabled(" 1 ")).toBe(true);
    expect(isEnvFlagEnabled("yes")).toBe(true);
    expect(isEnvFlagEnabled("on")).toBe(true);

    expect(isEnvFlagEnabled("false")).toBe(false);
    expect(isEnvFlagEnabled("0")).toBe(false);
    expect(isEnvFlagEnabled("")).toBe(false);
    expect(isEnvFlagEnabled(undefined)).toBe(false);
    expect(isEnvFlagEnabled(null)).toBe(false);
  });

  it("returns null while the player stays inside or on the deadzone circle", () => {
    const center = { x: 200, y: 400 };
    expect(computeDeadzoneTargetScreenCenter({ x: 200, y: 400 }, center, 40)).toBeNull();
    expect(computeDeadzoneTargetScreenCenter({ x: 225, y: 415 }, center, 40)).toBeNull();
    expect(computeDeadzoneTargetScreenCenter({ x: 240, y: 400 }, center, 40)).toBeNull();
  });

  it("shifts viewport center just enough to keep the player on the circle boundary", () => {
    const center = { x: 200, y: 400 };
    // Horizontal move: 65px right (25px outside 40px radius)
    const horiz = computeDeadzoneTargetScreenCenter({ x: 265, y: 400 }, center, 40);
    expect(horiz).toEqual({ x: 225, y: 400 });

    // Diagonal move: (300, 400) -> +60x, +80y => dist = 100, excess = 60
    const diag = computeDeadzoneTargetScreenCenter({ x: 260, y: 480 }, center, 40);
    expect(diag).not.toBeNull();
    expect(diag!.x).toBeCloseTo(236, 5);
    expect(diag!.y).toBeCloseTo(448, 5);

    // Distance from new center to player should equal radius (40px)
    const remainingDist = Math.hypot(260 - diag!.x, 480 - diag!.y);
    expect(remainingDist).toBeCloseTo(40, 5);
  });
});
