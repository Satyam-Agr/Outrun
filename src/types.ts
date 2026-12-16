export interface Env {
  DB: D1Database;
  LOCATION_HUB: DurableObjectNamespace;
  ASSETS: Fetcher;
  API_TOKEN?: string;
  DEVICE_TIMEOUT_MS?: string;
  DC_HEADCOUNT_GRACE_MS?: string;
  RED_ZONE_TIMEOUT_MS?: string;
  DETAINED_DURATION_MS?: string;
  INFECTION_DETAINED_MS?: string;
  HUNTER_PULSE_MS?: string;
  SAMPLING_DURATION_MS?: string;
  COLD_COOLDOWN_MS?: string;
  COMPROMISED_MIN_SEC?: string;
}

export type SessionState = "WAITING_LOBBY" | "IN_GAME" | "ENDED";
export type GameMode = "hide_and_seek" | "tag";
export type CatchMode = "elimination" | "infection";
export type SubPhase = "HIDING" | "SEEKING";
export type PlayerRole = "hunter" | "runner";
export type MemberStatus =
  | "active"
  | "disconnected"
  | "left"
  | "disqualified"
  | "detained"
  | "spectator";
export type ZoneStatus = "PLAY_ZONE" | "YELLOW_ZONE" | "RED_ZONE";
export type RunnerVisState = "HIDDEN" | "SAMPLING" | "IN_CIRCLE" | "COMPROMISED" | "COLD";

export interface RoleHeadcount {
  hunters: number;
  runners: number;
}

export interface ZoneConfig {
  center_lat: number | null;
  center_lon: number | null;
  radius_m: number;
  yellow_zone_m: number;
}

export interface LocationPayload {
  lat: number;
  lon: number;
  accuracy_m: number | null;
  battery: number | null;
  timestamp: string;
}

export interface PlayerRecord {
  player_id: string;
  name: string;
  gps_verified: boolean;
  last_test_lat: number | null;
  last_test_lon: number | null;
  last_test_accuracy: number | null;
  last_test_at: string | null;
}

export interface SessionPlayerView {
  session_id: string;
  player_id: string;
  name: string;
  role: PlayerRole;
  status: MemberStatus;
  zone_status: ZoneStatus;
  red_zone_entered_at_ms: number | null;
  runner_vis_state: RunnerVisState;
  circle_lat: number | null;
  circle_lon: number | null;
  circle_radius_m: number;
  compromised_until_ms: number | null;
  cold_until_ms: number | null;
  last_known_lat: number | null;
  last_known_lon: number | null;
  detained_until_ms: number | null;
  caught_lat: number | null;
  caught_lon: number | null;
  catch_pin?: string | null; // ONLY populated for the owning runner's own view
  lat: number | null;
  lon: number | null;
  accuracy_m: number | null;
  battery: number | null;
  recorded_at: string | null;
  last_seen_ms: number;
}

export interface SessionSnapshot {
  session_id: string;
  host_player_id: string;
  state: SessionState;
  game_mode: GameMode;
  catch_mode: CatchMode;
  hide_time_sec: number;
  infection_detained_sec: number;
  sub_phase: SubPhase;
  hide_ends_at_ms: number | null;
  duration_sec: number;
  zone: ZoneConfig;
  created_at: string;
  started_at: string | null;
  players: SessionPlayerView[];
  headcount: RoleHeadcount;
  timeout_ms: number;
  dc_headcount_grace_ms: number;
  red_zone_timeout_ms: number;
  hunter_pulse_ms: number;
}

export interface DashboardSessionSummary {
  session_id: string;
  host_player_id: string;
  state: SessionState;
  game_mode: GameMode;
  catch_mode: CatchMode;
  sub_phase: SubPhase;
  duration_sec: number;
  zone: ZoneConfig;
  created_at: string;
  started_at: string | null;
  players: SessionPlayerView[];
}

export interface DashboardDevicePin {
  key: string; // `${session_id}:${player_id}`
  session_id: string;
  session_state: SessionState;
  player_id: string;
  name: string;
  role: PlayerRole;
  status: MemberStatus;
  lat: number;
  lon: number;
  accuracy_m: number | null;
  battery: number | null;
  recorded_at: string;
  last_seen_ms: number;
}

export interface LocationHistoryPoint {
  id: number;
  session_id: string;
  player_id: string;
  lat: number;
  lon: number;
  accuracy_m: number | null;
  battery: number | null;
  recorded_at: string;
  received_at: string;
}

export interface HunterPulsePin {
  player_id: string;
  name: string;
  lat: number;
  lon: number;
  accuracy_m: number | null;
  last_seen_ms: number;
}

export type SessionWsMessage =
  | { type: "session_snapshot"; session: SessionSnapshot }
  | { type: "session_updated"; session: SessionSnapshot }
  | {
      type: "zone_preview";
      lat: number;
      lon: number;
      r: number;
    }
  | {
      type: "zone_updated";
      lat: number | null;
      lon: number | null;
      r: number;
      y: number;
      d: number;
      h?: number;
      cm?: CatchMode;
      id_sec?: number;
    }
  | { type: "location_update"; player: SessionPlayerView }
  | { type: "hunter_pulse"; hunters: HunterPulsePin[]; pulse_ms: number }
  | {
      type: "runner_vis_update";
      player_id: string;
      name: string;
      vis_state: RunnerVisState;
      circle_lat: number | null;
      circle_lon: number | null;
      circle_radius_m: number;
      compromised_until_ms: number | null;
      cold_until_ms: number | null;
      sampling_ends_at_ms?: number | null;
      last_known_lat: number | null;
      last_known_lon: number | null;
    }
  | { type: "poll_interval"; interval_ms: number; reason: string }
  | {
      type: "game_event";
      event_type: string;
      message: string;
      severity?: "crucial" | "update";
      timestamp: string;
    }
  | { type: "player_disconnected"; session_id: string; player_id: string }
  | { type: "player_left"; session_id: string; player_id: string }
  | {
      type: "player_disqualified";
      session_id: string;
      player_id: string;
      reason: string;
      name?: string;
      role?: PlayerRole;
      lat?: number | null;
      lon?: number | null;
    }
  | { type: "headcount_update"; hunters: number; runners: number }
  | {
      type: "player_caught";
      session_id: string;
      catcher_id: string;
      catcher_name: string;
      target_id: string;
      target_name: string;
      catch_mode: CatchMode;
      caught_lat: number | null;
      caught_lon: number | null;
      detained_until_ms: number | null;
    }
  | {
      type: "player_status_changed";
      session_id: string;
      player_id: string;
      status: MemberStatus;
    }
  | {
      type: "match_ended";
      session_id: string;
      winner: "hunters" | "runners" | "none";
      reason: string;
    }
  | { type: "session_ended"; session_id: string; reason: string }
  | { type: "pong" };

export type DashboardWsMessage =
  | {
      type: "dashboard_snapshot";
      sessions: DashboardSessionSummary[];
      devices: DashboardDevicePin[];
      timeout_ms: number;
    }
  | { type: "session_changed"; session: DashboardSessionSummary }
  | { type: "session_removed"; session_id: string }
  | { type: "device_update"; device: DashboardDevicePin }
  | {
      type: "device_status";
      key: string;
      session_id: string;
      player_id: string;
      status: MemberStatus;
    }
  | { type: "device_removed"; key: string; session_id: string; player_id: string }
  | { type: "pong" };

export type ClientWsMessage =
  | { type: "ping" }
  | { type: "zone_preview"; lat: number; lon: number; r: number };

export const DEFAULT_DEVICE_TIMEOUT_MS = 30_000;
export const DEFAULT_DC_HEADCOUNT_GRACE_MS = 30_000;
export const DEFAULT_RED_ZONE_TIMEOUT_MS = 30_000;
export const DEFAULT_DETAINED_DURATION_MS = 60_000;

export function getDetainedDurationMs(env: Env): number {
  const parsed = Number(env.DETAINED_DURATION_MS);
  if (Number.isFinite(parsed) && parsed >= 500) {
    return Math.floor(parsed);
  }
  return DEFAULT_DETAINED_DURATION_MS;
}

export function getInfectionDetainedDurationMs(
  env: Env,
  sessionInfectionDetainedSec: number,
): number {
  // Optional env override for fast automated tests; otherwise uses host-configured session setting
  const override = Number(env.INFECTION_DETAINED_MS);
  if (Number.isFinite(override) && override >= 500) {
    return Math.floor(override);
  }
  return Math.max(1_000, Math.floor(sessionInfectionDetainedSec) * 1_000);
}

export function getTimeoutMs(env: Env): number {
  const parsed = Number(env.DEVICE_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed >= 1_000) {
    return Math.floor(parsed);
  }
  return DEFAULT_DEVICE_TIMEOUT_MS;
}

export function getDcHeadcountGraceMs(env: Env): number {
  const parsed = Number(env.DC_HEADCOUNT_GRACE_MS);
  if (Number.isFinite(parsed) && parsed >= 500) {
    return Math.floor(parsed);
  }
  return DEFAULT_DC_HEADCOUNT_GRACE_MS;
}

export function isPlayerCountedInHeadcount(
  player: Pick<SessionPlayerView, "status" | "last_seen_ms">,
  nowMs: number,
  deviceTimeoutMs: number,
  dcGraceMs: number,
): boolean {
  if (player.status === "active") return true;
  if (player.status === "disconnected") {
    return nowMs - player.last_seen_ms < deviceTimeoutMs + dcGraceMs;
  }
  return false;
}

export function computeRoleHeadcount(
  players: Iterable<Pick<SessionPlayerView, "role" | "status" | "last_seen_ms">>,
  nowMs: number,
  deviceTimeoutMs: number,
  dcGraceMs: number,
): RoleHeadcount {
  let hunters = 0;
  let runners = 0;
  for (const p of players) {
    if (!isPlayerCountedInHeadcount(p, nowMs, deviceTimeoutMs, dcGraceMs)) continue;
    if (p.role === "hunter") hunters += 1;
    else if (p.role === "runner") runners += 1;
  }
  return { hunters, runners };
}

export function getRedZoneTimeoutMs(env: Env): number {
  const parsed = Number(env.RED_ZONE_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed >= 500) {
    return Math.floor(parsed);
  }
  return DEFAULT_RED_ZONE_TIMEOUT_MS;
}

export function getHunterPulseMs(env: Env): number {
  const parsed = Number(env.HUNTER_PULSE_MS);
  if (Number.isFinite(parsed) && parsed >= 500) {
    return Math.floor(parsed);
  }
  return 15_000;
}

export function getSamplingDurationMs(env: Env): number {
  const parsed = Number(env.SAMPLING_DURATION_MS);
  if (Number.isFinite(parsed) && parsed >= 400) {
    return Math.floor(parsed);
  }
  return 5_000;
}

export function getColdCooldownMs(env: Env): number {
  const parsed = Number(env.COLD_COOLDOWN_MS);
  if (Number.isFinite(parsed) && parsed >= 500) {
    return Math.floor(parsed);
  }
  return 40_000;
}

export function getCompromisedMinSec(env: Env): number {
  const parsed = Number(env.COMPROMISED_MIN_SEC);
  if (Number.isFinite(parsed) && parsed >= 1) {
    return Math.floor(parsed);
  }
  return 30;
}
