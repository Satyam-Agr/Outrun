import type {
  CatchMode,
  HunterPulsePin,
  PlayerRole,
  SessionSnapshot,
  StoredPlayer,
  ZoneStatus,
} from "../lib/protocol";

export interface DownedMarker {
  name: string;
  lat: number;
  lon: number;
  kind?: "caught" | "disqualified";
  role?: PlayerRole;
}

export interface LoggedEvent {
  id: string;
  kind: "catch" | "disqualified" | "left";
  actorId?: string;
  actorName?: string;
  targetId: string;
  targetName?: string;
  catchMode?: CatchMode;
  elapsedSec: number;
}

export interface ToastItem {
  id: string;
  eventType: string;
  message: string;
  severity: "crucial" | "update";
  createdAtMs: number;
}

export type MomentKind =
  | "runner-hide"
  | "hunter-wait"
  | "seeking-hunter"
  | "seeking-runner"
  | "circle-locked"
  | "exposed-self"
  | "catch-success"
  | "caught-self"
  | "promoted-hunter"
  | "spectator-unlocked";

export interface ActiveMoment {
  id: string;
  kind: MomentKind;
  name?: string;
}

export interface MatchOutcome {
  kind: "match" | "closed" | "disqualified" | "removed";
  winner?: "hunters" | "runners" | "none";
  reason: string;
  finalSnapshot: SessionSnapshot | null;
}

export interface RunsState {
  player: StoredPlayer | null;
  intent: { mode: "create" | "join"; sessionId?: string } | null;
  session: SessionSnapshot | null;
  myFix: { lat: number; lon: number; accuracy_m: number | null } | null;
  zoneLocal: {
    zone_status: ZoneStatus;
    distance_m: number | null;
    red_zone_entered_at_ms: number | null;
    red_zone_timeout_ms: number;
  };
  samplingEndsAtMs: number | null;
  hunterPulse: {
    pins: HunterPulsePin[];
    receivedAtMs: number;
    pulseMs: number;
  } | null;
  trails: Record<string, [number, number][]>;
  caughtMarkers: Record<string, DownedMarker>;
  caughtByName: string | null;
  eventLog: LoggedEvent[];
  toasts: ToastItem[];
  moment: ActiveMoment | null;
  conn: {
    ws: "idle" | "connecting" | "live" | "reconnecting";
    wsDownSinceMs: number | null;
    gps: "off" | "ok" | "retry";
    gpsRetrySinceMs: number | null;
    gpsIntervalMs: number;
  };
  outcome: MatchOutcome | null;
  prefs: {
    haptics: boolean;
    trails: boolean;
  };
  errorBanner: string | null;
}

export const INITIAL_ZONE_LOCAL: RunsState["zoneLocal"] = {
  zone_status: "PLAY_ZONE",
  distance_m: null,
  red_zone_entered_at_ms: null,
  red_zone_timeout_ms: 30_000,
};
