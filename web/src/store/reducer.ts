import { sanitizeMessage } from "../lib/events";
import type { SessionPlayerView, SessionSnapshot, SessionWsMessage } from "../lib/protocol";
import { INITIAL_ZONE_LOCAL, type RunsState, type ToastItem } from "./types";

/**
 * Preserve an active runner's private catch_pin across session snapshots/updates
 * if a subsequent payload omits it (e.g. an HTTP response or transition broadcast).
 */
export function mergePreservedRunnerPins(
  prevSession: SessionSnapshot | null,
  nextSession: SessionSnapshot | null,
): SessionSnapshot | null {
  if (!nextSession || !prevSession) return nextSession;
  if (nextSession.state !== "IN_GAME" || prevSession.state !== "IN_GAME") {
    return nextSession;
  }

  let changed = false;
  const players = nextSession.players.map((p) => {
    if (
      p.role === "runner" &&
      p.status !== "detained" &&
      p.status !== "spectator" &&
      p.status !== "disqualified" &&
      p.catch_pin == null
    ) {
      const prev = prevSession.players.find((pp) => pp.player_id === p.player_id);
      if (prev?.catch_pin) {
        changed = true;
        return { ...p, catch_pin: prev.catch_pin };
      }
    }
    return p;
  });

  return changed ? { ...nextSession, players } : nextSession;
}

const MAX_TRAIL_POINTS = 30;
const MAX_TOASTS = 2;

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}_${seq}`;
}

function appendTrail(
  trails: Record<string, [number, number][]>,
  playerId: string,
  lon: number,
  lat: number,
): Record<string, [number, number][]> {
  const prev = trails[playerId] ?? [];
  const last = prev[prev.length - 1];
  if (last && last[0] === lon && last[1] === lat) return trails;
  const next = [...prev, [lon, lat] as [number, number]];
  if (next.length > MAX_TRAIL_POINTS) {
    next.splice(0, next.length - MAX_TRAIL_POINTS);
  }
  return { ...trails, [playerId]: next };
}

function elapsedMatchSec(state: RunsState, nowMs: number): number {
  if (!state.session?.started_at) return 0;
  const startMs = Date.parse(state.session.started_at);
  if (!Number.isFinite(startMs)) return 0;
  return Math.max(0, Math.round((nowMs - startMs) / 1000));
}

function pushToast(
  existing: ToastItem[],
  toast: ToastItem,
): ToastItem[] {
  const next = [...existing, toast];
  return next.slice(-MAX_TOASTS);
}

export function applyWsMessage(
  state: RunsState,
  msg: SessionWsMessage,
  nowMs: number = Date.now(),
): Partial<RunsState> {
  const myId = state.player?.player_id ?? null;

  switch (msg.type) {
    case "session_snapshot":
    case "session_updated": {
      const prevSession = state.session;
      const nextSession = mergePreservedRunnerPins(prevSession, msg.session)!;

      if (nextSession.state === "ENDED") {
        return {
          session: null,
          hunterPulse: null,
          trails: {},
          caughtMarkers: {},
          samplingEndsAtMs: null,
          zoneLocal: { ...INITIAL_ZONE_LOCAL },
        };
      }

      const me = myId
        ? nextSession.players.find((p) => p.player_id === myId) ?? null
        : null;

      // Reset map collections when transitioning into IN_GAME
      const enteringGame =
        nextSession.state === "IN_GAME" && prevSession?.state !== "IN_GAME";

      let trails = enteringGame ? {} : { ...state.trails };
      let caughtMarkers = enteringGame ? {} : { ...state.caughtMarkers };
      let hunterPulse = enteringGame ? null : state.hunterPulse;

      if (me?.status === "detained") {
        // Anti-ghosting: strip everything client-side as well
        trails = {};
        caughtMarkers = {};
        hunterPulse = null;
      } else if (nextSession.state === "IN_GAME") {
        const viewerIsHunter =
          Boolean(me && me.role === "hunter" && me.status !== "spectator");
        for (const p of nextSession.players) {
          const isOut =
            p.status === "detained" ||
            p.status === "spectator" ||
            p.status === "disqualified";
          const hiddenFromHunter =
            viewerIsHunter &&
            p.role === "runner" &&
            p.runner_vis_state !== "COMPROMISED";
          if (hiddenFromHunter || isOut) {
            delete trails[p.player_id];
          } else if (p.lat != null && p.lon != null) {
            trails = appendTrail(trails, p.player_id, p.lon, p.lat);
          }

          if (p.caught_lat != null && p.caught_lon != null) {
            caughtMarkers[p.player_id] = {
              name: p.name,
              lat: p.caught_lat,
              lon: p.caught_lon,
              kind: "caught",
              role: p.role,
            };
          } else if (
            p.status === "disqualified" &&
            p.lat != null &&
            p.lon != null
          ) {
            caughtMarkers[p.player_id] = {
              name: p.name,
              lat: p.lat,
              lon: p.lon,
              kind: "disqualified",
              role: p.role,
            };
          }
        }
      }

      const zoneLocal = me
        ? {
            zone_status: me.zone_status || "PLAY_ZONE",
            distance_m: state.zoneLocal.distance_m,
            red_zone_entered_at_ms: me.red_zone_entered_at_ms ?? null,
            red_zone_timeout_ms: nextSession.red_zone_timeout_ms ?? 30_000,
          }
        : state.zoneLocal;

      let moment = state.moment;
      if (enteringGame && me) {
        moment = {
          id: nextId("m"),
          kind: me.role === "hunter" ? "hunter-wait" : "runner-hide",
        };
      } else if (
        prevSession?.state === "IN_GAME" &&
        prevSession.sub_phase === "HIDING" &&
        nextSession.sub_phase === "SEEKING" &&
        me &&
        me.status !== "detained" &&
        me.status !== "spectator"
      ) {
        moment = {
          id: nextId("m"),
          kind: me.role === "hunter" ? "seeking-hunter" : "seeking-runner",
        };
      }

      return {
        session: nextSession,
        trails,
        caughtMarkers,
        hunterPulse,
        zoneLocal,
        moment,
        eventLog: enteringGame ? [] : state.eventLog,
        caughtByName: enteringGame ? null : state.caughtByName,
      };
    }

    case "zone_preview": {
      if (!state.session || state.session.state !== "WAITING_LOBBY") return {};
      return {
        session: {
          ...state.session,
          zone: {
            ...state.session.zone,
            center_lat: msg.lat,
            center_lon: msg.lon,
            radius_m: msg.r,
          },
        },
      };
    }

    case "zone_updated": {
      if (!state.session) return {};
      return {
        session: {
          ...state.session,
          zone: {
            center_lat: msg.lat,
            center_lon: msg.lon,
            radius_m: msg.r,
            yellow_zone_m: msg.y,
          },
          duration_sec: msg.d,
          hide_time_sec:
            typeof msg.h === "number" ? msg.h : state.session.hide_time_sec,
          catch_mode: msg.cm ?? state.session.catch_mode,
          infection_detained_sec:
            typeof msg.id_sec === "number"
              ? msg.id_sec
              : state.session.infection_detained_sec,
        },
      };
    }

    case "location_update": {
      if (!state.session || state.session.state !== "IN_GAME") return {};
      const incoming = msg.player;
      const exists = state.session.players.some(
        (p) => p.player_id === incoming.player_id,
      );
      const players: SessionPlayerView[] = exists
        ? state.session.players.map((p) =>
            p.player_id === incoming.player_id
              ? { ...p, ...incoming, catch_pin: incoming.catch_pin ?? p.catch_pin }
              : p,
          )
        : [...state.session.players, incoming];

      let trails = state.trails;
      if (incoming.lat != null && incoming.lon != null) {
        trails = appendTrail(trails, incoming.player_id, incoming.lon, incoming.lat);
      }

      const patch: Partial<RunsState> = {
        session: { ...state.session, players },
        trails,
      };

      if (myId && incoming.player_id === myId) {
        patch.zoneLocal = {
          zone_status: incoming.zone_status || "PLAY_ZONE",
          distance_m: state.zoneLocal.distance_m,
          red_zone_entered_at_ms: incoming.red_zone_entered_at_ms ?? null,
          red_zone_timeout_ms: state.session.red_zone_timeout_ms ?? 30_000,
        };
      }
      return patch;
    }

    case "hunter_pulse": {
      if (!state.session || state.session.state !== "IN_GAME") return {};
      return {
        hunterPulse: {
          pins: msg.hunters,
          receivedAtMs: nowMs,
          pulseMs: msg.pulse_ms,
        },
      };
    }

    case "runner_vis_update": {
      if (!state.session || state.session.state !== "IN_GAME") return {};
      const isSelf = myId !== null && msg.player_id === myId;
      const me = myId
        ? state.session.players.find((p) => p.player_id === myId) ?? null
        : null;
      const prevSelf = isSelf ? me : null;
      const clearHotCoordsForHunter = Boolean(
        me &&
          me.role === "hunter" &&
          me.status !== "spectator" &&
          !isSelf &&
          msg.vis_state !== "COMPROMISED",
      );

      const players = state.session.players.map((p) =>
        p.player_id === msg.player_id
          ? {
              ...p,
              runner_vis_state: msg.vis_state,
              circle_lat: msg.circle_lat,
              circle_lon: msg.circle_lon,
              circle_radius_m: msg.circle_radius_m,
              compromised_until_ms: msg.compromised_until_ms,
              cold_until_ms: msg.cold_until_ms,
              last_known_lat: msg.last_known_lat,
              last_known_lon: msg.last_known_lon,
              ...(clearHotCoordsForHunter
                ? { lat: null, lon: null, accuracy_m: null }
                : {}),
            }
          : p,
      );

      let trails = state.trails;
      if (clearHotCoordsForHunter && state.trails[msg.player_id]) {
        trails = { ...state.trails };
        delete trails[msg.player_id];
      }

      let moment = state.moment;
      if (isSelf && prevSelf?.runner_vis_state !== msg.vis_state) {
        if (msg.vis_state === "IN_CIRCLE") {
          moment = { id: nextId("m"), kind: "circle-locked" };
        } else if (msg.vis_state === "COMPROMISED") {
          moment = { id: nextId("m"), kind: "exposed-self" };
        }
      }

      return {
        session: { ...state.session, players },
        trails,
        samplingEndsAtMs: isSelf
          ? msg.vis_state === "SAMPLING"
            ? (msg.sampling_ends_at_ms ?? nowMs + 5000)
            : null
          : state.samplingEndsAtMs,
        moment,
      };
    }

    case "poll_interval": {
      if (typeof msg.interval_ms !== "number") return {};
      return {
        conn: {
          ...state.conn,
          gpsIntervalMs: msg.interval_ms,
        },
      };
    }

    case "game_event": {
      const cleaned = sanitizeMessage(msg.message);
      const toast: ToastItem = {
        id: nextId("t"),
        eventType: msg.event_type,
        message: cleaned,
        severity: msg.severity ?? "crucial",
        createdAtMs: nowMs,
      };
      return {
        toasts: pushToast(state.toasts, toast),
      };
    }

    case "headcount_update": {
      if (!state.session) return {};
      return {
        session: {
          ...state.session,
          headcount: { hunters: msg.hunters, runners: msg.runners },
        },
      };
    }

    case "player_caught": {
      if (!state.session) return {};
      const isSelfTarget = myId !== null && msg.target_id === myId;
      const isSelfCatcher = myId !== null && msg.catcher_id === myId;
      const me = myId
        ? state.session.players.find((p) => p.player_id === myId) ?? null
        : null;

      const players = state.session.players.map((p) => {
        if (p.player_id !== msg.target_id) return p;
        return {
          ...p,
          status: "detained" as const,
          role: msg.catch_mode === "infection" ? ("hunter" as const) : p.role,
          detained_until_ms: msg.detained_until_ms ?? nowMs + 60_000,
          caught_lat: msg.caught_lat,
          caught_lon: msg.caught_lon,
          catch_pin: null,
        };
      });

      const eventLog = [
        ...state.eventLog,
        {
          id: nextId("ev"),
          kind: "catch" as const,
          actorId: msg.catcher_id,
          actorName: msg.catcher_name,
          targetId: msg.target_id,
          targetName: msg.target_name,
          catchMode: msg.catch_mode,
          elapsedSec: elapsedMatchSec(state, nowMs),
        },
      ];

      if (isSelfTarget) {
        return {
          session: { ...state.session, players },
          trails: {},
          caughtMarkers: {},
          hunterPulse: null,
          samplingEndsAtMs: null,
          caughtByName: msg.catcher_name,
          eventLog,
          moment: {
            id: nextId("m"),
            kind: "caught-self",
            name: msg.catcher_name,
          },
        };
      }

      const nextTrails = { ...state.trails };
      delete nextTrails[msg.target_id];

      const nextCaught = { ...state.caughtMarkers };
      if (
        me?.status !== "detained" &&
        msg.caught_lat != null &&
        msg.caught_lon != null
      ) {
        nextCaught[msg.target_id] = {
          name: msg.target_name,
          lat: msg.caught_lat,
          lon: msg.caught_lon,
          kind: "caught",
          role: "runner",
        };
      }

      return {
        session: { ...state.session, players },
        trails: nextTrails,
        caughtMarkers: nextCaught,
        eventLog,
        moment: isSelfCatcher
          ? { id: nextId("m"), kind: "catch-success", name: msg.target_name }
          : state.moment,
      };
    }

    case "player_status_changed": {
      if (!state.session) return {};
      const isSelf = myId !== null && msg.player_id === myId;
      const players = state.session.players.map((p) =>
        p.player_id === msg.player_id
          ? { ...p, status: msg.status, detained_until_ms: null }
          : p,
      );

      let moment = state.moment;
      if (isSelf && msg.status === "spectator") {
        moment = { id: nextId("m"), kind: "spectator-unlocked" };
      } else if (isSelf && msg.status === "active") {
        moment = { id: nextId("m"), kind: "promoted-hunter" };
      }

      return {
        session: { ...state.session, players },
        moment,
      };
    }

    case "player_disconnected": {
      if (!state.session) return {};
      const players = state.session.players.map((p) =>
        p.player_id === msg.player_id
          ? { ...p, status: "disconnected" as const }
          : p,
      );
      return {
        session: { ...state.session, players },
      };
    }

    case "player_left": {
      if (!state.session) return {};
      const leaving = state.session.players.find(
        (p) => p.player_id === msg.player_id,
      );
      const players = state.session.players.filter(
        (p) => p.player_id !== msg.player_id,
      );
      const nextTrails = { ...state.trails };
      delete nextTrails[msg.player_id];

      return {
        session: { ...state.session, players },
        trails: nextTrails,
        eventLog: [
          ...state.eventLog,
          {
            id: nextId("ev"),
            kind: "left",
            targetId: msg.player_id,
            targetName: leaving?.name,
            elapsedSec: elapsedMatchSec(state, nowMs),
          },
        ],
      };
    }

    case "player_disqualified": {
      if (!state.session) return {};
      const dqPlayer = state.session.players.find(
        (p) => p.player_id === msg.player_id,
      );
      const nextTrails = { ...state.trails };
      delete nextTrails[msg.player_id];

      if (myId && msg.player_id === myId) {
        return {
          outcome: {
            kind: "disqualified",
            reason: sanitizeMessage(msg.reason || "Out of zone for 30 s"),
            finalSnapshot: state.session,
          },
          session: null,
          trails: {},
          caughtMarkers: {},
          hunterPulse: null,
          samplingEndsAtMs: null,
          zoneLocal: { ...INITIAL_ZONE_LOCAL },
        };
      }

      const me = myId
        ? state.session.players.find((p) => p.player_id === myId) ?? null
        : null;
      const dqLat = msg.lat ?? dqPlayer?.lat ?? null;
      const dqLon = msg.lon ?? dqPlayer?.lon ?? null;
      const dqName = msg.name ?? dqPlayer?.name ?? "Unknown";
      const dqRole = msg.role ?? dqPlayer?.role;

      const players = state.session.players.map((p) =>
        p.player_id === msg.player_id
          ? {
              ...p,
              status: "disqualified" as const,
              lat: dqLat,
              lon: dqLon,
              circle_lat: null,
              circle_lon: null,
              last_known_lat: null,
              last_known_lon: null,
              compromised_until_ms: null,
              cold_until_ms: null,
              catch_pin: null,
            }
          : p,
      );

      const nextCaught = { ...state.caughtMarkers };
      if (me?.status !== "detained" && dqLat != null && dqLon != null) {
        nextCaught[msg.player_id] = {
          name: dqName,
          lat: dqLat,
          lon: dqLon,
          kind: "disqualified",
          role: dqRole,
        };
      }

      return {
        session: { ...state.session, players },
        trails: nextTrails,
        caughtMarkers: nextCaught,
        eventLog: [
          ...state.eventLog,
          {
            id: nextId("ev"),
            kind: "disqualified",
            targetId: msg.player_id,
            targetName: dqName,
            elapsedSec: elapsedMatchSec(state, nowMs),
          },
        ],
      };
    }

    case "match_ended": {
      return {
        outcome: {
          kind: "match",
          winner: msg.winner,
          reason: sanitizeMessage(msg.reason || "Match ended"),
          finalSnapshot: state.session,
        },
        session: null,
        trails: {},
        caughtMarkers: {},
        hunterPulse: null,
        samplingEndsAtMs: null,
        zoneLocal: { ...INITIAL_ZONE_LOCAL },
      };
    }

    case "session_ended": {
      return {
        outcome: {
          kind: "closed",
          reason: sanitizeMessage(msg.reason || "Lobby closed"),
          finalSnapshot: state.session,
        },
        session: null,
        trails: {},
        caughtMarkers: {},
        hunterPulse: null,
        samplingEndsAtMs: null,
        zoneLocal: { ...INITIAL_ZONE_LOCAL },
      };
    }

    case "pong":
      return {};
  }
}
