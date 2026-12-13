import { describe, expect, it } from "vitest";
import {
  normalizeSessionCode,
  validateLocationPayload,
  validatePlayerNamePayload,
  validateRolePayload,
} from "../src/validation";

describe("validatePlayerNamePayload", () => {
  it("accepts and trims valid callsigns", () => {
    expect(validatePlayerNamePayload({ name: "  Ghost01  " })).toEqual({
      ok: true,
      value: { name: "Ghost01" },
    });
  });

  it("rejects empty or overly long names", () => {
    expect(validatePlayerNamePayload({ name: "   " }).ok).toBe(false);
    expect(validatePlayerNamePayload({ name: "a".repeat(33) }).ok).toBe(false);
    expect(validatePlayerNamePayload({}).ok).toBe(false);
  });
});

describe("validateRolePayload & normalizeSessionCode", () => {
  it("validates hunter/runner roles only", () => {
    expect(validateRolePayload({ role: "hunter" })).toEqual({
      ok: true,
      value: { role: "hunter" },
    });
    expect(validateRolePayload({ role: "runner" })).toEqual({
      ok: true,
      value: { role: "runner" },
    });
    expect(validateRolePayload({ role: "spectator" }).ok).toBe(false);
  });

  it("normalizes valid session codes", () => {
    expect(normalizeSessionCode(" ab-12cd ")).toBe("AB-12CD");
    expect(normalizeSessionCode("a")).toBeNull();
  });
});

describe("validateLocationPayload", () => {
  const fallbackIso = "2026-12-13T00:00:00.000Z";

  it("accepts a full valid payload and ignores client-supplied device_id/player_id", () => {
    const result = validateLocationPayload(
      {
        device_id: "spoofed-id",
        player_id: "p_spoofed",
        lat: 20.3555,
        lon: 85.8189,
        accuracy_m: 6.2,
        battery: 85,
        timestamp: "2026-12-13T00:10:00Z",
      },
      fallbackIso,
    );

    expect(result).toEqual({
      ok: true,
      value: {
        lat: 20.3555,
        lon: 85.8189,
        accuracy_m: 6.2,
        battery: 85,
        timestamp: "2026-12-13T00:10:00.000Z",
      },
    });
  });

  it("rejects out-of-range coordinates, battery, accuracy, and bad timestamps", () => {
    expect(validateLocationPayload({ lat: 91, lon: 0 }, fallbackIso).ok).toBe(false);
    expect(validateLocationPayload({ lat: 0, lon: -181 }, fallbackIso).ok).toBe(false);
    expect(
      validateLocationPayload({ lat: 10, lon: 10, accuracy_m: -1 }, fallbackIso).ok,
    ).toBe(false);
    expect(
      validateLocationPayload({ lat: 10, lon: 10, battery: 120 }, fallbackIso).ok,
    ).toBe(false);
    expect(
      validateLocationPayload({ lat: 10, lon: 10, timestamp: "not-a-date" }, fallbackIso).ok,
    ).toBe(false);
  });
});
