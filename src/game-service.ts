import {
  extractPlayerToken,
  generateCatchPin,
  generatePlayerCredentials,
  generateSessionCode,
  hashToken,
} from "./auth";
import {
  applyCatchOutcome,
  createGameSession,
  createPlayer,
  endGameSession,
  getActiveMembershipForPlayer,
  getPlayerByTokenHash,
  getPlayerLocationHistory,
  getSessionPlayerPinRow,
  getSessionRow,
  getSessionSnapshot,
  joinGameSession,
  listActiveSessions,
  markPlayerLeftOrDisconnected,
  recordPlayerLocation,
  recordPlayerTestGps,
  startGameSession,
  updatePlayerRole,
  updateSessionConfig,
} from "./db";
import { classifyZone, haversineDistanceMeters } from "./geo";
import {
  getDcHeadcountGraceMs,
  getDetainedDurationMs,
  getHunterPulseMs,
  getInfectionDetainedDurationMs,
  getRedZoneTimeoutMs,
  getTimeoutMs,
  type DashboardDevicePin,
  type DashboardSessionSummary,
  type Env,
  type PlayerRecord,
  type SessionSnapshot,
  type ZoneStatus,
} from "./types";
import {
  normalizeSessionCode,
  validateCatchPayload,
  validateLocationPayload,
  validatePlayerNamePayload,
  validateRolePayload,
  validateSessionConfigPayload,
} from "./validation";

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function getSessionHubStub(env: Env, sessionId: string): DurableObjectStub {
  return env.LOCATION_HUB.get(env.LOCATION_HUB.idFromName(`session:${sessionId}`));
}

export function getDashboardHubStub(env: Env): DurableObjectStub {
  return env.LOCATION_HUB.get(env.LOCATION_HUB.idFromName("dashboard"));
}

async function postHub(
  getStub: () => DurableObjectStub,
  path: string,
  payload: unknown,
): Promise<void> {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
  try {
    await getStub().fetch(`https://hub.internal${path}`, init);
  } catch {
    // Retry once if the Durable Object instance was recycled/invalidated
    await getStub().fetch(`https://hub.internal${path}`, init);
  }
}

async function parseOptionalJson(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  const text = await request.text();
  if (!text.trim()) {
    return { ok: true, value: null };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, error: "Invalid JSON body" };
  }
}

async function authenticatePlayer(
  request: Request,
  env: Env,
): Promise<{ ok: true; player: PlayerRecord } | { ok: false; response: Response }> {
  const token = extractPlayerToken(request);
  if (!token) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized: missing player token" }, 401),
    };
  }

  const tokenHash = await hashToken(token);
  const player = await getPlayerByTokenHash(env.DB, tokenHash);
  if (!player) {
    return {
      ok: false,
      response: jsonResponse({ error: "Unauthorized: invalid player token" }, 401),
    };
  }

  return { ok: true, player };
}

function toDashboardSummary(snapshot: SessionSnapshot): DashboardSessionSummary {
  return {
    session_id: snapshot.session_id,
    host_player_id: snapshot.host_player_id,
    state: snapshot.state,
    game_mode: snapshot.game_mode,
    catch_mode: snapshot.catch_mode,
    sub_phase: snapshot.sub_phase,
    duration_sec: snapshot.duration_sec,
    zone: snapshot.zone,
    created_at: snapshot.created_at,
    started_at: snapshot.started_at,
    players: snapshot.players,
  };
}

async function syncSessionToHubs(env: Env, sessionId: string): Promise<SessionSnapshot | null> {
  const nowMs = Date.now();
  const timeoutMs = getTimeoutMs(env);
  const dcGraceMs = getDcHeadcountGraceMs(env);
  const redZoneTimeoutMs = getRedZoneTimeoutMs(env);
  const hunterPulseMs = getHunterPulseMs(env);
  const snapshot = await getSessionSnapshot(env.DB, sessionId, timeoutMs, nowMs, {
    dcGraceMs,
    redZoneTimeoutMs,
    hunterPulseMs,
  });
  if (!snapshot) return null;

  await postHub(
    () => getSessionHubStub(env, sessionId),
    "/internal/session/sync",
    snapshot,
  );

  await postHub(
    () => getDashboardHubStub(env),
    "/internal/dashboard/session-changed",
    toDashboardSummary(snapshot),
  );

  return snapshot;
}

// --- Player Identity ---

export async function handleCreatePlayer(request: Request, env: Env): Promise<Response> {
  const parsed = await parseOptionalJson(request);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

  const validated = validatePlayerNamePayload(parsed.value);
  if (!validated.ok) return jsonResponse({ error: validated.error }, 400);

  const nowIso = new Date().toISOString();
  const { playerId, playerToken } = generatePlayerCredentials();
  const tokenHash = await hashToken(playerToken);

  const player = await createPlayer(env.DB, {
    playerId,
    tokenHash,
    name: validated.value.name,
    nowIso,
  });

  return jsonResponse(
    {
      player_id: player.player_id,
      player_token: playerToken,
      name: player.name,
      gps_verified: player.gps_verified,
    },
    201,
  );
}

export async function handleGetMe(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const membership = await getActiveMembershipForPlayer(
    env.DB,
    auth.player.player_id,
    { includeDisconnected: true, includeSpectators: true },
  );
  let session: SessionSnapshot | null = null;
  if (membership) {
    session = await getSessionSnapshot(
      env.DB,
      membership.session_id,
      getTimeoutMs(env),
      Date.now(),
      {
        dcGraceMs: getDcHeadcountGraceMs(env),
        redZoneTimeoutMs: getRedZoneTimeoutMs(env),
        hunterPulseMs: getHunterPulseMs(env),
        viewerPlayerId: auth.player.player_id,
      },
    );
  }

  return jsonResponse({
    player: auth.player,
    session,
  });
}

// --- Pre-Lobby Test GPS Verification ---

export async function handleTestGps(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const parsed = await parseOptionalJson(request);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

  const nowIso = new Date().toISOString();
  const validated = validateLocationPayload(parsed.value, nowIso);
  if (!validated.ok) return jsonResponse({ error: validated.error }, 400);

  await recordPlayerTestGps(env.DB, {
    playerId: auth.player.player_id,
    payload: validated.value,
    nowIso,
  });

  return jsonResponse({
    ok: true,
    player_id: auth.player.player_id,
    gps_verified: true,
    location: validated.value,
  });
}

// --- Game Session Lifecycle ---

export async function handleCreateSession(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  if (!auth.player.gps_verified) {
    return jsonResponse(
      {
        error: "GPS verification required before creating a lobby",
        code: "GPS_NOT_VERIFIED",
      },
      400,
    );
  }

  const existing = await getActiveMembershipForPlayer(env.DB, auth.player.player_id);
  if (existing) {
    return jsonResponse(
      {
        error: `Already in active session ${existing.session_id}; leave it first`,
      },
      409,
    );
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const sessionId = generateSessionCode();

  await createGameSession(env.DB, {
    sessionId,
    hostPlayerId: auth.player.player_id,
    initialLat: auth.player.last_test_lat,
    initialLon: auth.player.last_test_lon,
    initialAccuracy: auth.player.last_test_accuracy,
    nowMs,
    nowIso,
  });

  const snapshot = await syncSessionToHubs(env, sessionId);
  return jsonResponse({ ok: true, session: snapshot }, 201);
}

export async function handleJoinSession(
  request: Request,
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  if (!auth.player.gps_verified) {
    return jsonResponse(
      {
        error: "GPS verification required before joining a lobby",
        code: "GPS_NOT_VERIFIED",
      },
      400,
    );
  }

  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) {
    return jsonResponse({ error: "Invalid session code" }, 400);
  }

  const sessionRow = await getSessionRow(env.DB, sessionId);
  if (!sessionRow) {
    return jsonResponse({ error: "Session not found" }, 404);
  }

  if (sessionRow.state !== "WAITING_LOBBY") {
    return jsonResponse(
      { error: `Cannot join session in state ${sessionRow.state}` },
      409,
    );
  }

  const existing = await getActiveMembershipForPlayer(env.DB, auth.player.player_id);
  if (existing && existing.session_id !== sessionId) {
    return jsonResponse(
      { error: `Already in another active session (${existing.session_id})` },
      409,
    );
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  await joinGameSession(env.DB, {
    sessionId,
    playerId: auth.player.player_id,
    initialLat: auth.player.last_test_lat,
    initialLon: auth.player.last_test_lon,
    initialAccuracy: auth.player.last_test_accuracy,
    nowMs,
    nowIso,
  });

  const snapshot = await syncSessionToHubs(env, sessionId);
  return jsonResponse({ ok: true, session: snapshot });
}

export async function handleSetRole(
  request: Request,
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

  const parsed = await parseOptionalJson(request);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

  const validated = validateRolePayload(parsed.value);
  if (!validated.ok) return jsonResponse({ error: validated.error }, 400);

  const membership = await getActiveMembershipForPlayer(env.DB, auth.player.player_id);
  if (!membership || membership.session_id !== sessionId) {
    return jsonResponse({ error: "Not an active member of this session" }, 403);
  }

  if (membership.session_state !== "WAITING_LOBBY") {
    return jsonResponse({ error: "Roles can only be changed in WAITING_LOBBY" }, 409);
  }

  await updatePlayerRole(env.DB, sessionId, auth.player.player_id, validated.value.role);
  const snapshot = await syncSessionToHubs(env, sessionId);
  return jsonResponse({ ok: true, session: snapshot });
}

export async function handleUpdateSessionConfig(
  request: Request,
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

  const sessionRow = await getSessionRow(env.DB, sessionId);
  if (!sessionRow) return jsonResponse({ error: "Session not found" }, 404);

  if (sessionRow.host_player_id !== auth.player.player_id) {
    return jsonResponse(
      { error: "Only the host can edit game duration and boundaries" },
      403,
    );
  }

  if (sessionRow.state !== "WAITING_LOBBY") {
    return jsonResponse(
      { error: "Game settings can only be changed while in WAITING_LOBBY" },
      409,
    );
  }

  const parsed = await parseOptionalJson(request);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

  const validated = validateSessionConfigPayload(parsed.value);
  if (!validated.ok) return jsonResponse({ error: validated.error }, 400);

  await updateSessionConfig(env.DB, sessionId, validated.value);

  const snapshot = await getSessionSnapshot(
    env.DB,
    sessionId,
    getTimeoutMs(env),
    Date.now(),
    {
      dcGraceMs: getDcHeadcountGraceMs(env),
      redZoneTimeoutMs: getRedZoneTimeoutMs(env),
      hunterPulseMs: getHunterPulseMs(env),
    },
  );

  if (snapshot) {
    // Send compact (~105-byte) zone/duration/mode delta to the session room instead of the full snapshot
    await postHub(() => getSessionHubStub(env, sessionId), "/internal/session/zone", {
      lat: snapshot.zone.center_lat,
      lon: snapshot.zone.center_lon,
      r: snapshot.zone.radius_m,
      y: snapshot.zone.yellow_zone_m,
      d: snapshot.duration_sec,
      h: snapshot.hide_time_sec,
      cm: snapshot.catch_mode,
      id_sec: snapshot.infection_detained_sec,
    });
    await postHub(
      () => getDashboardHubStub(env),
      "/internal/dashboard/session-changed",
      toDashboardSummary(snapshot),
    );
  }

  return jsonResponse({ ok: true, session: snapshot });
}

export async function handleStartSession(
  request: Request,
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

  const sessionRow = await getSessionRow(env.DB, sessionId);
  if (!sessionRow) return jsonResponse({ error: "Session not found" }, 404);

  if (sessionRow.host_player_id !== auth.player.player_id) {
    return jsonResponse({ error: "Only the host can start the game" }, 403);
  }

  if (sessionRow.state !== "WAITING_LOBBY") {
    return jsonResponse({ error: `Session is already ${sessionRow.state}` }, 409);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const hideEndsAtMs = nowMs + sessionRow.hide_time_sec * 1000;

  // Generate private 4-digit catch PIN for every Runner in the session
  const preSnap = await getSessionSnapshot(
    env.DB,
    sessionId,
    getTimeoutMs(env),
    nowMs,
  );
  const runnerPins = (preSnap?.players ?? [])
    .filter((p) => p.role === "runner")
    .map((p) => ({ playerId: p.player_id, pin: generateCatchPin() }));

  await startGameSession(env.DB, sessionId, hideEndsAtMs, runnerPins, nowMs, nowIso);

  const snapshot = await syncSessionToHubs(env, sessionId);
  await postHub(() => getSessionHubStub(env, sessionId), "/internal/session/event", {
    event_type: "hiding_started",
    message: `Match started! Runners have ${sessionRow.hide_time_sec}s to hide.`,
  });

  // Publish initial pins to global dashboard for players who already have their test GPS coords
  if (snapshot) {
    for (const p of snapshot.players) {
      if (p.lat !== null && p.lon !== null) {
        const pin: DashboardDevicePin = {
          key: `${snapshot.session_id}:${p.player_id}`,
          session_id: snapshot.session_id,
          session_state: "IN_GAME",
          player_id: p.player_id,
          name: p.name,
          role: p.role,
          status: p.status,
          lat: p.lat,
          lon: p.lon,
          accuracy_m: p.accuracy_m,
          battery: p.battery,
          recorded_at: p.recorded_at ?? nowIso,
          last_seen_ms: p.last_seen_ms,
        };
        await postHub(
          () => getDashboardHubStub(env),
          "/internal/dashboard/device-update",
          pin,
        );
      }
    }
  }

  const hostPin = runnerPins.find((r) => r.playerId === auth.player.player_id)?.pin;
  const hostSession =
    snapshot && hostPin
      ? {
          ...snapshot,
          players: snapshot.players.map((p) =>
            p.player_id === auth.player.player_id ? { ...p, catch_pin: hostPin } : p,
          ),
        }
      : snapshot;

  return jsonResponse({ ok: true, session: hostSession });
}

export async function handleCatchPlayer(
  request: Request,
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

  const parsed = await parseOptionalJson(request);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

  const validated = validateCatchPayload(parsed.value);
  if (!validated.ok) return jsonResponse({ error: validated.error }, 400);

  const membership = await getActiveMembershipForPlayer(
    env.DB,
    auth.player.player_id,
    { includeDisconnected: true },
  );
  if (!membership || membership.session_id !== sessionId) {
    return jsonResponse({ error: "Not an active member of this session" }, 403);
  }
  if (membership.session_state !== "IN_GAME") {
    return jsonResponse({ error: "Match is not active" }, 409);
  }
  if (membership.sub_phase !== "SEEKING") {
    return jsonResponse(
      { error: "Cannot catch players during the HIDING phase" },
      409,
    );
  }
  if (membership.role !== "hunter") {
    return jsonResponse({ error: "Only Hunters can catch Runners" }, 403);
  }

  const target = await getSessionPlayerPinRow(
    env.DB,
    sessionId,
    validated.value.target_player_id,
  );
  if (
    !target ||
    target.role !== "runner" ||
    target.status === "detained" ||
    target.status === "spectator" ||
    target.status === "left" ||
    target.status === "disqualified"
  ) {
    return jsonResponse({ error: "Target is not an active Runner" }, 404);
  }
  if (!target.catch_pin || target.catch_pin !== validated.value.pin) {
    return jsonResponse({ error: "Invalid 4-digit Catch PIN" }, 400);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const detainedUntilMs =
    membership.catch_mode === "infection"
      ? nowMs +
        getInfectionDetainedDurationMs(env, membership.infection_detained_sec)
      : nowMs + getDetainedDurationMs(env);

  await applyCatchOutcome(
    env.DB,
    sessionId,
    target.player_id,
    membership.catch_mode,
    target.lat,
    target.lon,
    detainedUntilMs,
    nowIso,
  );

  await postHub(() => getSessionHubStub(env, sessionId), "/internal/session/caught", {
    session_id: sessionId,
    catcher_id: auth.player.player_id,
    catcher_name: auth.player.name,
    target_id: target.player_id,
    target_name: target.name,
    catch_mode: membership.catch_mode,
    caught_lat: target.lat,
    caught_lon: target.lon,
    detained_until_ms: detainedUntilMs,
  });

  // Target is now detained in both elimination and infection modes -> remove live pin from dashboard
  await postHub(
    () => getDashboardHubStub(env),
    "/internal/dashboard/device-removed",
    {
      key: `${sessionId}:${target.player_id}`,
      session_id: sessionId,
      player_id: target.player_id,
    },
  );

  const updated = await syncSessionToHubs(env, sessionId);

  // Check Runner headcount after catch -> if 0 Runners left, Hunters win!
  let matchEnded = false;
  if (updated && updated.headcount.runners === 0) {
    matchEnded = true;
    await endGameSession(env.DB, sessionId, nowIso);
    await postHub(
      () => getSessionHubStub(env, sessionId),
      "/internal/session/match-ended",
      {
        session_id: sessionId,
        winner: "hunters",
        reason: "All Runners have been caught! Hunters win!",
      },
    );
    await postHub(
      () => getDashboardHubStub(env),
      "/internal/dashboard/session-removed",
      { session_id: sessionId },
    );
  }

  return jsonResponse({
    ok: true,
    catch_mode: membership.catch_mode,
    target_id: target.player_id,
    match_ended: matchEnded,
    winner: matchEnded ? "hunters" : null,
  });
}

export async function handleLeaveSession(
  request: Request,
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

  const membership = await getActiveMembershipForPlayer(
    env.DB,
    auth.player.player_id,
    { includeDisconnected: true },
  );
  if (!membership || membership.session_id !== sessionId) {
    return jsonResponse({ error: "Not an active member of this session" }, 403);
  }

  const nowIso = new Date().toISOString();

  // In WAITING_LOBBY, host leaving disbands the lobby.
  // In IN_GAME, leaving decrements the player's role headcount and triggers win-condition checks.
  if (
    membership.session_state === "WAITING_LOBBY" &&
    membership.host_player_id === auth.player.player_id
  ) {
    return terminateSession(env, sessionId, "Host left the session", nowIso);
  }

  await markPlayerLeftOrDisconnected(
    env.DB,
    sessionId,
    auth.player.player_id,
    "left",
    nowIso,
  );

  await postHub(() => getSessionHubStub(env, sessionId), "/internal/session/left", {
    session_id: sessionId,
    player_id: auth.player.player_id,
  });

  await postHub(
    () => getDashboardHubStub(env),
    "/internal/dashboard/device-removed",
    {
      key: `${sessionId}:${auth.player.player_id}`,
      session_id: sessionId,
      player_id: auth.player.player_id,
    },
  );

  // Only sync if the match did not already end from the win-condition check
  const rowAfter = await getSessionRow(env.DB, sessionId);
  if (rowAfter && rowAfter.state !== "ENDED") {
    await syncSessionToHubs(env, sessionId);
  }
  return jsonResponse({ ok: true, session_id: sessionId });
}

export async function handleEndSession(
  request: Request,
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

  const sessionRow = await getSessionRow(env.DB, sessionId);
  if (!sessionRow) return jsonResponse({ error: "Session not found" }, 404);

  if (sessionRow.host_player_id !== auth.player.player_id) {
    return jsonResponse({ error: "Only the host can end/disband this session" }, 403);
  }

  return terminateSession(env, sessionId, "Session ended by host", new Date().toISOString());
}

async function terminateSession(
  env: Env,
  sessionId: string,
  reason: string,
  nowIso: string,
): Promise<Response> {
  const before = await getSessionSnapshot(env.DB, sessionId, getTimeoutMs(env), Date.now());
  await endGameSession(env.DB, sessionId, nowIso);

  await getSessionHubStub(env, sessionId).fetch(
    "https://hub.internal/internal/session/ended",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, reason }),
    },
  );

  const dashboardStub = getDashboardHubStub(env);
  if (before) {
    for (const p of before.players) {
      await dashboardStub.fetch("https://hub.internal/internal/dashboard/device-removed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: `${sessionId}:${p.player_id}`,
          session_id: sessionId,
          player_id: p.player_id,
        }),
      });
    }
  }

  await dashboardStub.fetch("https://hub.internal/internal/dashboard/session-removed", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId }),
  });

  return jsonResponse({ ok: true, session_id: sessionId, state: "ENDED" });
}

// --- In-Game Continuous GPS Push (Identity = session_id + player_id via player_token; NO API_TOKEN) ---
// If a player was previously DC'd (status = 'disconnected'), sending a valid GPS push
// automatically reinstates them to status = 'active' with their same session/role/info.

export async function handleLocationPush(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const membership = await getActiveMembershipForPlayer(
    env.DB,
    auth.player.player_id,
    { includeDisconnected: true },
  );
  if (!membership) {
    return jsonResponse(
      { error: "Forbidden: player is not in an active session" },
      403,
    );
  }

  if (membership.session_state !== "IN_GAME") {
    return jsonResponse(
      {
        error: `GPS streaming is only accepted while IN_GAME (current state: ${membership.session_state})`,
      },
      409,
    );
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const redZoneTimeoutMs = getRedZoneTimeoutMs(env);

  const parsed = await parseOptionalJson(request);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);

  const validated = validateLocationPayload(parsed.value, nowIso);
  if (!validated.ok) return jsonResponse({ error: validated.error }, 400);

  // Evaluate circular Play Zone / Yellow Zone / Red Zone
  let zoneStatus: ZoneStatus = "PLAY_ZONE";
  let distanceFromCenterM: number | null = null;
  if (
    membership.zone_center_lat !== null &&
    membership.zone_center_lon !== null
  ) {
    distanceFromCenterM = haversineDistanceMeters(
      membership.zone_center_lat,
      membership.zone_center_lon,
      validated.value.lat,
      validated.value.lon,
    );
    zoneStatus = classifyZone(
      distanceFromCenterM,
      membership.zone_radius_m,
      membership.yellow_zone_m,
    );
  }

  // Red Zone timer logic:
  // if in red zone -> if timer != null check time left (kick if <= 0); else start timer
  // if back inside play/yellow zone -> clear timer
  let redZoneEnteredAtMs: number | null = null;
  if (zoneStatus === "RED_ZONE") {
    if (membership.red_zone_entered_at_ms !== null) {
      const timeLeftMs =
        membership.red_zone_entered_at_ms + redZoneTimeoutMs - nowMs;
      if (timeLeftMs <= 0) {
        await markPlayerLeftOrDisconnected(
          env.DB,
          membership.session_id,
          auth.player.player_id,
          "disqualified",
          nowIso,
        );
        await postHub(
          () => getSessionHubStub(env, membership.session_id),
          "/internal/session/disqualified",
          {
            session_id: membership.session_id,
            player_id: auth.player.player_id,
            reason: "Disqualified: stayed in Red Zone past timeout",
          },
        );
        await postHub(
          () => getDashboardHubStub(env),
          "/internal/dashboard/device-removed",
          {
            key: `${membership.session_id}:${auth.player.player_id}`,
            session_id: membership.session_id,
            player_id: auth.player.player_id,
          },
        );
        const rowAfter = await getSessionRow(env.DB, membership.session_id);
        if (rowAfter && rowAfter.state !== "ENDED") {
          await syncSessionToHubs(env, membership.session_id);
        }
        return jsonResponse(
          {
            error: "Disqualified from session: stayed in Red Zone past timeout",
            code: "RED_ZONE_DISQUALIFIED",
          },
          403,
        );
      }
      redZoneEnteredAtMs = membership.red_zone_entered_at_ms;
    } else {
      redZoneEnteredAtMs = nowMs;
    }
  }

  const wasDisconnected = membership.status === "disconnected";

  const playerView = await recordPlayerLocation(env.DB, {
    sessionId: membership.session_id,
    playerId: auth.player.player_id,
    name: auth.player.name,
    role: membership.role,
    zoneStatus,
    redZoneEnteredAtMs,
    runnerVisState: membership.runner_vis_state,
    circleLat: membership.circle_lat,
    circleLon: membership.circle_lon,
    circleRadiusM: membership.circle_radius_m,
    compromisedUntilMs: membership.compromised_until_ms,
    coldUntilMs: membership.cold_until_ms,
    lastKnownLat: membership.last_known_lat,
    lastKnownLon: membership.last_known_lon,
    payload: validated.value,
    nowMs,
    nowIso,
  });

  const hubRes = await getSessionHubStub(env, membership.session_id).fetch(
    "https://hub.internal/internal/session/location",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(playerView),
    },
  );
  const hubData = (await hubRes.json().catch(() => ({}))) as {
    vis_state?: string;
    compromised_until_ms?: number | null;
    compromised_duration_sec?: number | null;
  };

  const pin: DashboardDevicePin = {
    key: `${membership.session_id}:${auth.player.player_id}`,
    session_id: membership.session_id,
    session_state: "IN_GAME",
    player_id: auth.player.player_id,
    name: auth.player.name,
    role: membership.role,
    status: "active",
    lat: playerView.lat!,
    lon: playerView.lon!,
    accuracy_m: playerView.accuracy_m,
    battery: playerView.battery,
    recorded_at: playerView.recorded_at!,
    last_seen_ms: nowMs,
  };

  await postHub(
    () => getDashboardHubStub(env),
    "/internal/dashboard/device-update",
    pin,
  );

  if (wasDisconnected) {
    await syncSessionToHubs(env, membership.session_id);
  }

  return jsonResponse({
    ok: true,
    reinstated: wasDisconnected,
    zone_status: zoneStatus,
    distance_m: distanceFromCenterM !== null ? Math.round(distanceFromCenterM) : null,
    red_zone_entered_at_ms: redZoneEnteredAtMs,
    red_zone_timeout_ms: redZoneTimeoutMs,
    runner_vis_state: hubData.vis_state ?? playerView.runner_vis_state,
    compromised_until_ms: hubData.compromised_until_ms ?? playerView.compromised_until_ms,
    compromised_duration_sec: hubData.compromised_duration_sec ?? null,
    player: playerView,
  });
}

export async function handleDisconnect(request: Request, env: Env): Promise<Response> {
  const auth = await authenticatePlayer(request, env);
  if (!auth.ok) return auth.response;

  const membership = await getActiveMembershipForPlayer(env.DB, auth.player.player_id);
  if (!membership) {
    return jsonResponse({ ok: true, disconnected: false });
  }

  const nowIso = new Date().toISOString();
  await markPlayerLeftOrDisconnected(
    env.DB,
    membership.session_id,
    auth.player.player_id,
    "disconnected",
    nowIso,
  );

  await postHub(
    () => getSessionHubStub(env, membership.session_id),
    "/internal/session/disconnect",
    {
      session_id: membership.session_id,
      player_id: auth.player.player_id,
    },
  );

  await postHub(
    () => getDashboardHubStub(env),
    "/internal/dashboard/device-status",
    {
      key: `${membership.session_id}:${auth.player.player_id}`,
      session_id: membership.session_id,
      player_id: auth.player.player_id,
      status: "disconnected",
    },
  );

  await syncSessionToHubs(env, membership.session_id);
  return jsonResponse({
    ok: true,
    session_id: membership.session_id,
    player_id: auth.player.player_id,
  });
}

// --- Read / Browse / Dashboard Endpoints ---

export async function handleListSessions(env: Env): Promise<Response> {
  const { sessions } = await listActiveSessions(env.DB, getTimeoutMs(env), Date.now());
  return jsonResponse({ sessions });
}

export async function handleGetSession(
  env: Env,
  rawSessionId: string,
): Promise<Response> {
  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

  const snapshot = await getSessionSnapshot(
    env.DB,
    sessionId,
    getTimeoutMs(env),
    Date.now(),
    {
      dcGraceMs: getDcHeadcountGraceMs(env),
      redZoneTimeoutMs: getRedZoneTimeoutMs(env),
      hunterPulseMs: getHunterPulseMs(env),
    },
  );
  if (!snapshot) return jsonResponse({ error: "Session not found" }, 404);
  return jsonResponse({ session: snapshot });
}

export async function handleDashboardOverview(env: Env): Promise<Response> {
  const timeoutMs = getTimeoutMs(env);
  const { sessions, devices } = await listActiveSessions(env.DB, timeoutMs, Date.now());
  return jsonResponse({ sessions, devices, timeout_ms: timeoutMs });
}

export async function handlePlayerHistory(
  env: Env,
  rawSessionId: string,
  playerId: string,
  limitParam: string | null,
): Promise<Response> {
  const sessionId = normalizeSessionCode(rawSessionId);
  if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);
  const limit = Number.isFinite(Number(limitParam)) ? Number(limitParam) : 100;
  const points = await getPlayerLocationHistory(env.DB, sessionId, playerId, limit);
  return jsonResponse({ session_id: sessionId, player_id: playerId, points });
}
