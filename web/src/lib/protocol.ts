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
export type RunnerVisState =
  | "HIDDEN"
  | "SAMPLING"
  | "IN_CIRCLE"
  | "COMPROMISED"
  | "COLD";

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

export interface PlayerRecord {
  player_id: string;
  name: string;
  gps_verified: boolean;
  last_test_lat: number | null;
  last_test_lon: number | null;
  last_test_accuracy: number | null;
  last_test_at: string | null;
}

export interface StoredPlayer {
  player_id: string;
  player_token: string;
  name: string;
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
  catch_pin?: string | null;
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

export interface OpenSessionSummary {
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
  | { type: "zone_preview"; lat: number; lon: number; r: number }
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

export interface SessionConfigPatch {
  duration_sec?: number;
  hide_time_sec?: number;
  infection_detained_sec?: number;
  catch_mode?: CatchMode;
  zone_center_lat?: number;
  zone_center_lon?: number;
  zone_radius_m?: number;
}
