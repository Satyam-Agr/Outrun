import { describe, expect, it } from "vitest";
import type { SessionPlayerView, SessionSnapshot } from "../src/lib/protocol";
import { applyWsMessage } from "../src/store/reducer";
import { INITIAL_ZONE_LOCAL, type RunsState } from "../src/store/types";

function makePlayer(overrides: Partial<SessionPlayerView> = {}): SessionPlayerView {
  return {
    session_id: "K7Q2MX",
    player_id: "p_me",
    name: "Quiet Fox",
    role: "runner",
    status: "active",
    zone_status: "PLAY_ZONE",
    red_zone_entered_at_ms: null,
    runner_vis_state: "IN_CIRCLE",
    circle_lat: 20.3555,
    circle_lon: 85.8189,
    circle_radius_m: 20,
    compromised_until_ms: null,
    cold_until_ms: null,
    last_known_lat: null,
    last_known_lon: null,
    detained_until_ms: null,
    caught_lat: null,
    caught_lon: null,
    catch_pin: "4829",
    lat: 20.3555,
    lon: 85.8189,
    accuracy_m: 5,
    battery: 90,
    recorded_at: "2026-12-13T10:00:00Z",
    last_seen_ms: 1_000_000,
    ...overrides,
  };
}

function makeSession(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    session_id: "K7Q2MX",
    host_player_id: "p_host",
    state: "IN_GAME",
    game_mode: "hide_and_seek",
    catch_mode: "elimination",
    hide_time_sec: 120,
    infection_detained_sec: 60,
    sub_phase: "SEEKING",
    hide_ends_at_ms: 1_000_000,
    duration_sec: 900,
    zone: { center_lat: 20.3555, center_lon: 85.8189, radius_m: 300, yellow_zone_m: 25 },
    created_at: "2026-12-13T09:58:00Z",
    started_at: "2026-12-13T10:00:00Z",
    players: [
      makePlayer({ player_id: "p_host", name: "Rex", role: "hunter" }),
      makePlayer({ player_id: "p_me", name: "Quiet Fox", role: "runner" }),
    ],
    headcount: { hunters: 1, runners: 1 },
    timeout_ms: 30_000,
    dc_headcount_grace_ms: 30_000,
    red_zone_timeout_ms: 30_000,
    hunter_pulse_ms: 15_000,
    ...overrides,
  };
}

function baseState(overrides: Partial<RunsState> = {}): RunsState {
  return {
    player: { player_id: "p_me", player_token: "tok", name: "Quiet Fox" },
    intent: null,
    session: makeSession(),
    myFix: null,
    zoneLocal: { ...INITIAL_ZONE_LOCAL },
    samplingEndsAtMs: null,
    hunterPulse: { pins: [{ player_id: "p_host", name: "Rex", lat: 20.355, lon: 85.819, accuracy_m: 5, last_seen_ms: 1 }], receivedAtMs: 1, pulseMs: 15_000 },
    trails: { p_me: [[85.8189, 20.3555]] },
    caughtMarkers: {},
    caughtByName: null,
    eventLog: [],
    toasts: [],
    moment: null,
    conn: { ws: "live", wsDownSinceMs: null, gps: "ok", gpsRetrySinceMs: null, gpsIntervalMs: 2000 },
    outcome: null,
    prefs: { haptics: true, trails: true },
    errorBanner: null,
    ...overrides,
  };
}

describe("applyWsMessage reducer", () => {
  it("strips pins and triggers caught-self moment in elimination", () => {
    const patch = applyWsMessage(
      baseState(),
      {
        type: "player_caught",
        session_id: "K7Q2MX",
        catcher_id: "p_host",
        catcher_name: "Rex",
        target_id: "p_me",
        target_name: "Quiet Fox",
        catch_mode: "elimination",
        caught_lat: 20.3555,
        caught_lon: 85.8189,
        detained_until_ms: 2_000_000,
      },
      1_500_000,
    );
    expect(patch.trails).toEqual({});
    expect(patch.hunterPulse).toBeNull();
    expect(patch.caughtMarkers).toEqual({});
    expect(patch.caughtByName).toBe("Rex");
    expect(patch.moment?.kind).toBe("caught-self");
    const me = patch.session?.players.find((p) => p.player_id === "p_me");
    expect(me?.status).toBe("detained");
    expect(me?.role).toBe("runner");
  });

  it("flips role to hunter when caught in infection mode", () => {
    const patch = applyWsMessage(
      baseState({ session: makeSession({ catch_mode: "infection" }) }),
      {
        type: "player_caught",
        session_id: "K7Q2MX",
        catcher_id: "p_host",
        catcher_name: "Rex",
        target_id: "p_me",
        target_name: "Quiet Fox",
        catch_mode: "infection",
        caught_lat: 20.3555,
        caught_lon: 85.8189,
        detained_until_ms: 2_000_000,
      },
      1_500_000,
    );
    const me = patch.session?.players.find((p) => p.player_id === "p_me");
    expect(me?.status).toBe("detained");
    expect(me?.role).toBe("hunter");
  });

  it("promotes detained player on player_status_changed", () => {
    const patch = applyWsMessage(baseState(), {
      type: "player_status_changed",
      session_id: "K7Q2MX",
      player_id: "p_me",
      status: "spectator",
    });
    expect(patch.moment?.kind).toBe("spectator-unlocked");
    expect(patch.session?.players.find((p) => p.player_id === "p_me")?.status).toBe("spectator");
  });

  it("routes self disqualification to terminal outcome and preserves snapshot", () => {
    const state = baseState();
    const patch = applyWsMessage(state, {
      type: "player_disqualified",
      session_id: "K7Q2MX",
      player_id: "p_me",
      reason: "Stayed in Red Zone — disqualified!",
    });
    expect(patch.outcome?.kind).toBe("disqualified");
    expect(patch.outcome?.reason).toBe("Stayed in Red Zone. disqualified.");
    expect(patch.session).toBeNull();
  });

  it("routes match_ended to results outcome", () => {
    const patch = applyWsMessage(baseState(), {
      type: "match_ended",
      session_id: "K7Q2MX",
      winner: "hunters",
      reason: "All runners caught!",
    });
    expect(patch.outcome?.kind).toBe("match");
    expect(patch.outcome?.winner).toBe("hunters");
    expect(patch.outcome?.reason).toBe("All runners caught.");
    expect(patch.session).toBeNull();
  });

  it("preserves active runner catch_pin when session_updated omits it, and drops it when detained", () => {
    const state = baseState();
    const updatedWithoutPin = makeSession({
      sub_phase: "SEEKING",
      players: [
        makePlayer({ player_id: "p_host", role: "hunter", catch_pin: null }),
        makePlayer({ player_id: "p_me", role: "runner", catch_pin: undefined }),
      ],
    });
    const patchSeeking = applyWsMessage(state, {
      type: "session_updated",
      session: updatedWithoutPin,
    });
    expect(
      patchSeeking.session?.players.find((p) => p.player_id === "p_me")?.catch_pin,
    ).toBe("4829");

    const updatedDetained = makeSession({
      sub_phase: "SEEKING",
      players: [
        makePlayer({ player_id: "p_host", role: "hunter", catch_pin: null }),
        makePlayer({ player_id: "p_me", role: "runner", status: "detained", catch_pin: undefined }),
      ],
    });
    const patchDetained = applyWsMessage(state, {
      type: "session_updated",
      session: updatedDetained,
    });
    expect(
      patchDetained.session?.players.find((p) => p.player_id === "p_me")?.catch_pin,
    ).toBeUndefined();
  });

  it("clears cached runner lat/lon and trail on hunter screen when hot trail cools down", () => {
    const hunterState = baseState({
      player: { player_id: "p_host", player_token: "tok_h", name: "Rex" },
      trails: {
        p_me: [
          [85.8189, 20.3555],
          [85.8191, 20.3557],
        ],
      },
      session: makeSession({
        players: [
          makePlayer({ player_id: "p_host", name: "Rex", role: "hunter", catch_pin: null }),
          makePlayer({
            player_id: "p_me",
            name: "Quiet Fox",
            role: "runner",
            runner_vis_state: "COMPROMISED",
            lat: 20.3557,
            lon: 85.8191,
          }),
        ],
      }),
    });

    const patch = applyWsMessage(hunterState, {
      type: "runner_vis_update",
      player_id: "p_me",
      name: "Quiet Fox",
      vis_state: "COLD",
      circle_lat: null,
      circle_lon: null,
      circle_radius_m: 20,
      compromised_until_ms: null,
      cold_until_ms: 1_900_000,
      last_known_lat: 20.3557,
      last_known_lon: 85.8191,
    });

    const runnerAfter = patch.session?.players.find((p) => p.player_id === "p_me");
    expect(runnerAfter?.runner_vis_state).toBe("COLD");
    expect(runnerAfter?.lat).toBeNull();
    expect(runnerAfter?.lon).toBeNull();
    expect(patch.trails?.p_me).toBeUndefined();
  });

  it("records disqualified marker coordinates for other disqualified players", () => {
    const state = baseState({
      session: makeSession({
        players: [
          makePlayer({ player_id: "p_host", name: "Rex", role: "hunter", catch_pin: null }),
          makePlayer({ player_id: "p_me", name: "Quiet Fox", role: "runner" }),
          makePlayer({
            player_id: "p_moth",
            name: "Neon Moth",
            role: "runner",
            lat: 20.359,
            lon: 85.821,
          }),
        ],
      }),
    });

    const patch = applyWsMessage(state, {
      type: "player_disqualified",
      session_id: "K7Q2MX",
      player_id: "p_moth",
      reason: "Disqualified: stayed in Red Zone past timeout",
      name: "Neon Moth",
      role: "runner",
      lat: 20.359,
      lon: 85.821,
    });

    expect(patch.caughtMarkers?.p_moth).toEqual({
      name: "Neon Moth",
      lat: 20.359,
      lon: 85.821,
      kind: "disqualified",
      role: "runner",
    });
    expect(
      patch.session?.players.find((p) => p.player_id === "p_moth")?.status,
    ).toBe("disqualified");
  });
});
