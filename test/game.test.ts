import { env, SELF } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DashboardWsMessage, SessionWsMessage } from "../src/types";

interface TestEnv {
  DB: D1Database;
  TEST_INIT_SQL: string;
}

const testEnv = env as unknown as TestEnv;

async function postJson(path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return SELF.fetch(`https://example.com${path}`, {
    method: "POST",
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function createVerifiedPlayer(name: string, lat = 20.355, lon = 85.818) {
  const res = await postJson("/api/players", { name });
  expect(res.status).toBe(201);
  const player = (await res.json()) as { player_id: string; player_token: string; name: string };

  const gpsRes = await postJson(
    "/tracker/api/gps/test",
    { lat, lon, accuracy_m: 6.0, battery: 90 },
    player.player_token,
  );
  expect(gpsRes.status).toBe(200);
  return player;
}

function waitForWsMessage<T>(
  ws: WebSocket,
  predicate: (msg: T) => boolean,
  timeoutMs = 4000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timed out waiting for WebSocket message"));
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      const parsed = JSON.parse(String(event.data)) as T;
      if (predicate(parsed)) {
        clearTimeout(timer);
        ws.removeEventListener("message", onMessage);
        resolve(parsed);
      }
    };
    ws.addEventListener("message", onMessage);
  });
}

describe("Runs game session lifecycle, GPS rules & dashboard", () => {
  beforeAll(async () => {
    const statements = testEnv.TEST_INIT_SQL.split(";")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sql of statements) {
      try {
        await testEnv.DB.prepare(sql).run();
      } catch (err) {
        if (!String(err).includes("duplicate column name")) {
          throw err;
        }
      }
    }
  });

  beforeEach(async () => {
    await testEnv.DB.prepare("DELETE FROM player_location_history").run();
    await testEnv.DB.prepare("DELETE FROM session_players").run();
    await testEnv.DB.prepare("DELETE FROM game_sessions").run();
    await testEnv.DB.prepare("DELETE FROM players").run();
  });

  it("enforces test GPS verification before creating or joining a lobby, and blocks GPS polling while in WAITING_LOBBY", async () => {
    const unverifiedRes = await postJson("/api/players", { name: "NoGpsYet" });
    const unverified = (await unverifiedRes.json()) as {
      player_id: string;
      player_token: string;
    };

    // Cannot create session before 1 test GPS fix succeeds
    const blockedCreate = await postJson("/api/sessions", undefined, unverified.player_token);
    expect(blockedCreate.status).toBe(400);
    const blockedBody = (await blockedCreate.json()) as { code?: string };
    expect(blockedBody.code).toBe("GPS_NOT_VERIFIED");

    // Verify test GPS -> now creating lobby succeeds
    const testGps = await postJson(
      "/tracker/api/gps/test",
      { lat: 20.3555, lon: 85.8189, accuracy_m: 8 },
      unverified.player_token,
    );
    expect(testGps.status).toBe(200);

    const createdRes = await postJson("/api/sessions", undefined, unverified.player_token);
    expect(createdRes.status).toBe(201);
    const { session } = (await createdRes.json()) as {
      session: { session_id: string; state: string };
    };
    expect(session.state).toBe("WAITING_LOBBY");

    // Continuous GPS polling is rejected while in WAITING_LOBBY
    const lobbyPoll = await postJson(
      "/tracker/api/location",
      { lat: 20.3556, lon: 85.819 },
      unverified.player_token,
    );
    expect(lobbyPoll.status).toBe(409);

    // Unverified second player cannot join until they pass test GPS
    const p2Res = await postJson("/api/players", { name: "Bob" });
    const p2 = (await p2Res.json()) as { player_token: string };
    const blockedJoin = await postJson(
      `/api/sessions/${session.session_id}/join`,
      undefined,
      p2.player_token,
    );
    expect(blockedJoin.status).toBe(400);
  });

  it("isolates live map updates per session while streaming all sessions & pins to /ws/dashboard", async () => {
    const alice = await createVerifiedPlayer("Alice");
    const bob = await createVerifiedPlayer("Bob");
    const charlie = await createVerifiedPlayer("Charlie");

    // Session A: Alice (host) + Bob
    const sessARes = await postJson("/api/sessions", undefined, alice.player_token);
    const sessA = ((await sessARes.json()) as { session: { session_id: string } }).session;
    await postJson(`/api/sessions/${sessA.session_id}/join`, undefined, bob.player_token);

    // Non-host cannot start
    const nonHostStart = await postJson(
      `/api/sessions/${sessA.session_id}/start`,
      undefined,
      bob.player_token,
    );
    expect(nonHostStart.status).toBe(403);

    // Role change in lobby
    const roleRes = await postJson(
      `/api/sessions/${sessA.session_id}/role`,
      { role: "hunter" },
      bob.player_token,
    );
    expect(roleRes.status).toBe(200);

    // Session B: Charlie (separate session, stays in WAITING_LOBBY)
    const sessBRes = await postJson("/api/sessions", undefined, charlie.player_token);
    const sessB = ((await sessBRes.json()) as { session: { session_id: string } }).session;

    // Connect WebSocket to Session A and Global Dashboard
    const wsARes = await SELF.fetch(`https://example.com/ws/sessions/${sessA.session_id}`, {
      headers: { Upgrade: "websocket" },
    });
    expect(wsARes.status).toBe(101);
    const wsA = wsARes.webSocket!;
    wsA.accept();
    const snapA = await waitForWsMessage<SessionWsMessage>(
      wsA,
      (m) => m.type === "session_snapshot",
    );
    expect(snapA.type).toBe("session_snapshot");
    if (snapA.type === "session_snapshot") {
      expect(snapA.session.players.map((p) => p.player_id)).not.toContain(charlie.player_id);
    }

    const wsDashRes = await SELF.fetch("https://example.com/ws/dashboard", {
      headers: { Upgrade: "websocket" },
    });
    expect(wsDashRes.status).toBe(101);
    const wsDash = wsDashRes.webSocket!;
    wsDash.accept();
    const dashSnap = await waitForWsMessage<DashboardWsMessage>(
      wsDash,
      (m) => m.type === "dashboard_snapshot",
    );
    expect(dashSnap.type).toBe("dashboard_snapshot");
    if (dashSnap.type === "dashboard_snapshot") {
      const ids = dashSnap.sessions.map((s) => s.session_id);
      expect(ids).toContain(sessA.session_id);
      expect(ids).toContain(sessB.session_id);
    }

    // Host starts Session A -> transitions to IN_GAME
    const startA = await postJson(
      `/api/sessions/${sessA.session_id}/start`,
      undefined,
      alice.player_token,
    );
    expect(startA.status).toBe(200);

    // Alice pushes GPS -> received on both Session A WS and Global Dashboard WS
    const locSessionPromise = waitForWsMessage<SessionWsMessage>(
      wsA,
      (m) => m.type === "location_update" && m.player.player_id === alice.player_id,
    );
    const locDashPromise = waitForWsMessage<DashboardWsMessage>(
      wsDash,
      (m) => m.type === "device_update" && m.device.key === `${sessA.session_id}:${alice.player_id}`,
    );

    const pushRes = await postJson(
      "/tracker/api/location",
      { lat: 20.361, lon: 85.822, accuracy_m: 4.2, battery: 77 },
      alice.player_token,
    );
    expect(pushRes.status).toBe(200);

    await locSessionPromise;
    const dashUpdate = await locDashPromise;
    expect(dashUpdate.type).toBe("device_update");

    // Verify history stored under (session_id, player_id)
    const histRes = await SELF.fetch(
      `https://example.com/api/sessions/${sessA.session_id}/players/${alice.player_id}/history`,
    );
    expect(histRes.status).toBe(200);
    const histBody = (await histRes.json()) as { points: Array<{ lat: number }> };
    expect(histBody.points).toHaveLength(1);
    expect(histBody.points[0].lat).toBe(20.361);

    wsA.close();
    wsDash.close();
  });

  it("marks idle IN_GAME players DC (kept grayed out), auto-reinstates them when GPS resumes, and removes them only on Leave", async () => {
    const host = await createVerifiedPlayer("HostAlice");
    const runner = await createVerifiedPlayer("RunnerBob");

    const created = await postJson("/api/sessions", undefined, host.player_token);
    const { session } = (await created.json()) as { session: { session_id: string } };
    await postJson(`/api/sessions/${session.session_id}/join`, undefined, runner.player_token);

    const started = await postJson(
      `/api/sessions/${session.session_id}/start`,
      undefined,
      host.player_token,
    );
    expect(started.status).toBe(200);

    const wsRes = await SELF.fetch(`https://example.com/ws/sessions/${session.session_id}`, {
      headers: { Upgrade: "websocket" },
    });
    const ws = wsRes.webSocket!;
    ws.accept();
    await waitForWsMessage<SessionWsMessage>(ws, (m) => m.type === "session_snapshot");

    // Push inside the 300m play zone (centered at host's 20.355, 85.818)
    const pushRes = await postJson(
      "/tracker/api/location",
      { lat: 20.3551, lon: 85.8181 },
      runner.player_token,
    );
    expect(pushRes.status).toBe(200);

    // 1. Wait for real DO alarm after DEVICE_TIMEOUT_MS (2000ms) -> DC status
    const dcMsg = await waitForWsMessage<SessionWsMessage>(
      ws,
      (m) => m.type === "player_disconnected" && m.player_id === runner.player_id,
      4500,
    );
    expect(dcMsg).toEqual({
      type: "player_disconnected",
      session_id: session.session_id,
      player_id: runner.player_id,
    });

    // DC'd player still remains in session snapshot & dashboard with status='disconnected' (grayed out on map)
    const snapRes = await SELF.fetch(`https://example.com/api/sessions/${session.session_id}`);
    const snapBody = (await snapRes.json()) as {
      session: { players: Array<{ player_id: string; status: string; role: string }> };
    };
    const dcPlayer = snapBody.session.players.find((p) => p.player_id === runner.player_id);
    expect(dcPlayer).toBeDefined();
    expect(dcPlayer?.status).toBe("disconnected");
    expect(dcPlayer?.role).toBe("runner");

    // 2. Same player resumes sending GPS -> automatically reinstated with same info
    const rejoinLocPromise = waitForWsMessage<SessionWsMessage>(
      ws,
      (m) =>
        m.type === "location_update" &&
        m.player.player_id === runner.player_id &&
        m.player.status === "active",
    );
    const rejoinRes = await postJson(
      "/tracker/api/location",
      { lat: 20.3552, lon: 85.8182, battery: 75 },
      runner.player_token,
    );
    expect(rejoinRes.status).toBe(200);
    const rejoinBody = (await rejoinRes.json()) as {
      ok: boolean;
      reinstated: boolean;
      player: { session_id: string; player_id: string; role: string; status: string; name: string };
    };
    expect(rejoinBody.reinstated).toBe(true);
    expect(rejoinBody.player.session_id).toBe(session.session_id);
    expect(rejoinBody.player.role).toBe("runner");
    expect(rejoinBody.player.name).toBe("RunnerBob");
    expect(rejoinBody.player.status).toBe("active");
    await rejoinLocPromise;

    // 3. Explicit Leave removes player from map and blocks further GPS pushes
    const leftPromise = waitForWsMessage<SessionWsMessage>(
      ws,
      (m) => m.type === "player_left" && m.player_id === runner.player_id,
    );
    const leaveRes = await postJson(
      `/api/sessions/${session.session_id}/leave`,
      undefined,
      runner.player_token,
    );
    expect(leaveRes.status).toBe(200);
    await leftPromise;

    const afterLeave = await postJson(
      "/tracker/api/location",
      { lat: 20.353, lon: 85.813 },
      runner.player_token,
    );
    expect(afterLeave.status).toBe(403);

    ws.close();
  });

  it("lets only the host edit boundary/duration, warns in Yellow Zone, and kicks after Red Zone timer expires", async () => {
    // Host GPS test fix becomes initial center (20.3555, 85.8189)
    const host = await createVerifiedPlayer("ZoneHost", 20.3555, 85.8189);
    const runner = await createVerifiedPlayer("ZoneRunner", 20.3555, 85.8189);

    const createdRes = await postJson("/api/sessions", undefined, host.player_token);
    const created = (await createdRes.json()) as {
      session: {
        session_id: string;
        duration_sec: number;
        zone: { center_lat: number; center_lon: number; radius_m: number; yellow_zone_m: number };
      };
    };
    const sid = created.session.session_id;
    expect(created.session.zone.center_lat).toBe(20.3555);
    expect(created.session.zone.center_lon).toBe(85.8189);
    expect(created.session.zone.radius_m).toBe(300);
    expect(created.session.zone.yellow_zone_m).toBe(25);
    expect(created.session.duration_sec).toBe(900);

    await postJson(`/api/sessions/${sid}/join`, undefined, runner.player_token);

    // Non-host cannot edit config
    const nonHostConfig = await postJson(
      `/api/sessions/${sid}/config`,
      { zone_radius_m: 200 },
      runner.player_token,
    );
    expect(nonHostConfig.status).toBe(403);

    // Real-time low-latency WS zone_preview streaming: Host -> Non-Host (~62 bytes)
    const hostWsRes = await SELF.fetch(
      `https://example.com/ws/sessions/${sid}?token=${host.player_token}`,
      { headers: { Upgrade: "websocket" } },
    );
    const runnerWsRes = await SELF.fetch(
      `https://example.com/ws/sessions/${sid}?token=${runner.player_token}`,
      { headers: { Upgrade: "websocket" } },
    );
    const hostWs = hostWsRes.webSocket!;
    const runnerWs = runnerWsRes.webSocket!;
    hostWs.accept();
    runnerWs.accept();
    await waitForWsMessage<SessionWsMessage>(hostWs, (m) => m.type === "session_snapshot");
    await waitForWsMessage<SessionWsMessage>(runnerWs, (m) => m.type === "session_snapshot");

    const previewPromise = waitForWsMessage<SessionWsMessage>(
      runnerWs,
      (m) => m.type === "zone_preview",
    );
    hostWs.send(JSON.stringify({ type: "zone_preview", lat: 20.36, lon: 85.82, r: 450 }));
    const previewMsg = await previewPromise;
    expect(previewMsg).toEqual({ type: "zone_preview", lat: 20.36, lon: 85.82, r: 450 });
    expect(JSON.stringify(previewMsg).length).toBeLessThan(80);

    // Host commits final config -> runner receives compact zone_updated frame
    const zoneUpdatedPromise = waitForWsMessage<SessionWsMessage>(
      runnerWs,
      (m) => m.type === "zone_updated",
    );
    const hostConfig = await postJson(
      `/api/sessions/${sid}/config`,
      {
        duration_sec: 600,
        zone_center_lat: 20.3555,
        zone_center_lon: 85.8189,
        zone_radius_m: 200,
      },
      host.player_token,
    );
    expect(hostConfig.status).toBe(200);
    const updatedMsg = await zoneUpdatedPromise;
    expect(updatedMsg).toEqual({
      type: "zone_updated",
      lat: 20.3555,
      lon: 85.8189,
      r: 200,
      y: 25,
      d: 600,
      h: 120,
      cm: "elimination",
      id_sec: 60,
    });
    expect(JSON.stringify(updatedMsg).length).toBeLessThan(130);
    hostWs.close();
    runnerWs.close();

    // Start match
    const started = await postJson(`/api/sessions/${sid}/start`, undefined, host.player_token);
    expect(started.status).toBe(200);

    const wsRes = await SELF.fetch(`https://example.com/ws/sessions/${sid}`, {
      headers: { Upgrade: "websocket" },
    });
    const ws = wsRes.webSocket!;
    ws.accept();
    await waitForWsMessage<SessionWsMessage>(ws, (m) => m.type === "session_snapshot");

    // 1. Inside Play Zone (0m from center)
    const playPush = await postJson(
      "/tracker/api/location",
      { lat: 20.3555, lon: 85.8189 },
      runner.player_token,
    );
    const playBody = (await playPush.json()) as {
      zone_status: string;
      red_zone_entered_at_ms: number | null;
    };
    expect(playBody.zone_status).toBe("PLAY_ZONE");
    expect(playBody.red_zone_entered_at_ms).toBeNull();

    // 2. Inside Yellow Zone (~211m north of center: 200m < 211m <= 225m)
    const yellowPush = await postJson(
      "/tracker/api/location",
      { lat: 20.3574, lon: 85.8189 },
      runner.player_token,
    );
    const yellowBody = (await yellowPush.json()) as {
      zone_status: string;
      red_zone_entered_at_ms: number | null;
    };
    expect(yellowBody.zone_status).toBe("YELLOW_ZONE");
    expect(yellowBody.red_zone_entered_at_ms).toBeNull();

    // 3. Enters Red Zone (~333m north) -> starts timer
    const redPush1 = await postJson(
      "/tracker/api/location",
      { lat: 20.3585, lon: 85.8189 },
      runner.player_token,
    );
    const redBody1 = (await redPush1.json()) as {
      zone_status: string;
      red_zone_entered_at_ms: number | null;
    };
    expect(redBody1.zone_status).toBe("RED_ZONE");
    expect(redBody1.red_zone_entered_at_ms).not.toBeNull();

    // 4. Still in Red Zone shortly after -> timer is preserved (NOT reset)
    const redPush2 = await postJson(
      "/tracker/api/location",
      { lat: 20.3586, lon: 85.8189 },
      runner.player_token,
    );
    const redBody2 = (await redPush2.json()) as {
      red_zone_entered_at_ms: number | null;
    };
    expect(redBody2.red_zone_entered_at_ms).toBe(redBody1.red_zone_entered_at_ms);

    // 5. Returns to Play Zone -> clears timer
    const backSafe = await postJson(
      "/tracker/api/location",
      { lat: 20.3555, lon: 85.8189 },
      runner.player_token,
    );
    const backBody = (await backSafe.json()) as {
      zone_status: string;
      red_zone_entered_at_ms: number | null;
    };
    expect(backBody.zone_status).toBe("PLAY_ZONE");
    expect(backBody.red_zone_entered_at_ms).toBeNull();

    // 6. Re-enters Red Zone and stays past RED_ZONE_TIMEOUT_MS (1500ms in test config) -> disqualified by DO alarm
    const dqPromise = waitForWsMessage<SessionWsMessage>(
      ws,
      (m) => m.type === "player_disqualified" && m.player_id === runner.player_id,
      4000,
    );
    const huntersWinPromise = waitForWsMessage<SessionWsMessage>(
      ws,
      (m) => m.type === "match_ended" && m.winner === "hunters",
      4000,
    );
    await postJson(
      "/tracker/api/location",
      { lat: 20.359, lon: 85.8189 },
      runner.player_token,
    );
    const dqMsg = await dqPromise;
    expect(dqMsg.type).toBe("player_disqualified");
    if (dqMsg.type === "player_disqualified") {
      expect(dqMsg.name).toBe(runner.name);
      expect(dqMsg.role).toBe("runner");
      expect(dqMsg.lat).toBeCloseTo(20.359, 4);
      expect(dqMsg.lon).toBeCloseTo(85.8189, 4);
    }
    await huntersWinPromise;

    // Disqualified player cannot push GPS anymore (403)
    const afterDq = await postJson(
      "/tracker/api/location",
      { lat: 20.3555, lon: 85.8189 },
      runner.player_token,
    );
    expect(afterDq.status).toBe(403);

    ws.close();
  });
});
