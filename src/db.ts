import {
  DEFAULT_DURATION_SEC,
  DEFAULT_HIDE_TIME_SEC,
  DEFAULT_INFECTION_DETAINED_SEC,
  DEFAULT_YELLOW_ZONE_M,
  DEFAULT_ZONE_RADIUS_M,
  SEARCH_CIRCLE_RADIUS_M,
} from "./geo";
import {
  computeRoleHeadcount,
  DEFAULT_DC_HEADCOUNT_GRACE_MS,
  type CatchMode,
  type DashboardDevicePin,
  type DashboardSessionSummary,
  type GameMode,
  type LocationHistoryPoint,
  type LocationPayload,
  type MemberStatus,
  type PlayerRecord,
  type PlayerRole,
  type RunnerVisState,
  type SessionPlayerView,
  type SessionSnapshot,
  type SessionState,
  type SubPhase,
  type ZoneStatus,
} from "./types";
import type { SessionConfigPatch } from "./validation";

interface PlayerDbRow {
  player_id: string;
  name: string;
  gps_verified: number;
  last_test_lat: number | null;
  last_test_lon: number | null;
  last_test_accuracy: number | null;
  last_test_at: string | null;
}

interface SessionDbRow {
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
  zone_center_lat: number | null;
  zone_center_lon: number | null;
  zone_radius_m: number;
  yellow_zone_m: number;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
}

interface SessionPlayerDbRow {
  session_id: string;
  player_id: string;
  name: string;
  role: PlayerRole;
  status: MemberStatus;
  zone_status: ZoneStatus;
  red_zone_entered_at_ms: number | null;
  catch_pin: string | null;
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
  lat: number | null;
  lon: number | null;
  accuracy_m: number | null;
  battery: number | null;
  recorded_at: string | null;
  last_seen_ms: number;
}

function toPlayerRecord(row: PlayerDbRow): PlayerRecord {
  return {
    player_id: row.player_id,
    name: row.name,
    gps_verified: row.gps_verified === 1,
    last_test_lat: row.last_test_lat,
    last_test_lon: row.last_test_lon,
    last_test_accuracy: row.last_test_accuracy,
    last_test_at: row.last_test_at,
  };
}

export async function createPlayer(
  db: D1Database,
  params: {
    playerId: string;
    tokenHash: string;
    name: string;
    nowIso: string;
  },
): Promise<PlayerRecord> {
  await db
    .prepare(
      `INSERT INTO players (player_id, token_hash, name, gps_verified, created_at)
       VALUES (?, ?, ?, 0, ?)`,
    )
    .bind(params.playerId, params.tokenHash, params.name, params.nowIso)
    .run();

  return {
    player_id: params.playerId,
    name: params.name,
    gps_verified: false,
    last_test_lat: null,
    last_test_lon: null,
    last_test_accuracy: null,
    last_test_at: null,
  };
}

export async function getPlayerByTokenHash(
  db: D1Database,
  tokenHash: string,
): Promise<PlayerRecord | null> {
  const row = await db
    .prepare(
      `SELECT player_id, name, gps_verified, last_test_lat, last_test_lon, last_test_accuracy, last_test_at
       FROM players
       WHERE token_hash = ?`,
    )
    .bind(tokenHash)
    .first<PlayerDbRow>();

  return row ? toPlayerRecord(row) : null;
}

export async function recordPlayerTestGps(
  db: D1Database,
  params: {
    playerId: string;
    payload: LocationPayload;
    nowIso: string;
  },
): Promise<void> {
  await db
    .prepare(
      `UPDATE players
       SET gps_verified = 1,
           last_test_lat = ?,
           last_test_lon = ?,
           last_test_accuracy = ?,
           last_test_at = ?
       WHERE player_id = ?`,
    )
    .bind(
      params.payload.lat,
      params.payload.lon,
      params.payload.accuracy_m,
      params.nowIso,
      params.playerId,
    )
    .run();
}

export async function getActiveMembershipForPlayer(
  db: D1Database,
  playerId: string,
  options?: { includeDisconnected?: boolean; includeSpectators?: boolean },
): Promise<{
  session_id: string;
  session_state: SessionState;
  host_player_id: string;
  game_mode: GameMode;
  catch_mode: CatchMode;
  infection_detained_sec: number;
  sub_phase: SubPhase;
  hide_ends_at_ms: number | null;
  zone_center_lat: number | null;
  zone_center_lon: number | null;
  zone_radius_m: number;
  yellow_zone_m: number;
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
  last_seen_ms: number;
} | null> {
  const allowed: string[] = ["'active'"];
  if (options?.includeDisconnected) allowed.push("'disconnected'");
  if (options?.includeSpectators) allowed.push("'detained'", "'spectator'");
  const statusClause = `sp.status IN (${allowed.join(", ")})`;
  const row = await db
    .prepare(
      `SELECT sp.session_id, gs.state AS session_state, gs.host_player_id,
              gs.game_mode, gs.catch_mode, gs.infection_detained_sec, gs.sub_phase, gs.hide_ends_at_ms,
              gs.zone_center_lat, gs.zone_center_lon, gs.zone_radius_m, gs.yellow_zone_m,
              sp.role, sp.status, sp.zone_status, sp.red_zone_entered_at_ms,
              sp.runner_vis_state, sp.circle_lat, sp.circle_lon, sp.circle_radius_m,
              sp.compromised_until_ms, sp.cold_until_ms, sp.last_known_lat, sp.last_known_lon,
              sp.last_seen_ms
       FROM session_players sp
       INNER JOIN game_sessions gs ON gs.session_id = sp.session_id
       WHERE sp.player_id = ?
         AND ${statusClause}
         AND gs.state IN ('WAITING_LOBBY', 'IN_GAME')
       LIMIT 1`,
    )
    .bind(playerId)
    .first<{
      session_id: string;
      session_state: SessionState;
      host_player_id: string;
      game_mode: GameMode;
      catch_mode: CatchMode;
      infection_detained_sec: number;
      sub_phase: SubPhase;
      hide_ends_at_ms: number | null;
      zone_center_lat: number | null;
      zone_center_lon: number | null;
      zone_radius_m: number;
      yellow_zone_m: number;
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
      last_seen_ms: number;
    }>();

  return row ?? null;
}

export async function createGameSession(
  db: D1Database,
  params: {
    sessionId: string;
    hostPlayerId: string;
    initialLat: number | null;
    initialLon: number | null;
    initialAccuracy: number | null;
    nowMs: number;
    nowIso: string;
  },
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO game_sessions (
          session_id, host_player_id, state, game_mode, catch_mode, hide_time_sec,
          infection_detained_sec, sub_phase, duration_sec, zone_center_lat, zone_center_lon,
          zone_radius_m, yellow_zone_m, created_at
        ) VALUES (?, ?, 'WAITING_LOBBY', 'hide_and_seek', 'elimination', ?, ?, 'HIDING', ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        params.sessionId,
        params.hostPlayerId,
        DEFAULT_HIDE_TIME_SEC,
        DEFAULT_INFECTION_DETAINED_SEC,
        DEFAULT_DURATION_SEC,
        params.initialLat,
        params.initialLon,
        DEFAULT_ZONE_RADIUS_M,
        DEFAULT_YELLOW_ZONE_M,
        params.nowIso,
      ),
    db
      .prepare(
        `INSERT INTO session_players (
          session_id, player_id, role, status, zone_status, red_zone_entered_at_ms,
          runner_vis_state, circle_radius_m,
          lat, lon, accuracy_m, recorded_at, last_seen_ms, joined_at
        ) VALUES (?, ?, 'hunter', 'active', 'PLAY_ZONE', NULL, 'HIDDEN', ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        params.sessionId,
        params.hostPlayerId,
        SEARCH_CIRCLE_RADIUS_M,
        params.initialLat,
        params.initialLon,
        params.initialAccuracy,
        params.initialLat !== null ? params.nowIso : null,
        params.nowMs,
        params.nowIso,
      ),
  ]);
}

export async function getSessionRow(
  db: D1Database,
  sessionId: string,
): Promise<SessionDbRow | null> {
  const row = await db
    .prepare(
      `SELECT session_id, host_player_id, state, game_mode, catch_mode, hide_time_sec,
              infection_detained_sec, sub_phase, hide_ends_at_ms, duration_sec,
              zone_center_lat, zone_center_lon, zone_radius_m, yellow_zone_m,
              created_at, started_at, ended_at
       FROM game_sessions
       WHERE session_id = ?`,
    )
    .bind(sessionId)
    .first<SessionDbRow>();

  return row ?? null;
}

export async function updateSessionConfig(
  db: D1Database,
  sessionId: string,
  patch: SessionConfigPatch,
): Promise<void> {
  const sets: string[] = [];
  const binds: unknown[] = [];

  if (patch.duration_sec !== undefined) {
    sets.push("duration_sec = ?");
    binds.push(patch.duration_sec);
  }
  if (patch.hide_time_sec !== undefined) {
    sets.push("hide_time_sec = ?");
    binds.push(patch.hide_time_sec);
  }
  if (patch.infection_detained_sec !== undefined) {
    sets.push("infection_detained_sec = ?");
    binds.push(patch.infection_detained_sec);
  }
  if (patch.catch_mode !== undefined) {
    sets.push("catch_mode = ?");
    binds.push(patch.catch_mode);
  }
  if (patch.zone_center_lat !== undefined && patch.zone_center_lon !== undefined) {
    sets.push("zone_center_lat = ?", "zone_center_lon = ?");
    binds.push(patch.zone_center_lat, patch.zone_center_lon);
  }
  if (patch.zone_radius_m !== undefined) {
    sets.push("zone_radius_m = ?");
    binds.push(patch.zone_radius_m);
  }

  if (sets.length === 0) return;

  binds.push(sessionId);
  await db
    .prepare(
      `UPDATE game_sessions
       SET ${sets.join(", ")}
       WHERE session_id = ? AND state = 'WAITING_LOBBY'`,
    )
    .bind(...binds)
    .run();
}

export async function joinGameSession(
  db: D1Database,
  params: {
    sessionId: string;
    playerId: string;
    initialLat: number | null;
    initialLon: number | null;
    initialAccuracy: number | null;
    nowMs: number;
    nowIso: string;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO session_players (
        session_id, player_id, role, status, lat, lon, accuracy_m, recorded_at, last_seen_ms, joined_at, disconnected_at
      ) VALUES (?, ?, 'runner', 'active', ?, ?, ?, ?, ?, ?, NULL)
      ON CONFLICT(session_id, player_id) DO UPDATE SET
        status = 'active',
        lat = excluded.lat,
        lon = excluded.lon,
        accuracy_m = excluded.accuracy_m,
        recorded_at = excluded.recorded_at,
        last_seen_ms = excluded.last_seen_ms,
        disconnected_at = NULL`,
    )
    .bind(
      params.sessionId,
      params.playerId,
      params.initialLat,
      params.initialLon,
      params.initialAccuracy,
      params.initialLat !== null ? params.nowIso : null,
      params.nowMs,
      params.nowIso,
    )
    .run();
}

export async function updatePlayerRole(
  db: D1Database,
  sessionId: string,
  playerId: string,
  role: PlayerRole,
): Promise<void> {
  await db
    .prepare(
      `UPDATE session_players
       SET role = ?
       WHERE session_id = ? AND player_id = ? AND status = 'active'`,
    )
    .bind(role, sessionId, playerId)
    .run();
}

export async function startGameSession(
  db: D1Database,
  sessionId: string,
  hideEndsAtMs: number,
  runnerPins: Array<{ playerId: string; pin: string }>,
  nowMs: number,
  nowIso: string,
): Promise<void> {
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE game_sessions
         SET state = 'IN_GAME', sub_phase = 'HIDING', hide_ends_at_ms = ?, started_at = ?
         WHERE session_id = ? AND state = 'WAITING_LOBBY'`,
      )
      .bind(hideEndsAtMs, nowIso, sessionId),
    db
      .prepare(
        `UPDATE session_players
         SET last_seen_ms = ?, runner_vis_state = 'HIDDEN',
             circle_lat = NULL, circle_lon = NULL, circle_radius_m = ?,
             compromised_until_ms = NULL, cold_until_ms = NULL,
             last_known_lat = NULL, last_known_lon = NULL
         WHERE session_id = ? AND status = 'active'`,
      )
      .bind(nowMs, SEARCH_CIRCLE_RADIUS_M, sessionId),
  ];

  for (const { playerId, pin } of runnerPins) {
    statements.push(
      db
        .prepare(
          `UPDATE session_players
           SET catch_pin = ?
           WHERE session_id = ? AND player_id = ?`,
        )
        .bind(pin, sessionId, playerId),
    );
  }

  await db.batch(statements);
}

export async function setSessionSubPhase(
  db: D1Database,
  sessionId: string,
  subPhase: SubPhase,
): Promise<void> {
  await db
    .prepare(
      `UPDATE game_sessions
       SET sub_phase = ?
       WHERE session_id = ? AND state = 'IN_GAME'`,
    )
    .bind(subPhase, sessionId)
    .run();
}

export async function updateRunnerVisibility(
  db: D1Database,
  params: {
    sessionId: string;
    playerId: string;
    visState: RunnerVisState;
    circleLat: number | null;
    circleLon: number | null;
    circleRadiusM?: number;
    compromisedUntilMs: number | null;
    coldUntilMs: number | null;
    lastKnownLat: number | null;
    lastKnownLon: number | null;
  },
): Promise<void> {
  await db
    .prepare(
      `UPDATE session_players
       SET runner_vis_state = ?,
           circle_lat = ?,
           circle_lon = ?,
           circle_radius_m = ?,
           compromised_until_ms = ?,
           cold_until_ms = ?,
           last_known_lat = ?,
           last_known_lon = ?
       WHERE session_id = ? AND player_id = ?`,
    )
    .bind(
      params.visState,
      params.circleLat,
      params.circleLon,
      params.circleRadiusM ?? SEARCH_CIRCLE_RADIUS_M,
      params.compromisedUntilMs,
      params.coldUntilMs,
      params.lastKnownLat,
      params.lastKnownLon,
      params.sessionId,
      params.playerId,
    )
    .run();
}

export async function getSessionPlayerPinRow(
  db: D1Database,
  sessionId: string,
  playerId: string,
): Promise<{
  player_id: string;
  name: string;
  role: PlayerRole;
  status: MemberStatus;
  catch_pin: string | null;
  lat: number | null;
  lon: number | null;
} | null> {
  const row = await db
    .prepare(
      `SELECT sp.player_id, p.name, sp.role, sp.status, sp.catch_pin, sp.lat, sp.lon
       FROM session_players sp
       INNER JOIN players p ON p.player_id = sp.player_id
       WHERE sp.session_id = ? AND sp.player_id = ?`,
    )
    .bind(sessionId, playerId)
    .first<{
      player_id: string;
      name: string;
      role: PlayerRole;
      status: MemberStatus;
      catch_pin: string | null;
      lat: number | null;
      lon: number | null;
    }>();
  return row ?? null;
}

export async function applyCatchOutcome(
  db: D1Database,
  sessionId: string,
  targetPlayerId: string,
  catchMode: CatchMode,
  caughtLat: number | null,
  caughtLon: number | null,
  detainedUntilMs: number | null,
  nowIso: string,
): Promise<void> {
  if (catchMode === "infection") {
    // Infection: flip role to 'hunter' AND enter official 'detained' state for host-configured duration
    await db
      .prepare(
        `UPDATE session_players
         SET role = 'hunter',
             status = 'detained',
             detained_until_ms = ?,
             caught_lat = ?,
             caught_lon = ?,
             catch_pin = NULL,
             red_zone_entered_at_ms = NULL,
             runner_vis_state = 'HIDDEN',
             circle_lat = NULL,
             circle_lon = NULL,
             compromised_until_ms = NULL,
             cold_until_ms = NULL,
             last_known_lat = NULL,
             last_known_lon = NULL
         WHERE session_id = ? AND player_id = ?`,
      )
      .bind(detainedUntilMs, caughtLat, caughtLon, sessionId, targetPlayerId)
      .run();
  } else {
    // Elimination: enter official 'detained' state for 1 minute before 'spectator'
    await db
      .prepare(
        `UPDATE session_players
         SET status = 'detained',
             detained_until_ms = ?,
             caught_lat = ?,
             caught_lon = ?,
             catch_pin = NULL,
             red_zone_entered_at_ms = NULL,
             runner_vis_state = 'HIDDEN',
             circle_lat = NULL,
             circle_lon = NULL,
             compromised_until_ms = NULL,
             cold_until_ms = NULL,
             disconnected_at = COALESCE(disconnected_at, ?)
         WHERE session_id = ? AND player_id = ?`,
      )
      .bind(detainedUntilMs, caughtLat, caughtLon, nowIso, sessionId, targetPlayerId)
      .run();
  }
}

export async function promoteDetainedToSpectatorBatch(
  db: D1Database,
  sessionId: string,
  playerIds: string[],
): Promise<void> {
  if (playerIds.length === 0) return;
  await db.batch(
    playerIds.map((playerId) =>
      db
        .prepare(
          `UPDATE session_players
           SET status = 'spectator', detained_until_ms = NULL
           WHERE session_id = ? AND player_id = ? AND status = 'detained'`,
        )
        .bind(sessionId, playerId),
    ),
  );
}

export async function promoteDetainedToActiveHunterBatch(
  db: D1Database,
  sessionId: string,
  playerIds: string[],
  nowMs: number,
): Promise<void> {
  if (playerIds.length === 0) return;
  await db.batch(
    playerIds.map((playerId) =>
      db
        .prepare(
          `UPDATE session_players
           SET status = 'active', detained_until_ms = NULL, last_seen_ms = ?
           WHERE session_id = ? AND player_id = ? AND status = 'detained'`,
        )
        .bind(nowMs, sessionId, playerId),
    ),
  );
}

export async function endGameSession(
  db: D1Database,
  sessionId: string,
  nowIso: string,
): Promise<void> {
  await db.batch([
    db
      .prepare(
        `UPDATE game_sessions
         SET state = 'ENDED', ended_at = ?
         WHERE session_id = ?`,
      )
      .bind(nowIso, sessionId),
    db
      .prepare(
        `UPDATE session_players
         SET status = 'left', disconnected_at = COALESCE(disconnected_at, ?)
         WHERE session_id = ? AND status = 'active'`,
      )
      .bind(nowIso, sessionId),
  ]);
}

export async function markPlayerLeftOrDisconnected(
  db: D1Database,
  sessionId: string,
  playerId: string,
  status: "left" | "disconnected" | "disqualified",
  nowIso: string,
): Promise<void> {
  const clearTimer = status === "left" || status === "disqualified";
  await db
    .prepare(
      `UPDATE session_players
       SET status = ?,
           disconnected_at = COALESCE(disconnected_at, ?),
           red_zone_entered_at_ms = CASE WHEN ? THEN NULL ELSE red_zone_entered_at_ms END
       WHERE session_id = ? AND player_id = ?`,
    )
    .bind(status, nowIso, clearTimer ? 1 : 0, sessionId, playerId)
    .run();
}

export async function markPlayersDisqualifiedBatch(
  db: D1Database,
  sessionId: string,
  playerIds: string[],
  nowIso: string,
): Promise<void> {
  if (playerIds.length === 0) return;
  await db.batch(
    playerIds.map((playerId) =>
      db
        .prepare(
          `UPDATE session_players
           SET status = 'disqualified',
               red_zone_entered_at_ms = NULL,
               disconnected_at = COALESCE(disconnected_at, ?)
           WHERE session_id = ? AND player_id = ?`,
        )
        .bind(nowIso, sessionId, playerId),
    ),
  );
}

export async function markPlayersDisconnectedBatch(
  db: D1Database,
  sessionId: string,
  playerIds: string[],
  nowIso: string,
): Promise<void> {
  if (playerIds.length === 0) return;
  await db.batch(
    playerIds.map((playerId) =>
      db
        .prepare(
          `UPDATE session_players
           SET status = 'disconnected', disconnected_at = COALESCE(disconnected_at, ?)
           WHERE session_id = ? AND player_id = ?`,
        )
        .bind(nowIso, sessionId, playerId),
    ),
  );
}

export async function recordPlayerLocation(
  db: D1Database,
  params: {
    sessionId: string;
    playerId: string;
    name: string;
    role: PlayerRole;
    zoneStatus: ZoneStatus;
    redZoneEnteredAtMs: number | null;
    runnerVisState: RunnerVisState;
    circleLat: number | null;
    circleLon: number | null;
    circleRadiusM: number;
    compromisedUntilMs: number | null;
    coldUntilMs: number | null;
    lastKnownLat: number | null;
    lastKnownLon: number | null;
    payload: LocationPayload;
    nowMs: number;
    nowIso: string;
  },
): Promise<SessionPlayerView> {
  const {
    sessionId,
    playerId,
    name,
    role,
    zoneStatus,
    redZoneEnteredAtMs,
    runnerVisState,
    circleLat,
    circleLon,
    circleRadiusM,
    compromisedUntilMs,
    coldUntilMs,
    lastKnownLat,
    lastKnownLon,
    payload,
    nowMs,
    nowIso,
  } = params;

  await db.batch([
    db
      .prepare(
        `UPDATE session_players
         SET status = 'active', disconnected_at = NULL,
             zone_status = ?, red_zone_entered_at_ms = ?,
             runner_vis_state = ?, circle_lat = ?, circle_lon = ?, circle_radius_m = ?,
             compromised_until_ms = ?, cold_until_ms = ?,
             last_known_lat = ?, last_known_lon = ?,
             lat = ?, lon = ?, accuracy_m = ?, battery = ?,
             recorded_at = ?, last_seen_ms = ?
         WHERE session_id = ? AND player_id = ? AND status IN ('active', 'disconnected')`,
      )
      .bind(
        zoneStatus,
        redZoneEnteredAtMs,
        runnerVisState,
        circleLat,
        circleLon,
        circleRadiusM,
        compromisedUntilMs,
        coldUntilMs,
        lastKnownLat,
        lastKnownLon,
        payload.lat,
        payload.lon,
        payload.accuracy_m,
        payload.battery,
        payload.timestamp,
        nowMs,
        sessionId,
        playerId,
      ),
    db
      .prepare(
        `INSERT INTO player_location_history (
          session_id, player_id, lat, lon, accuracy_m, battery, recorded_at, received_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        sessionId,
        playerId,
        payload.lat,
        payload.lon,
        payload.accuracy_m,
        payload.battery,
        payload.timestamp,
        nowIso,
      ),
  ]);

  return {
    session_id: sessionId,
    player_id: playerId,
    name,
    role,
    status: "active",
    zone_status: zoneStatus,
    red_zone_entered_at_ms: redZoneEnteredAtMs,
    runner_vis_state: runnerVisState,
    circle_lat: circleLat,
    circle_lon: circleLon,
    circle_radius_m: circleRadiusM,
    compromised_until_ms: compromisedUntilMs,
    cold_until_ms: coldUntilMs,
    last_known_lat: lastKnownLat,
    last_known_lon: lastKnownLon,
    detained_until_ms: null,
    caught_lat: null,
    caught_lon: null,
    lat: payload.lat,
    lon: payload.lon,
    accuracy_m: payload.accuracy_m,
    battery: payload.battery,
    recorded_at: payload.timestamp,
    last_seen_ms: nowMs,
  };
}

export async function getSessionSnapshot(
  db: D1Database,
  sessionId: string,
  timeoutMs: number,
  nowMs: number,
  options?: {
    includeExpired?: boolean;
    dcGraceMs?: number;
    redZoneTimeoutMs?: number;
    hunterPulseMs?: number;
    viewerPlayerId?: string | null;
  },
): Promise<SessionSnapshot | null> {
  const session = await getSessionRow(db, sessionId);
  if (!session) return null;

  const playersRes = await db
    .prepare(
      `SELECT sp.session_id, sp.player_id, p.name, sp.role, sp.status,
              sp.zone_status, sp.red_zone_entered_at_ms, sp.catch_pin,
              sp.runner_vis_state, sp.circle_lat, sp.circle_lon, sp.circle_radius_m,
              sp.compromised_until_ms, sp.cold_until_ms, sp.last_known_lat, sp.last_known_lon,
              sp.detained_until_ms, sp.caught_lat, sp.caught_lon,
              sp.lat, sp.lon, sp.accuracy_m, sp.battery, sp.recorded_at, sp.last_seen_ms
       FROM session_players sp
       INNER JOIN players p ON p.player_id = sp.player_id
       WHERE sp.session_id = ? AND sp.status IN ('active', 'disconnected', 'detained', 'spectator', 'disqualified')
       ORDER BY sp.joined_at ASC`,
    )
    .bind(sessionId)
    .all<SessionPlayerDbRow>();

  const cutoffMs = nowMs - timeoutMs;
  const visibleRows = (playersRes.results ?? []).filter(
    (p) => p.status !== "disqualified" || session.state === "IN_GAME",
  );
  const players: SessionPlayerView[] = visibleRows.map((p) => {
    const effectiveStatus: MemberStatus =
      !options?.includeExpired &&
      session.state === "IN_GAME" &&
      p.status === "active" &&
      p.last_seen_ms < cutoffMs
        ? "disconnected"
        : p.status;

    const view: SessionPlayerView = {
      session_id: p.session_id,
      player_id: p.player_id,
      name: p.name,
      role: p.role,
      status: effectiveStatus,
      zone_status: p.zone_status,
      red_zone_entered_at_ms: p.red_zone_entered_at_ms,
      runner_vis_state: p.runner_vis_state,
      circle_lat: p.circle_lat,
      circle_lon: p.circle_lon,
      circle_radius_m: p.circle_radius_m,
      compromised_until_ms: p.compromised_until_ms,
      cold_until_ms: p.cold_until_ms,
      last_known_lat: p.last_known_lat,
      last_known_lon: p.last_known_lon,
      detained_until_ms: p.detained_until_ms,
      caught_lat: p.caught_lat,
      caught_lon: p.caught_lon,
      lat: p.lat,
      lon: p.lon,
      accuracy_m: p.accuracy_m,
      battery: p.battery,
      recorded_at: p.recorded_at,
      last_seen_ms: p.last_seen_ms,
    };

    // Only expose catch_pin to the owning runner
    if (options?.viewerPlayerId && options.viewerPlayerId === p.player_id) {
      view.catch_pin = p.catch_pin;
    }

    return view;
  });

  const dcGraceMs = options?.dcGraceMs ?? DEFAULT_DC_HEADCOUNT_GRACE_MS;
  const headcount = computeRoleHeadcount(players, nowMs, timeoutMs, dcGraceMs);

  return {
    session_id: session.session_id,
    host_player_id: session.host_player_id,
    state: session.state,
    game_mode: session.game_mode,
    catch_mode: session.catch_mode,
    hide_time_sec: session.hide_time_sec,
    infection_detained_sec: session.infection_detained_sec,
    sub_phase: session.sub_phase,
    hide_ends_at_ms: session.hide_ends_at_ms,
    duration_sec: session.duration_sec,
    zone: {
      center_lat: session.zone_center_lat,
      center_lon: session.zone_center_lon,
      radius_m: session.zone_radius_m,
      yellow_zone_m: session.yellow_zone_m,
    },
    created_at: session.created_at,
    started_at: session.started_at,
    players,
    headcount,
    timeout_ms: timeoutMs,
    dc_headcount_grace_ms: dcGraceMs,
    red_zone_timeout_ms: options?.redZoneTimeoutMs ?? 30_000,
    hunter_pulse_ms: options?.hunterPulseMs ?? 15_000,
  };
}

export async function listActiveSessions(
  db: D1Database,
  timeoutMs: number,
  nowMs: number,
): Promise<{
  sessions: DashboardSessionSummary[];
  devices: DashboardDevicePin[];
}> {
  const sessionsRes = await db
    .prepare(
      `SELECT session_id, host_player_id, state, game_mode, catch_mode, hide_time_sec,
              infection_detained_sec, sub_phase, hide_ends_at_ms, duration_sec,
              zone_center_lat, zone_center_lon, zone_radius_m, yellow_zone_m,
              created_at, started_at, ended_at
       FROM game_sessions
       WHERE state IN ('WAITING_LOBBY', 'IN_GAME')
       ORDER BY created_at DESC`,
    )
    .all<SessionDbRow>();

  const sessionRows = sessionsRes.results ?? [];
  if (sessionRows.length === 0) {
    return { sessions: [], devices: [] };
  }

  const playersRes = await db
    .prepare(
      `SELECT sp.session_id, sp.player_id, p.name, sp.role, sp.status,
              sp.zone_status, sp.red_zone_entered_at_ms, sp.catch_pin,
              sp.runner_vis_state, sp.circle_lat, sp.circle_lon, sp.circle_radius_m,
              sp.compromised_until_ms, sp.cold_until_ms, sp.last_known_lat, sp.last_known_lon,
              sp.detained_until_ms, sp.caught_lat, sp.caught_lon,
              sp.lat, sp.lon, sp.accuracy_m, sp.battery, sp.recorded_at, sp.last_seen_ms
       FROM session_players sp
       INNER JOIN players p ON p.player_id = sp.player_id
       INNER JOIN game_sessions gs ON gs.session_id = sp.session_id
       WHERE sp.status IN ('active', 'disconnected', 'detained', 'spectator') AND gs.state IN ('WAITING_LOBBY', 'IN_GAME')
       ORDER BY sp.joined_at ASC`,
    )
    .all<SessionPlayerDbRow>();

  const cutoffMs = nowMs - timeoutMs;
  const bySession = new Map<string, SessionPlayerView[]>();
  const devices: DashboardDevicePin[] = [];
  const stateBySession = new Map<string, SessionState>(
    sessionRows.map((s) => [s.session_id, s.state]),
  );

  for (const rawRow of playersRes.results ?? []) {
    const sessState = stateBySession.get(rawRow.session_id);
    if (!sessState) continue;

    const effectiveStatus: MemberStatus =
      sessState === "IN_GAME" &&
      rawRow.status === "active" &&
      rawRow.last_seen_ms < cutoffMs
        ? "disconnected"
        : rawRow.status;

    const { catch_pin: _omitPin, ...rest } = rawRow;
    const row: SessionPlayerView = { ...rest, status: effectiveStatus };
    const list = bySession.get(row.session_id) ?? [];
    list.push(row);
    bySession.set(row.session_id, list);

    if (
      sessState === "IN_GAME" &&
      row.status !== "detained" &&
      row.status !== "spectator" &&
      row.lat !== null &&
      row.lon !== null
    ) {
      devices.push({
        key: `${row.session_id}:${row.player_id}`,
        session_id: row.session_id,
        session_state: sessState,
        player_id: row.player_id,
        name: row.name,
        role: row.role,
        status: effectiveStatus,
        lat: row.lat,
        lon: row.lon,
        accuracy_m: row.accuracy_m,
        battery: row.battery,
        recorded_at: row.recorded_at ?? new Date(row.last_seen_ms).toISOString(),
        last_seen_ms: row.last_seen_ms,
      });
    }
  }

  const sessions: DashboardSessionSummary[] = sessionRows.map((s) => ({
    session_id: s.session_id,
    host_player_id: s.host_player_id,
    state: s.state,
    game_mode: s.game_mode,
    catch_mode: s.catch_mode,
    sub_phase: s.sub_phase,
    duration_sec: s.duration_sec,
    zone: {
      center_lat: s.zone_center_lat,
      center_lon: s.zone_center_lon,
      radius_m: s.zone_radius_m,
      yellow_zone_m: s.yellow_zone_m,
    },
    created_at: s.created_at,
    started_at: s.started_at,
    players: bySession.get(s.session_id) ?? [],
  }));

  return { sessions, devices };
}

export async function getPlayerLocationHistory(
  db: D1Database,
  sessionId: string,
  playerId: string,
  limit: number,
): Promise<LocationHistoryPoint[]> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 500);
  const res = await db
    .prepare(
      `SELECT id, session_id, player_id, lat, lon, accuracy_m, battery, recorded_at, received_at
       FROM player_location_history
       WHERE session_id = ? AND player_id = ?
       ORDER BY id DESC
       LIMIT ?`,
    )
    .bind(sessionId, playerId, safeLimit)
    .all<LocationHistoryPoint>();

  return res.results ?? [];
}
