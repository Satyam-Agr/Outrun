import { bearingDegrees, haversineMeters } from "../lib/geo";
import type { SessionPlayerView } from "../lib/protocol";
import { fmtClock, fmtMeters } from "../lib/time";
import type { RunsState } from "./types";

export type Screen =
  | "landing"
  | "home"
  | "gps-check"
  | "lobby"
  | "game"
  | "results"
  | "terminal";

export type Team = "neutral" | "hunter" | "runner" | "spectator";

export type Personal =
  | "runner-hiding"
  | "hunter-waiting"
  | "sampling"
  | "in-circle"
  | "exposed"
  | "cold"
  | "hunting"
  | "detained"
  | "infected"
  | "spectator";

export type Zone = "play" | "yellow" | "red";

export type Frame =
  | "detained"
  | "infected"
  | "red"
  | "exposed"
  | "yellow"
  | "sampling"
  | "cold"
  | "spectator"
  | "team";

export interface Visual {
  team: Team;
  phase: "hiding" | "seeking";
  personal: Personal;
  zone: Zone;
  frame: Frame;
  conn: "live" | "reconnecting";
}

export type StripTone =
  | "runner"
  | "hunter"
  | "caution"
  | "hazard"
  | "cold"
  | "spectator"
  | "detained"
  | "neutral";

export interface HudStrip {
  kind: "conn" | "zone" | "personal";
  tone: StripTone;
  striped?: boolean;
  label: string;
  value: string;
  progress?: number; // 0..1
  arrowDeg?: number | null;
  largeValue?: boolean;
  infectionProgress?: number; // 0..1 for Ash->Flare gradient
}

export const FRAME_ORDER: Frame[] = [
  "detained",
  "infected",
  "red",
  "exposed",
  "yellow",
  "sampling",
  "cold",
  "spectator",
  "team",
];

export function getMyMember(state: RunsState): SessionPlayerView | null {
  if (!state.player || !state.session) return null;
  return (
    state.session.players.find(
      (p) => p.player_id === state.player!.player_id,
    ) ?? null
  );
}

export function deriveScreen(state: RunsState): Screen {
  if (state.outcome) {
    return state.outcome.kind === "match" ? "results" : "terminal";
  }
  if (!state.player) return "landing";
  if (state.intent) return "gps-check";
  if (!state.session) return "home";
  return state.session.state === "IN_GAME" ? "game" : "lobby";
}

function isActiveMember(me: SessionPlayerView | null): boolean {
  if (!me) return false;
  return me.status === "active" || me.status === "disconnected";
}

export function deriveVisual(
  state: RunsState,
  nowMs: number = Date.now(),
): Visual {
  const sess = state.session;
  const me = getMyMember(state);

  if (!sess || sess.state !== "IN_GAME") {
    return {
      team: me?.role ?? "neutral",
      phase: "hiding",
      personal: "runner-hiding",
      zone: "play",
      frame: "team",
      conn: "live",
    };
  }

  const phase: "hiding" | "seeking" =
    sess.sub_phase === "HIDING" ? "hiding" : "seeking";
  const infection = sess.catch_mode === "infection";

  let personal: Personal;
  if (me?.status === "detained") {
    personal = infection ? "infected" : "detained";
  } else if (me?.status === "spectator") {
    personal = "spectator";
  } else if (me?.role === "hunter") {
    personal = phase === "hiding" ? "hunter-waiting" : "hunting";
  } else if (phase === "hiding") {
    personal = "runner-hiding";
  } else {
    const visMap: Record<string, Personal> = {
      SAMPLING: "sampling",
      IN_CIRCLE: "in-circle",
      COMPROMISED: "exposed",
      COLD: "cold",
      HIDDEN: "runner-hiding",
    };
    personal = visMap[me?.runner_vis_state ?? "HIDDEN"] ?? "runner-hiding";
  }

  const zoneMap: Record<string, Zone> = {
    PLAY_ZONE: "play",
    YELLOW_ZONE: "yellow",
    RED_ZONE: "red",
  };
  const zone: Zone = isActiveMember(me)
    ? (zoneMap[state.zoneLocal.zone_status] ?? "play")
    : "play";

  const team: Team =
    personal === "spectator"
      ? "spectator"
      : (me?.role ?? "neutral");

  const flags: Record<Frame, boolean> = {
    detained: personal === "detained",
    infected: personal === "infected",
    red: zone === "red",
    exposed: personal === "exposed",
    yellow: zone === "yellow",
    sampling: personal === "sampling",
    cold: personal === "cold",
    spectator: personal === "spectator",
    team: true,
  };

  const frame = FRAME_ORDER.find((f) => flags[f]) ?? "team";

  const wsDegraded =
    state.conn.ws !== "live" &&
    state.conn.wsDownSinceMs !== null &&
    nowMs - state.conn.wsDownSinceMs >= 3000;

  return {
    team,
    phase,
    personal,
    zone,
    frame,
    conn: wsDegraded ? "reconnecting" : "live",
  };
}

export function deriveStrips(
  state: RunsState,
  visual: Visual,
  nowMs: number = Date.now(),
): HudStrip[] {
  const strips: HudStrip[] = [];
  const sess = state.session;
  const me = getMyMember(state);
  if (!sess || sess.state !== "IN_GAME") return strips;

  // 1. Connection strip (or GPS failure > 10s)
  if (visual.conn === "reconnecting") {
    strips.push({
      kind: "conn",
      tone: "neutral",
      label: "Reconnecting",
      value: "",
    });
  } else if (
    state.conn.gps === "retry" &&
    state.conn.gpsRetrySinceMs !== null &&
    nowMs - state.conn.gpsRetrySinceMs >= 10_000
  ) {
    strips.push({
      kind: "conn",
      tone: "caution",
      label: "No GPS",
      value: "",
    });
  }

  // 2. Zone warning strip (yellow or red)
  if (visual.zone === "yellow" || visual.zone === "red") {
    const myLat = state.myFix?.lat ?? me?.lat ?? null;
    const myLon = state.myFix?.lon ?? me?.lon ?? null;
    const zLat = sess.zone.center_lat;
    const zLon = sess.zone.center_lon;
    let arrowDeg: number | null = null;
    let distFromBoundary = 0;

    if (myLat !== null && myLon !== null && zLat !== null && zLon !== null) {
      arrowDeg = bearingDegrees(myLat, myLon, zLat, zLon);
      const distCenter =
        state.zoneLocal.distance_m ?? haversineMeters(myLat, myLon, zLat, zLon);
      distFromBoundary = Math.max(0, Math.round(distCenter - sess.zone.radius_m));
    }

    if (visual.zone === "yellow") {
      strips.push({
        kind: "zone",
        tone: "caution",
        striped: true,
        label: "Outside zone",
        value: fmtMeters(distFromBoundary),
        arrowDeg,
      });
    } else {
      const timeoutMs = state.zoneLocal.red_zone_timeout_ms || sess.red_zone_timeout_ms || 30_000;
      const enteredMs = state.zoneLocal.red_zone_entered_at_ms ?? nowMs;
      const remMs = Math.max(0, enteredMs + timeoutMs - nowMs);
      strips.push({
        kind: "zone",
        tone: "hazard",
        striped: true,
        label: "Return now",
        value: fmtClock(remMs / 1000),
        progress: Math.min(1, Math.max(0, remMs / timeoutMs)),
        arrowDeg,
        largeValue: true,
      });
    }
  }

  // 3. Personal state strip
  switch (visual.personal) {
    case "runner-hiding": {
      const totalMs = (sess.hide_time_sec || 120) * 1000;
      const remMs = sess.hide_ends_at_ms
        ? Math.max(0, sess.hide_ends_at_ms - nowMs)
        : 0;
      strips.push({
        kind: "personal",
        tone: "runner",
        label: "Hide",
        value: fmtClock(remMs / 1000),
        progress: totalMs > 0 ? Math.min(1, remMs / totalMs) : 0,
      });
      break;
    }

    case "hunter-waiting": {
      const totalMs = (sess.hide_time_sec || 120) * 1000;
      const remMs = sess.hide_ends_at_ms
        ? Math.max(0, sess.hide_ends_at_ms - nowMs)
        : 0;
      strips.push({
        kind: "personal",
        tone: "hunter",
        label: "Runners hiding",
        value: fmtClock(remMs / 1000),
        progress: totalMs > 0 ? Math.min(1, remMs / totalMs) : 0,
      });
      break;
    }

    case "sampling": {
      const endMs = state.samplingEndsAtMs ?? nowMs + 5000;
      const remMs = Math.max(0, endMs - nowMs);
      strips.push({
        kind: "personal",
        tone: "caution",
        label: "Hold still",
        value: String(Math.max(1, Math.ceil(remMs / 1000))),
        progress: Math.min(1, Math.max(0, 1 - remMs / 5000)),
      });
      break;
    }

    case "in-circle": {
      const radiusM = me?.circle_radius_m || 20;
      const myLat = state.myFix?.lat ?? me?.lat ?? null;
      const myLon = state.myFix?.lon ?? me?.lon ?? null;
      let toEdge = radiusM;
      if (
        myLat !== null &&
        myLon !== null &&
        me?.circle_lat != null &&
        me?.circle_lon != null
      ) {
        const d = haversineMeters(myLat, myLon, me.circle_lat, me.circle_lon);
        toEdge = Math.max(0, Math.round(radiusM - d));
      }
      const nearEdge = toEdge < 5;
      strips.push({
        kind: "personal",
        tone: nearEdge ? "caution" : "runner",
        label: nearEdge ? "Edge" : "In circle",
        value: `${toEdge} m to edge`,
        progress: Math.min(1, Math.max(0, toEdge / radiusM)),
      });
      break;
    }

    case "exposed": {
      const remMs = me?.compromised_until_ms
        ? Math.max(0, me.compromised_until_ms - nowMs)
        : 0;
      strips.push({
        kind: "personal",
        tone: "hunter",
        label: "Exposed",
        value: fmtClock(remMs / 1000),
      });
      break;
    }

    case "cold": {
      const remMs = me?.cold_until_ms
        ? Math.max(0, me.cold_until_ms - nowMs)
        : 0;
      strips.push({
        kind: "personal",
        tone: "cold",
        label: "Cold",
        value: fmtClock(remMs / 1000),
        progress: Math.min(1, Math.max(0, remMs / 40_000)),
      });
      break;
    }

    case "hunting": {
      const exposedRunners = sess.players
        .filter(
          (p) =>
            p.role === "runner" &&
            (p.status === "active" || p.status === "disconnected") &&
            p.runner_vis_state === "COMPROMISED",
        )
        .sort(
          (a, b) =>
            (b.compromised_until_ms ?? 0) - (a.compromised_until_ms ?? 0),
        );

      if (exposedRunners.length > 0) {
        const top = exposedRunners[0];
        const remMs = top.compromised_until_ms
          ? Math.max(0, top.compromised_until_ms - nowMs)
          : 0;
        strips.push({
          kind: "personal",
          tone: "hunter",
          label: "Exposed",
          value: `${top.name} ${fmtClock(remMs / 1000)}`,
        });
      } else {
        strips.push({
          kind: "personal",
          tone: "hunter",
          label: "Hunting",
          value: "",
        });
      }
      break;
    }

    case "detained": {
      const totalMs = 60_000;
      const remMs = me?.detained_until_ms
        ? Math.max(0, me.detained_until_ms - nowMs)
        : 0;
      strips.push({
        kind: "personal",
        tone: "detained",
        label: "Detained",
        value: fmtClock(remMs / 1000),
        progress: Math.min(1, Math.max(0, remMs / totalMs)),
      });
      break;
    }

    case "infected": {
      const totalMs = (sess.infection_detained_sec || 60) * 1000;
      const remMs = me?.detained_until_ms
        ? Math.max(0, me.detained_until_ms - nowMs)
        : 0;
      const progress = totalMs > 0 ? Math.min(1, Math.max(0, 1 - remMs / totalMs)) : 1;
      strips.push({
        kind: "personal",
        tone: "detained",
        label: "Infected",
        value: fmtClock(remMs / 1000),
        progress: 1 - progress,
        infectionProgress: progress,
      });
      break;
    }

    case "spectator": {
      const startMs = sess.started_at ? Date.parse(sess.started_at) : nowMs;
      const endMs = startMs + (sess.duration_sec || 900) * 1000;
      const remMs = Math.max(0, endMs - nowMs);
      strips.push({
        kind: "personal",
        tone: "spectator",
        label: "Spectating",
        value: fmtClock(remMs / 1000),
      });
      break;
    }
  }

  return strips;
}
