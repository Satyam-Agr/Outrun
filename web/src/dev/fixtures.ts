import type { SessionPlayerView, SessionSnapshot } from "../lib/protocol";
import { INITIAL_ZONE_LOCAL, type RunsState } from "../store/types";

const BASE_LAT = 20.3555;
const BASE_LON = 85.8189;

function player(overrides: Partial<SessionPlayerView> = {}): SessionPlayerView {
  return {
    session_id: "K7Q2MX",
    player_id: "p_me",
    name: "Quiet Fox",
    role: "runner",
    status: "active",
    zone_status: "PLAY_ZONE",
    red_zone_entered_at_ms: null,
    runner_vis_state: "IN_CIRCLE",
    circle_lat: BASE_LAT,
    circle_lon: BASE_LON,
    circle_radius_m: 20,
    compromised_until_ms: null,
    cold_until_ms: null,
    last_known_lat: null,
    last_known_lon: null,
    detained_until_ms: null,
    caught_lat: null,
    caught_lon: null,
    catch_pin: "4829",
    lat: BASE_LAT + 0.00004,
    lon: BASE_LON + 0.00004,
    accuracy_m: 5,
    battery: 88,
    recorded_at: new Date().toISOString(),
    last_seen_ms: Date.now(),
    ...overrides,
  };
}

function session(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  const now = Date.now();
  return {
    session_id: "K7Q2MX",
    host_player_id: "p_rex",
    state: "IN_GAME",
    game_mode: "hide_and_seek",
    catch_mode: "elimination",
    hide_time_sec: 120,
    infection_detained_sec: 60,
    sub_phase: "SEEKING",
    hide_ends_at_ms: now + 95_000,
    duration_sec: 900,
    zone: {
      center_lat: BASE_LAT,
      center_lon: BASE_LON,
      radius_m: 300,
      yellow_zone_m: 25,
    },
    created_at: new Date(now - 120_000).toISOString(),
    started_at: new Date(now - 180_000).toISOString(),
    players: [
      player({ player_id: "p_rex", name: "Rex", role: "hunter", lat: null, lon: null, catch_pin: null }),
      player({ player_id: "p_mia", name: "Mia", role: "hunter", lat: null, lon: null, catch_pin: null }),
      player({ player_id: "p_me", name: "Quiet Fox", role: "runner" }),
      player({ player_id: "p_moth", name: "Neon Moth", role: "runner", lat: BASE_LAT - 0.00045, lon: BASE_LON - 0.00035, circle_lat: null, circle_lon: null, catch_pin: null }),
    ],
    headcount: { hunters: 2, runners: 2 },
    timeout_ms: 30_000,
    dc_headcount_grace_ms: 30_000,
    red_zone_timeout_ms: 30_000,
    hunter_pulse_ms: 15_000,
    ...overrides,
  };
}

function baseState(overrides: Partial<RunsState> = {}): RunsState {
  return {
    player: { player_id: "p_me", player_token: "dev_tok", name: "Quiet Fox" },
    intent: null,
    session: session(),
    myFix: { lat: BASE_LAT + 0.00004, lon: BASE_LON + 0.00004, accuracy_m: 5 },
    zoneLocal: { ...INITIAL_ZONE_LOCAL },
    samplingEndsAtMs: null,
    hunterPulse: {
      pins: [
        { player_id: "p_rex", name: "Rex", lat: BASE_LAT + 0.00055, lon: BASE_LON - 0.00045, accuracy_m: 6, last_seen_ms: Date.now() },
        { player_id: "p_mia", name: "Mia", lat: BASE_LAT - 0.00035, lon: BASE_LON + 0.00055, accuracy_m: 6, last_seen_ms: Date.now() },
      ],
      receivedAtMs: Date.now() - 4000,
      pulseMs: 15_000,
    },
    trails: {},
    caughtMarkers: {
      p_zed: { name: "Zed", lat: BASE_LAT + 0.0003, lon: BASE_LON + 0.00045, kind: "caught", role: "runner" },
      p_coyote: { name: "Void Coyote", lat: BASE_LAT - 0.0005, lon: BASE_LON + 0.0002, kind: "disqualified", role: "runner" },
    },
    caughtByName: "Rex",
    eventLog: [
      { id: "e1", kind: "catch", actorId: "p_rex", actorName: "Rex", targetId: "p_me", targetName: "Quiet Fox", catchMode: "elimination", elapsedSec: 372 },
    ],
    toasts: [],
    moment: null,
    conn: { ws: "live", wsDownSinceMs: null, gps: "ok", gpsRetrySinceMs: null, gpsIntervalMs: 2000 },
    outcome: null,
    prefs: { haptics: true, trails: true },
    errorBanner: null,
    ...overrides,
  };
}

export interface BoardPreset {
  id: string;
  group: "Pre-game" | "In-game" | "End";
  label: string;
  build: () => RunsState;
}

export const BOARD_PRESETS: BoardPreset[] = [
  { id: "landing", group: "Pre-game", label: "Landing", build: () => baseState({ player: null, session: null }) },
  { id: "home", group: "Pre-game", label: "Home", build: () => baseState({ session: null }) },
  { id: "lobby-host", group: "Pre-game", label: "Lobby (host)", build: () => baseState({ player: { player_id: "p_rex", player_token: "t", name: "Rex" }, session: session({ state: "WAITING_LOBBY", started_at: null }) }) },
  { id: "lobby-guest", group: "Pre-game", label: "Lobby (guest)", build: () => baseState({ session: session({ state: "WAITING_LOBBY", started_at: null }) }) },

  { id: "1-runner-hiding", group: "In-game", label: "1. Runner hiding", build: () => baseState({ session: session({ sub_phase: "HIDING", hide_ends_at_ms: Date.now() + 102_000 }) }) },
  {
    id: "2-hunter-hiding",
    group: "In-game",
    label: "2. Hunter waiting",
    build: () =>
      baseState({
        player: { player_id: "p_rex", player_token: "t", name: "Rex" },
        myFix: { lat: BASE_LAT + 0.0008, lon: BASE_LON - 0.0006, accuracy_m: 5 },
        caughtMarkers: {},
        session: session({
          sub_phase: "HIDING",
          hide_ends_at_ms: Date.now() + 102_000,
          players: [
            player({ player_id: "p_rex", name: "Rex", role: "hunter", lat: BASE_LAT + 0.0008, lon: BASE_LON - 0.0006, catch_pin: null }),
            player({ player_id: "p_mia", name: "Mia", role: "hunter", lat: BASE_LAT - 0.0009, lon: BASE_LON + 0.001, catch_pin: null }),
            player({ player_id: "p_me", name: "Quiet Fox", role: "runner", lat: null, lon: null, circle_lat: null, circle_lon: null, catch_pin: null }),
          ],
        }),
      }),
  },
  { id: "3-sampling", group: "In-game", label: "3. Runner sampling", build: () => baseState({ samplingEndsAtMs: Date.now() + 4200, session: session({ players: [player({ player_id: "p_rex", name: "Rex", role: "hunter" }), player({ player_id: "p_me", runner_vis_state: "SAMPLING" })] }) }) },
  { id: "4-in-circle", group: "In-game", label: "4. Runner in circle", build: () => baseState() },
  { id: "5-exposed", group: "In-game", label: "5. Runner exposed", build: () => baseState({ session: session({ players: [player({ player_id: "p_rex", name: "Rex", role: "hunter", lat: BASE_LAT + 0.0012, lon: BASE_LON - 0.001, catch_pin: null }), player({ player_id: "p_me", runner_vis_state: "COMPROMISED", compromised_until_ms: Date.now() + 47_000 })] }) }) },
  { id: "6-cold", group: "In-game", label: "6. Runner cold", build: () => baseState({ session: session({ players: [player({ player_id: "p_rex", name: "Rex", role: "hunter" }), player({ player_id: "p_me", runner_vis_state: "COLD", cold_until_ms: Date.now() + 32_000 })] }) }) },
  {
    id: "7-hunting",
    group: "In-game",
    label: "7. Hunter seeking",
    build: () =>
      baseState({
        player: { player_id: "p_rex", player_token: "t", name: "Rex" },
        myFix: { lat: BASE_LAT, lon: BASE_LON, accuracy_m: 5 },
        hunterPulse: null,
        session: session({
          players: [
            player({ player_id: "p_rex", name: "Rex", role: "hunter", lat: BASE_LAT, lon: BASE_LON, catch_pin: null }),
            player({ player_id: "p_mia", name: "Mia", role: "hunter", lat: BASE_LAT - 0.00035, lon: BASE_LON + 0.0005, catch_pin: null }),
            player({ player_id: "p_me", name: "Quiet Fox", role: "runner", runner_vis_state: "COMPROMISED", compromised_until_ms: Date.now() + 41_000, lat: BASE_LAT + 0.00045, lon: BASE_LON - 0.00035, circle_lat: null, circle_lon: null, catch_pin: null }),
            player({ player_id: "p_hare", name: "Ghost Hare", role: "runner", runner_vis_state: "IN_CIRCLE", lat: null, lon: null, circle_lat: BASE_LAT + 0.00035, circle_lon: BASE_LON + 0.0005, catch_pin: null }),
            player({ player_id: "p_moth", name: "Neon Moth", role: "runner", runner_vis_state: "COLD", cold_until_ms: Date.now() + 28_000, lat: null, lon: null, circle_lat: null, circle_lon: null, last_known_lat: BASE_LAT - 0.00045, last_known_lon: BASE_LON - 0.0004, catch_pin: null }),
          ],
        }),
      }),
  },
  { id: "8-yellow", group: "In-game", label: "8. Yellow zone", build: () => baseState({ zoneLocal: { zone_status: "YELLOW_ZONE", distance_m: 312, red_zone_entered_at_ms: null, red_zone_timeout_ms: 30_000 } }) },
  { id: "9-red", group: "In-game", label: "9. Red zone", build: () => baseState({ zoneLocal: { zone_status: "RED_ZONE", distance_m: 342, red_zone_entered_at_ms: Date.now() - 6000, red_zone_timeout_ms: 30_000 } }) },
  { id: "10-detained", group: "In-game", label: "10. Detained (elim)", build: () => baseState({ session: session({ catch_mode: "elimination", players: [player({ player_id: "p_me", status: "detained", detained_until_ms: Date.now() + 42_000 })] }) }) },
  { id: "11-infected", group: "In-game", label: "11. Infected (detained)", build: () => baseState({ session: session({ catch_mode: "infection", infection_detained_sec: 60, players: [player({ player_id: "p_me", role: "hunter", status: "detained", detained_until_ms: Date.now() + 24_000 })] }) }) },
  { id: "12-spectator", group: "In-game", label: "12. Spectator", build: () => baseState({ session: session({ players: [player({ player_id: "p_rex", name: "Rex", role: "hunter" }), player({ player_id: "p_me", status: "spectator" }), player({ player_id: "p_moth", name: "Neon Moth", role: "runner", runner_vis_state: "IN_CIRCLE" })] }) }) },
  { id: "13-reconnecting", group: "In-game", label: "13. Reconnecting", build: () => baseState({ conn: { ws: "reconnecting", wsDownSinceMs: Date.now() - 5000, gps: "ok", gpsRetrySinceMs: null, gpsIntervalMs: 2000 } }) },
  { id: "14-gps-retry", group: "In-game", label: "14. GPS retrying", build: () => baseState({ conn: { ws: "live", wsDownSinceMs: null, gps: "retry", gpsRetrySinceMs: Date.now() - 12_000, gpsIntervalMs: 2000 } }) },

  { id: "results-hunters", group: "End", label: "Results (hunters)", build: () => baseState({ session: null, outcome: { kind: "match", winner: "hunters", reason: "Last runner caught", finalSnapshot: session() } }) },
  { id: "results-runners", group: "End", label: "Results (runners)", build: () => baseState({ session: null, outcome: { kind: "match", winner: "runners", reason: "Time expired", finalSnapshot: session() } }) },
  { id: "terminal-dq", group: "End", label: "Disqualified", build: () => baseState({ session: null, outcome: { kind: "disqualified", reason: "Out of zone for 30 s", finalSnapshot: session() } }) },
  { id: "terminal-closed", group: "End", label: "Lobby closed", build: () => baseState({ session: null, outcome: { kind: "closed", reason: "Host disbanded lobby", finalSnapshot: session() } }) },
];
