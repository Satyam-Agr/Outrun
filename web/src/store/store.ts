import { create } from "zustand";
import type {
  SessionSnapshot,
  SessionWsMessage,
  StoredPlayer,
  ZoneStatus,
} from "../lib/protocol";
import { applyWsMessage, mergePreservedRunnerPins } from "./reducer";
import {
  INITIAL_ZONE_LOCAL,
  type ActiveMoment,
  type MatchOutcome,
  type RunsState,
} from "./types";

export const STORAGE_PLAYER_KEY = "runs_player_auth_v1";
const STORAGE_PREFS_KEY = "runs_prefs_v1";

function loadPrefs(): { haptics: boolean; trails: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{
        haptics: boolean;
        trails: boolean;
      }>;
      return {
        haptics: parsed.haptics ?? true,
        trails: parsed.trails ?? true,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { haptics: true, trails: true };
}

function savePrefs(prefs: { haptics: boolean; trails: boolean }): void {
  try {
    localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

export interface RunsStore extends RunsState {
  setPlayer: (player: StoredPlayer | null) => void;
  setIntent: (intent: RunsState["intent"]) => void;
  setSession: (session: SessionSnapshot | null) => void;
  dispatchWs: (msg: SessionWsMessage, nowMs?: number) => void;
  setWsState: (ws: RunsState["conn"]["ws"]) => void;
  setGpsFix: (fix: RunsState["myFix"]) => void;
  setGpsSent: (payload: {
    intervalMs: number;
    zone_status: ZoneStatus;
    distance_m: number | null;
    red_zone_entered_at_ms: number | null;
    red_zone_timeout_ms: number;
  }) => void;
  setGpsStatus: (gps: RunsState["conn"]["gps"]) => void;
  setGpsInterval: (ms: number) => void;
  setOutcome: (outcome: MatchOutcome | null) => void;
  clearMoment: (id?: string) => void;
  setMoment: (moment: ActiveMoment | null) => void;
  dismissToast: (id: string) => void;
  setErrorBanner: (msg: string | null) => void;
  toggleHaptics: () => void;
  toggleTrails: () => void;
  leaveToHome: () => void;
  signOut: () => void;
}

export const useRunsStore = create<RunsStore>((set) => ({
  player: null,
  intent: null,
  session: null,
  myFix: null,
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
    ws: "idle",
    wsDownSinceMs: null,
    gps: "off",
    gpsRetrySinceMs: null,
    gpsIntervalMs: 2000,
  },
  outcome: null,
  prefs: loadPrefs(),
  errorBanner: null,

  setPlayer(player) {
    if (player) {
      sessionStorage.setItem(STORAGE_PLAYER_KEY, JSON.stringify(player));
    } else {
      sessionStorage.removeItem(STORAGE_PLAYER_KEY);
    }
    set({ player });
  },

  setIntent(intent) {
    set({ intent });
  },

  setSession(session) {
    set((state) => ({
      session: mergePreservedRunnerPins(state.session, session),
    }));
  },

  dispatchWs(msg, nowMs = Date.now()) {
    set((state) => applyWsMessage(state, msg, nowMs));
  },

  setWsState(ws) {
    set((state) => ({
      conn: {
        ...state.conn,
        ws,
        wsDownSinceMs:
          ws === "live" || ws === "idle"
            ? null
            : (state.conn.wsDownSinceMs ?? Date.now()),
      },
    }));
  },

  setGpsFix(myFix) {
    set({ myFix });
  },

  setGpsSent(payload) {
    set((state) => ({
      zoneLocal: {
        zone_status: payload.zone_status,
        distance_m: payload.distance_m,
        red_zone_entered_at_ms: payload.red_zone_entered_at_ms,
        red_zone_timeout_ms: payload.red_zone_timeout_ms,
      },
      conn: {
        ...state.conn,
        gps: "ok",
        gpsRetrySinceMs: null,
        gpsIntervalMs: payload.intervalMs,
      },
    }));
  },

  setGpsStatus(gps) {
    set((state) => ({
      conn: {
        ...state.conn,
        gps,
        gpsRetrySinceMs:
          gps === "retry" ? (state.conn.gpsRetrySinceMs ?? Date.now()) : null,
      },
    }));
  },

  setGpsInterval(ms) {
    set((state) => ({
      conn: { ...state.conn, gpsIntervalMs: ms },
    }));
  },

  setOutcome(outcome) {
    set({
      outcome,
      session: outcome ? null : undefined,
      intent: null,
    });
  },

  clearMoment(id) {
    set((state) => {
      if (id && state.moment?.id !== id) return {};
      return { moment: null };
    });
  },

  setMoment(moment) {
    set({ moment });
  },

  dismissToast(id) {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  setErrorBanner(errorBanner) {
    set({ errorBanner });
  },

  toggleHaptics() {
    set((state) => {
      const next = { ...state.prefs, haptics: !state.prefs.haptics };
      savePrefs(next);
      return { prefs: next };
    });
  },

  toggleTrails() {
    set((state) => {
      const next = { ...state.prefs, trails: !state.prefs.trails };
      savePrefs(next);
      return { prefs: next };
    });
  },

  leaveToHome() {
    set({
      intent: null,
      session: null,
      outcome: null,
      hunterPulse: null,
      trails: {},
      caughtMarkers: {},
      caughtByName: null,
      samplingEndsAtMs: null,
      toasts: [],
      moment: null,
      zoneLocal: { ...INITIAL_ZONE_LOCAL },
      conn: {
        ws: "idle",
        wsDownSinceMs: null,
        gps: "off",
        gpsRetrySinceMs: null,
        gpsIntervalMs: 2000,
      },
    });
  },

  signOut() {
    sessionStorage.removeItem(STORAGE_PLAYER_KEY);
    set({
      player: null,
      intent: null,
      session: null,
      outcome: null,
      myFix: null,
      hunterPulse: null,
      trails: {},
      caughtMarkers: {},
      caughtByName: null,
      samplingEndsAtMs: null,
      toasts: [],
      moment: null,
      zoneLocal: { ...INITIAL_ZONE_LOCAL },
      conn: {
        ws: "idle",
        wsDownSinceMs: null,
        gps: "off",
        gpsRetrySinceMs: null,
        gpsIntervalMs: 2000,
      },
    });
  },
}));
