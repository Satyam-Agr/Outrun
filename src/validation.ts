import {
  MAX_DURATION_SEC,
  MAX_HIDE_TIME_SEC,
  MAX_INFECTION_DETAINED_SEC,
  MAX_ZONE_RADIUS_M,
  MIN_DURATION_SEC,
  MIN_HIDE_TIME_SEC,
  MIN_INFECTION_DETAINED_SEC,
  MIN_ZONE_RADIUS_M,
} from "./geo";
import type { CatchMode, LocationPayload, PlayerRole } from "./types";

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validatePlayerNamePayload(
  input: unknown,
): ValidationResult<{ name: string }> {
  if (!isRecord(input)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  if (typeof input.name !== "string") {
    return { ok: false, error: "name is required and must be a string" };
  }

  const trimmed = input.name.trim();
  if (trimmed.length < 1 || trimmed.length > 32) {
    return { ok: false, error: "name must be between 1 and 32 characters" };
  }

  return { ok: true, value: { name: trimmed } };
}

export interface SessionConfigPatch {
  duration_sec?: number;
  hide_time_sec?: number;
  infection_detained_sec?: number;
  catch_mode?: CatchMode;
  zone_center_lat?: number;
  zone_center_lon?: number;
  zone_radius_m?: number;
}

export function validateCatchPayload(
  input: unknown,
): ValidationResult<{ target_player_id: string; pin: string }> {
  if (!isRecord(input)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }
  if (typeof input.target_player_id !== "string" || !input.target_player_id.trim()) {
    return { ok: false, error: "target_player_id is required" };
  }
  if (typeof input.pin !== "string" || !/^\d{4}$/.test(input.pin.trim())) {
    return { ok: false, error: "pin must be a 4-digit numeric code" };
  }
  return {
    ok: true,
    value: {
      target_player_id: input.target_player_id.trim(),
      pin: input.pin.trim(),
    },
  };
}

export function validateSessionConfigPayload(
  input: unknown,
): ValidationResult<SessionConfigPatch> {
  if (!isRecord(input)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  const patch: SessionConfigPatch = {};

  if (input.duration_sec !== undefined) {
    if (
      typeof input.duration_sec !== "number" ||
      !Number.isFinite(input.duration_sec) ||
      input.duration_sec < MIN_DURATION_SEC ||
      input.duration_sec > MAX_DURATION_SEC
    ) {
      return {
        ok: false,
        error: `duration_sec must be between ${MIN_DURATION_SEC} and ${MAX_DURATION_SEC} seconds`,
      };
    }
    patch.duration_sec = Math.round(input.duration_sec);
  }

  if (input.hide_time_sec !== undefined) {
    if (
      typeof input.hide_time_sec !== "number" ||
      !Number.isFinite(input.hide_time_sec) ||
      input.hide_time_sec < MIN_HIDE_TIME_SEC ||
      input.hide_time_sec > MAX_HIDE_TIME_SEC
    ) {
      return {
        ok: false,
        error: `hide_time_sec must be between ${MIN_HIDE_TIME_SEC} and ${MAX_HIDE_TIME_SEC} seconds`,
      };
    }
    patch.hide_time_sec = Math.round(input.hide_time_sec);
  }

  if (input.infection_detained_sec !== undefined) {
    if (
      typeof input.infection_detained_sec !== "number" ||
      !Number.isFinite(input.infection_detained_sec) ||
      input.infection_detained_sec < MIN_INFECTION_DETAINED_SEC ||
      input.infection_detained_sec > MAX_INFECTION_DETAINED_SEC
    ) {
      return {
        ok: false,
        error: `infection_detained_sec must be between ${MIN_INFECTION_DETAINED_SEC} and ${MAX_INFECTION_DETAINED_SEC} seconds`,
      };
    }
    patch.infection_detained_sec = Math.round(input.infection_detained_sec);
  }

  if (input.catch_mode !== undefined) {
    if (input.catch_mode !== "elimination" && input.catch_mode !== "infection") {
      return {
        ok: false,
        error: "catch_mode must be 'elimination' or 'infection'",
      };
    }
    patch.catch_mode = input.catch_mode;
  }

  const hasLat = input.zone_center_lat !== undefined;
  const hasLon = input.zone_center_lon !== undefined;
  if (hasLat !== hasLon) {
    return {
      ok: false,
      error: "zone_center_lat and zone_center_lon must be provided together",
    };
  }
  if (hasLat && hasLon) {
    if (
      typeof input.zone_center_lat !== "number" ||
      !Number.isFinite(input.zone_center_lat) ||
      input.zone_center_lat < -90 ||
      input.zone_center_lat > 90
    ) {
      return { ok: false, error: "zone_center_lat must be between -90 and 90" };
    }
    if (
      typeof input.zone_center_lon !== "number" ||
      !Number.isFinite(input.zone_center_lon) ||
      input.zone_center_lon < -180 ||
      input.zone_center_lon > 180
    ) {
      return { ok: false, error: "zone_center_lon must be between -180 and 180" };
    }
    patch.zone_center_lat = input.zone_center_lat;
    patch.zone_center_lon = input.zone_center_lon;
  }

  if (input.zone_radius_m !== undefined) {
    if (
      typeof input.zone_radius_m !== "number" ||
      !Number.isFinite(input.zone_radius_m) ||
      input.zone_radius_m < MIN_ZONE_RADIUS_M ||
      input.zone_radius_m > MAX_ZONE_RADIUS_M
    ) {
      return {
        ok: false,
        error: `zone_radius_m must be between ${MIN_ZONE_RADIUS_M} and ${MAX_ZONE_RADIUS_M} meters`,
      };
    }
    patch.zone_radius_m = Math.round(input.zone_radius_m);
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: "At least one config field must be provided" };
  }

  return { ok: true, value: patch };
}

export function validateRolePayload(
  input: unknown,
): ValidationResult<{ role: PlayerRole }> {
  if (!isRecord(input)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  if (input.role !== "hunter" && input.role !== "runner") {
    return { ok: false, error: "role must be 'hunter' or 'runner'" };
  }

  return { ok: true, value: { role: input.role } };
}

export function normalizeSessionCode(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (cleaned.length < 4 || cleaned.length > 16) {
    return null;
  }
  return cleaned;
}

export function validateLocationPayload(
  input: unknown,
  fallbackIso: string,
): ValidationResult<LocationPayload> {
  if (!isRecord(input)) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  const { lat, lon, accuracy_m, battery, timestamp } = input;

  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: "lat must be a finite number between -90 and 90" };
  }

  if (typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { ok: false, error: "lon must be a finite number between -180 and 180" };
  }

  let normalizedAccuracy: number | null = null;
  if (accuracy_m !== undefined && accuracy_m !== null) {
    if (
      typeof accuracy_m !== "number" ||
      !Number.isFinite(accuracy_m) ||
      accuracy_m < 0
    ) {
      return {
        ok: false,
        error: "accuracy_m must be a non-negative finite number",
      };
    }
    normalizedAccuracy = accuracy_m;
  }

  let normalizedBattery: number | null = null;
  if (battery !== undefined && battery !== null) {
    if (
      typeof battery !== "number" ||
      !Number.isFinite(battery) ||
      battery < 0 ||
      battery > 100
    ) {
      return {
        ok: false,
        error: "battery must be a finite number between 0 and 100",
      };
    }
    normalizedBattery = battery;
  }

  let normalizedTimestamp = fallbackIso;
  if (timestamp !== undefined && timestamp !== null) {
    if (typeof timestamp !== "string") {
      return { ok: false, error: "timestamp must be an ISO8601 string" };
    }
    const parsedMs = Date.parse(timestamp);
    if (Number.isNaN(parsedMs)) {
      return { ok: false, error: "timestamp must be a valid ISO8601 date string" };
    }
    normalizedTimestamp = new Date(parsedMs).toISOString();
  }

  return {
    ok: true,
    value: {
      lat,
      lon,
      accuracy_m: normalizedAccuracy,
      battery: normalizedBattery,
      timestamp: normalizedTimestamp,
    },
  };
}
