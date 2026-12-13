import { describe, expect, it } from "vitest";
import type { SessionPlayerView, SessionSnapshot } from "../src/lib/protocol";
import { deriveScreen, deriveStrips, deriveVisual } from "../src/store/derive";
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
    runner_vis_state: "HIDDEN",
    circle_lat: null,
    circle_lon: null,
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
    hide_ends_at_ms: 1_060_000,
    duration_sec: 900,
    zone: {
      center_lat: 20.3555,
      center_lon: 85.8189,
      radius_m: 300,
      yellow_zone_m: 25,
    },
    created_at: "2026-12-13T09:58:00Z",
    started_at: "2026-12-13T10:00:00Z",
    players: [makePlayer()],
    headcount: { hunters: 1, runners: 2 },
    timeout_ms: 30_000,
    dc_headcount_grace_ms: 30_000,
    red_zone_timeout_ms: 30_000,
    hunter_pulse_ms: 15_000,
    ...overrides,
  };
}

function makeState(overrides: Partial<RunsState> = {}): RunsState {
  return {
    player: { player_id: "p_me", player_token: "tok", name: "Quiet Fox" },
    intent: null,
    session: makeSession(),
    myFix: { lat: 20.3555, lon: 85.8189, accuracy_m: 5 },
    zoneLocal: { ...INITIAL_ZONE_LOCAL },
    samplingEndsAtMs: null,
    hunterPulse: null,
    trails: {},
    caughtMarkers: {},
    caughtByName: null,
    eventLog: [],
    toasts: [],
    moment: null,
    conn: {
      ws: "live",
      wsDownSinceMs: null,
      gps: "ok",
      gpsRetrySinceMs: null,
      gpsIntervalMs: 2000,
    },
    outcome: null,
    prefs: { haptics: true, trails: true },
    errorBanner: null,
    ...overrides,
  };
}

describe("deriveScreen", () => {
  it("routes every top-level screen", () => {
    expect(deriveScreen(makeState({ player: null, session: null }))).toBe("landing");
    expect(deriveScreen(makeState({ session: null }))).toBe("home");
    expect(deriveScreen(makeState({ intent: { mode: "create" }, session: null }))).toBe("gps-check");
    expect(deriveScreen(makeState({ session: makeSession({ state: "WAITING_LOBBY" }) }))).toBe("lobby");
    expect(deriveScreen(makeState())).toBe("game");
    expect(
      deriveScreen(
        makeState({
          outcome: { kind: "match", winner: "hunters", reason: "Done", finalSnapshot: null },
        }),
      ),
    ).toBe("results");
    expect(
      deriveScreen(
        makeState({
          outcome: { kind: "disqualified", reason: "Out", finalSnapshot: null },
        }),
      ),
    ).toBe("terminal");
  });
});

describe("deriveVisual — all 14 in-game states and precedence", () => {
  const now = 1_000_000;

  it("maps runner HIDING and hunter HIDING", () => {
    const r = deriveVisual(
      makeState({
        session: makeSession({ sub_phase: "HIDING", players: [makePlayer({ role: "runner" })] }),
      }),
      now,
    );
    expect(r.personal).toBe("runner-hiding");
    expect(r.frame).toBe("team");
    expect(r.team).toBe("runner");

    const h = deriveVisual(
      makeState({
        session: makeSession({ sub_phase: "HIDING", players: [makePlayer({ role: "hunter" })] }),
      }),
      now,
    );
    expect(h.personal).toBe("hunter-waiting");
    expect(h.frame).toBe("team");
    expect(h.team).toBe("hunter");
  });

  it("maps runner visibility loop states", () => {
    for (const [vis, personal, frame] of [
      ["SAMPLING", "sampling", "sampling"],
      ["IN_CIRCLE", "in-circle", "team"],
      ["COMPROMISED", "exposed", "exposed"],
      ["COLD", "cold", "cold"],
    ] as const) {
      const v = deriveVisual(
        makeState({
          session: makeSession({
            sub_phase: "SEEKING",
            players: [makePlayer({ runner_vis_state: vis })],
          }),
        }),
        now,
      );
      expect(v.personal).toBe(personal);
      expect(v.frame).toBe(frame);
    }
  });

  it("maps detained (elimination), infected (infection), and spectator", () => {
    const det = deriveVisual(
      makeState({
        session: makeSession({
          catch_mode: "elimination",
          players: [makePlayer({ status: "detained" })],
        }),
      }),
      now,
    );
    expect(det.personal).toBe("detained");
    expect(det.frame).toBe("detained");

    const inf = deriveVisual(
      makeState({
        session: makeSession({
          catch_mode: "infection",
          players: [makePlayer({ role: "hunter", status: "detained" })],
        }),
      }),
      now,
    );
    expect(inf.personal).toBe("infected");
    expect(inf.frame).toBe("infected");

    const spec = deriveVisual(
      makeState({
        session: makeSession({
          players: [makePlayer({ status: "spectator" })],
        }),
      }),
      now,
    );
    expect(spec.personal).toBe("spectator");
    expect(spec.frame).toBe("spectator");
    expect(spec.team).toBe("spectator");
  });

  it("enforces frame precedence: detained > red > exposed > yellow", () => {
    // exposed + red -> red
    const exposedRed = deriveVisual(
      makeState({
        session: makeSession({
          players: [makePlayer({ runner_vis_state: "COMPROMISED" })],
        }),
        zoneLocal: { ...INITIAL_ZONE_LOCAL, zone_status: "RED_ZONE" },
      }),
      now,
    );
    expect(exposedRed.frame).toBe("red");

    // exposed + yellow -> exposed
    const exposedYellow = deriveVisual(
      makeState({
        session: makeSession({
          players: [makePlayer({ runner_vis_state: "COMPROMISED" })],
        }),
        zoneLocal: { ...INITIAL_ZONE_LOCAL, zone_status: "YELLOW_ZONE" },
      }),
      now,
    );
    expect(exposedYellow.frame).toBe("exposed");

    // detained + red -> detained (and zone is play since inactive)
    const detainedRed = deriveVisual(
      makeState({
        session: makeSession({
          players: [makePlayer({ status: "detained" })],
        }),
        zoneLocal: { ...INITIAL_ZONE_LOCAL, zone_status: "RED_ZONE" },
      }),
      now,
    );
    expect(detainedRed.frame).toBe("detained");
    expect(detainedRed.zone).toBe("play");
  });

  it("stacks at most 3 strips: conn + zone + personal", () => {
    const state = makeState({
      session: makeSession({
        players: [makePlayer({ runner_vis_state: "COMPROMISED", compromised_until_ms: now + 30_000 })],
      }),
      zoneLocal: {
        zone_status: "RED_ZONE",
        distance_m: 340,
        red_zone_entered_at_ms: now - 5_000,
        red_zone_timeout_ms: 30_000,
      },
      conn: {
        ws: "reconnecting",
        wsDownSinceMs: now - 4000,
        gps: "ok",
        gpsRetrySinceMs: null,
        gpsIntervalMs: 2000,
      },
    });
    const visual = deriveVisual(state, now);
    const strips = deriveStrips(state, visual, now);
    expect(strips.map((s) => s.kind)).toEqual(["conn", "zone", "personal"]);
    expect(strips[1].striped).toBe(true);
    expect(strips[1].label).toBe("Return now");
    expect(strips[2].label).toBe("Exposed");
  });
});
