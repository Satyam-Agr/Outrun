import { env, SELF } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { haversineDistanceMeters } from "../src/geo";
import type { SessionWsMessage } from "../src/types";

interface TestEnv {
  DB: D1Database;
  LOCATION_HUB: DurableObjectNamespace;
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

async function createVerifiedPlayer(name: string, lat = 20.3555, lon = 85.8189) {
  const res = await postJson("/api/players", { name });
  expect(res.status).toBe(201);
  const player = (await res.json()) as {
    player_id: string;
    player_token: string;
    name: string;
  };
  const gpsRes = await postJson(
    "/tracker/api/gps/test",
    { lat, lon, accuracy_m: 5, battery: 90 },
    player.player_token,
  );
  expect(gpsRes.status).toBe(200);
  return player;
}

function waitForWsMessage(
  ws: WebSocket,
  predicate: (msg: SessionWsMessage) => boolean,
  timeoutMs = 5000,
): Promise<SessionWsMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timed out waiting for WebSocket message"));
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      const parsed = JSON.parse(String(event.data)) as SessionWsMessage;
      if (predicate(parsed)) {
        clearTimeout(timer);
        ws.removeEventListener("message", onMessage);
        resolve(parsed);
      }
    };
    ws.addEventListener("message", onMessage);
  });
}

describe("Hide & Seek game mode", () => {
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

  it("runs full Hide & Seek loop: HIDING -> 1s SAMPLING -> 20m IN_CIRCLE -> COMPROMISED -> COLD -> re-SAMPLING + 4-digit PIN catch", async () => {
    const hunter = await createVerifiedPlayer("Seeker1", 20.3555, 85.8189);
    const runner = await createVerifiedPlayer("Hider1", 20.3555, 85.8189);

    const createdRes = await postJson("/api/sessions", undefined, hunter.player_token);
    const { session } = (await createdRes.json()) as { session: { session_id: string } };
    const sid = session.session_id;

    await postJson(`/api/sessions/${sid}/join`, undefined, runner.player_token);

    // Host configures elimination mode + 15s hide time (we'll fast-forward hide_ends_at_ms in D1 for speed)
    const cfgRes = await postJson(
      `/api/sessions/${sid}/config`,
      { catch_mode: "elimination", hide_time_sec: 15, zone_radius_m: 500 },
      hunter.player_token,
    );
    expect(cfgRes.status).toBe(200);

    // Connect role-authenticated WebSockets
    const hunterWs = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${hunter.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    const runnerWs = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    hunterWs.accept();
    runnerWs.accept();
    await waitForWsMessage(hunterWs, (m) => m.type === "session_snapshot");
    await waitForWsMessage(runnerWs, (m) => m.type === "session_snapshot");

    // Start match -> enters HIDING
    const startRes = await postJson(`/api/sessions/${sid}/start`, undefined, hunter.player_token);
    expect(startRes.status).toBe(200);

    // Runner gets private 4-digit PIN in /api/players/me; Hunter does NOT see runner's PIN
    const runnerMeRes = await SELF.fetch("https://example.com/api/players/me", {
      headers: { Authorization: `Bearer ${runner.player_token}` },
    });
    const runnerMe = (await runnerMeRes.json()) as {
      session: { players: Array<{ player_id: string; catch_pin?: string }> };
    };
    const myPin = runnerMe.session.players.find((p) => p.player_id === runner.player_id)?.catch_pin;
    expect(myPin).toMatch(/^\d{4}$/);

    // Fast-forward hide_ends_at_ms to 250ms from now and re-sync the DO alarm
    const fastHideEndsAt = Date.now() + 250;
    await testEnv.DB.prepare(
      "UPDATE game_sessions SET hide_ends_at_ms = ? WHERE session_id = ?",
    )
      .bind(fastHideEndsAt, sid)
      .run();

    const snapRes = await SELF.fetch(`https://example.com/api/sessions/${sid}`);
    const snapBody = (await snapRes.json()) as { session: unknown };
    await testEnv.LOCATION_HUB.get(
      testEnv.LOCATION_HUB.idFromName(`session:${sid}`),
    ).fetch("https://hub.internal/internal/session/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(snapBody.session),
    });

    // Wait for Runner to receive 1000ms sampling command and then IN_CIRCLE search area
    const poll1sPromise = waitForWsMessage(
      runnerWs,
      (m) => m.type === "poll_interval" && m.interval_ms === 1000,
      4000,
    );
    const inCirclePromise = waitForWsMessage(
      hunterWs,
      (m) =>
        m.type === "runner_vis_update" &&
        m.player_id === runner.player_id &&
        m.vis_state === "IN_CIRCLE",
      5000,
    );
    const hunterPulsePromise = waitForWsMessage(
      runnerWs,
      (m) => m.type === "hunter_pulse",
      4000,
    );
    const runnerSeekingUpdatePromise = waitForWsMessage(
      runnerWs,
      (m) =>
        m.type === "session_updated" &&
        (m.session as { sub_phase?: string }).sub_phase === "SEEKING",
      4000,
    );
    const hunterSeekingUpdatePromise = waitForWsMessage(
      hunterWs,
      (m) =>
        m.type === "session_updated" &&
        (m.session as { sub_phase?: string }).sub_phase === "SEEKING",
      4000,
    );

    // Trigger DO alarm wakeup via a normal GPS push during HIDING
    await postJson(
      "/tracker/api/location",
      { lat: 20.3555, lon: 85.8189 },
      runner.player_token,
    );
    await postJson(
      "/tracker/api/location",
      { lat: 20.3555, lon: 85.8189 },
      hunter.player_token,
    );

    await poll1sPromise;
    const runnerSeekingMsg = (await runnerSeekingUpdatePromise) as {
      session: { players: Array<{ player_id: string; catch_pin?: string }> };
    };
    expect(
      runnerSeekingMsg.session.players.find((p) => p.player_id === runner.player_id)?.catch_pin,
    ).toBe(myPin);
    const hunterSeekingMsg = (await hunterSeekingUpdatePromise) as {
      session: { players: Array<{ player_id: string; catch_pin?: string }> };
    };
    expect(
      hunterSeekingMsg.session.players.find((p) => p.player_id === runner.player_id)?.catch_pin,
    ).toBeUndefined();
    await hunterPulsePromise;
    const circleMsg = await inCirclePromise;
    expect(circleMsg.type).toBe("runner_vis_update");
    if (circleMsg.type === "runner_vis_update") {
      expect(circleMsg.circle_radius_m).toBe(20);
      expect(circleMsg.circle_lat).not.toBeNull();
      const offsetDist = haversineDistanceMeters(
        20.3555,
        85.8189,
        circleMsg.circle_lat!,
        circleMsg.circle_lon!,
      );
      expect(offsetDist).toBeLessThanOrEqual(16);
    }

    // Runner leaves their 20m search circle (moves ~55m north) -> COMPROMISED -> then COLD after ~1s!
    const compromisedPromise = waitForWsMessage(
      runnerWs,
      (m) => m.type === "game_event" && m.event_type === "location_compromised",
      4000,
    );
    const hunterCompromisedPromise = waitForWsMessage(
      hunterWs,
      (m) => m.type === "game_event" && m.event_type === "runner_compromised",
      4000,
    );
    const coldPromise = waitForWsMessage(
      hunterWs,
      (m) =>
        m.type === "runner_vis_update" &&
        m.player_id === runner.player_id &&
        m.vis_state === "COLD",
      8500,
    );

    const breakOutRes = await postJson(
      "/tracker/api/location",
      { lat: 20.356, lon: 85.8189 },
      runner.player_token,
    );
    expect(breakOutRes.status).toBe(200);
    const breakOutBody = (await breakOutRes.json()) as {
      runner_vis_state: string;
      compromised_duration_sec: number;
    };
    expect(breakOutBody.runner_vis_state).toBe("COMPROMISED");
    // ~55m from nearest hunter -> minSec(1) + floor(55/10) = 6s
    expect(breakOutBody.compromised_duration_sec).toBeGreaterThanOrEqual(5);
    expect(breakOutBody.compromised_duration_sec).toBeLessThanOrEqual(7);

    await compromisedPromise;
    await hunterCompromisedPromise;

    // Keep hunter & runner GPS heartbeats flowing during the ~6s compromised window so they don't hit 3.2s DC headcount expiry
    const keepAlive = setInterval(() => {
      postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, hunter.player_token);
      postJson("/tracker/api/location", { lat: 20.356, lon: 85.8189 }, runner.player_token);
    }, 1000);
    let coldMsg: SessionWsMessage;
    try {
      coldMsg = await coldPromise;
    } finally {
      clearInterval(keepAlive);
    }
    if (coldMsg.type === "runner_vis_update") {
      expect(coldMsg.last_known_lat).toBeCloseTo(20.356, 4);
    }

    // Wrong PIN is rejected
    const badPin = myPin === "0000" ? "1111" : "0000";
    const badCatch = await postJson(
      `/api/sessions/${sid}/catch`,
      { target_player_id: runner.player_id, pin: badPin },
      hunter.player_token,
    );
    expect(badCatch.status).toBe(400);

    // Correct 4-digit PIN catches runner and ends match (Hunters win!)
    const matchEndedPromise = waitForWsMessage(
      runnerWs,
      (m) => m.type === "match_ended" && m.winner === "hunters",
      4000,
    );
    const goodCatch = await postJson(
      `/api/sessions/${sid}/catch`,
      { target_player_id: runner.player_id, pin: myPin },
      hunter.player_token,
    );
    expect(goodCatch.status).toBe(200);
    const catchBody = (await goodCatch.json()) as {
      ok: boolean;
      match_ended: boolean;
      winner: string;
    };
    expect(catchBody.match_ended).toBe(true);
    expect(catchBody.winner).toBe("hunters");
    await matchEndedPromise;

    hunterWs.close();
    runnerWs.close();
  }, 16_000);

  it("handles DC 2-stage headcount (grace -> drop -> reinstate), Hunter disqualification in infection mode, and timer-expiry Runners win", async () => {
    const hunter = await createVerifiedPlayer("InfHunter", 20.3555, 85.8189);
    const runner1 = await createVerifiedPlayer("InfRunner1", 20.3555, 85.8189);
    const runner2 = await createVerifiedPlayer("InfRunner2", 20.3555, 85.8189);

    const createdRes = await postJson("/api/sessions", undefined, hunter.player_token);
    const { session } = (await createdRes.json()) as { session: { session_id: string } };
    const sid = session.session_id;

    await postJson(`/api/sessions/${sid}/join`, undefined, runner1.player_token);
    await postJson(`/api/sessions/${sid}/join`, undefined, runner2.player_token);
    await postJson(
      `/api/sessions/${sid}/config`,
      { catch_mode: "infection", hide_time_sec: 60, zone_radius_m: 300 },
      hunter.player_token,
    );
    await postJson(`/api/sessions/${sid}/start`, undefined, hunter.player_token);

    const ws = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner2.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    ws.accept();
    const snap = await waitForWsMessage(ws, (m) => m.type === "session_snapshot");
    expect(snap.type).toBe("session_snapshot");
    if (snap.type === "session_snapshot") {
      expect(snap.session.headcount).toEqual({ hunters: 1, runners: 2 });
    }

    // Keep hunter & runner2 alive while runner1 goes silent
    const keepAlive = setInterval(() => {
      postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, hunter.player_token);
      postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, runner2.player_token);
    }, 800);

    try {
      // Stage 1 DC (at 2000ms): runner1 is DC, STILL counted in headcount (runners === 2)
      await waitForWsMessage(
        ws,
        (m) => m.type === "player_disconnected" && m.player_id === runner1.player_id,
        4000,
      );
      const midSnap = (await (
        await SELF.fetch(`https://example.com/api/sessions/${sid}`)
      ).json()) as { session: { headcount: { hunters: number; runners: number } } };
      expect(midSnap.session.headcount).toEqual({ hunters: 1, runners: 2 });

      // Stage 2 DC Grace Expiry (2000ms + 1200ms = 3200ms): runner1 drops from headcount (runners === 1)
      const dropHc = await waitForWsMessage(
        ws,
        (m) => m.type === "headcount_update" && m.runners === 1,
        4000,
      );
      expect(dropHc).toEqual({ type: "headcount_update", hunters: 1, runners: 1 });

      // Runner1 resumes sending GPS -> reinstated -> headcount goes back up to 2!
      const reinstateHcPromise = waitForWsMessage(
        ws,
        (m) => m.type === "headcount_update" && m.runners === 2,
        4000,
      );
      const resRejoin = await postJson(
        "/tracker/api/location",
        { lat: 20.3555, lon: 85.8189 },
        runner1.player_token,
      );
      expect(resRejoin.status).toBe(200);
      await reinstateHcPromise;
    } finally {
      clearInterval(keepAlive);
    }

    // Now Hunter enters Red Zone (~400m north of 300m zone) -> disqualified even in infection mode -> Runners win!
    const hunterDqPromise = waitForWsMessage(
      ws,
      (m) => m.type === "player_disqualified" && m.player_id === hunter.player_id,
      4000,
    );
    const runnersWinPromise = waitForWsMessage(
      ws,
      (m) => m.type === "match_ended" && m.winner === "runners",
      4000,
    );
    await postJson(
      "/tracker/api/location",
      { lat: 20.3595, lon: 85.8189 },
      hunter.player_token,
    );
    const hunterDqMsg = (await hunterDqPromise) as {
      type: string;
      name?: string;
      role?: string;
      lat?: number | null;
      lon?: number | null;
    };
    expect(hunterDqMsg.name).toBe(hunter.name);
    expect(hunterDqMsg.role).toBe("hunter");
    expect(hunterDqMsg.lat).toBeCloseTo(20.3595, 4);
    expect(hunterDqMsg.lon).toBeCloseTo(85.8189, 4);
    await runnersWinPromise;

    ws.close();
  }, 15_000);

  it("ends match with Runners winning when match duration timer hits 00:00", async () => {
    const hunter = await createVerifiedPlayer("TimerHunter", 20.3555, 85.8189);
    const runner = await createVerifiedPlayer("TimerRunner", 20.3555, 85.8189);

    const createdRes = await postJson("/api/sessions", undefined, hunter.player_token);
    const { session } = (await createdRes.json()) as { session: { session_id: string } };
    const sid = session.session_id;
    await postJson(`/api/sessions/${sid}/join`, undefined, runner.player_token);
    await postJson(`/api/sessions/${sid}/start`, undefined, hunter.player_token);

    const ws = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    ws.accept();
    await waitForWsMessage(ws, (m) => m.type === "session_snapshot");

    // Fast-forward started_at so match_ends_at_ms is 250ms from now
    const backdatedStart = new Date(Date.now() - 900_000 + 250).toISOString();
    await testEnv.DB.prepare("UPDATE game_sessions SET started_at = ? WHERE session_id = ?")
      .bind(backdatedStart, sid)
      .run();

    const snapRes = await SELF.fetch(`https://example.com/api/sessions/${sid}`);
    const snapBody = (await snapRes.json()) as { session: unknown };

    const timerWinPromise = waitForWsMessage(
      ws,
      (m) => m.type === "match_ended" && m.winner === "runners",
      4000,
    );

    await testEnv.LOCATION_HUB.get(
      testEnv.LOCATION_HUB.idFromName(`session:${sid}`),
    ).fetch("https://hub.internal/internal/session/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(snapBody.session),
    });

    const winMsg = await timerWinPromise;
    expect(winMsg.type).toBe("match_ended");
    ws.close();
  }, 10_000);

  it("places dead marker on catch, enforces detained state (0 pins) for 1m, then promotes to spectator with full map", async () => {
    const hunter = await createVerifiedPlayer("DetHunter", 20.3555, 85.8189);
    const runner1 = await createVerifiedPlayer("DetRunner1", 20.356, 85.819);
    const runner2 = await createVerifiedPlayer("DetRunner2", 20.3552, 85.8185);

    const createdRes = await postJson("/api/sessions", undefined, hunter.player_token);
    const { session } = (await createdRes.json()) as { session: { session_id: string } };
    const sid = session.session_id;
    await postJson(`/api/sessions/${sid}/join`, undefined, runner1.player_token);
    await postJson(`/api/sessions/${sid}/join`, undefined, runner2.player_token);
    await postJson(
      `/api/sessions/${sid}/config`,
      { catch_mode: "elimination", hide_time_sec: 15, zone_radius_m: 400 },
      hunter.player_token,
    );
    await postJson(`/api/sessions/${sid}/start`, undefined, hunter.player_token);

    // Move directly to SEEKING so catch is allowed
    await testEnv.DB.prepare(
      "UPDATE game_sessions SET sub_phase = 'SEEKING', hide_ends_at_ms = ? WHERE session_id = ?",
    )
      .bind(Date.now() - 1000, sid)
      .run();
    const preSnap = (await (await SELF.fetch(`https://example.com/api/sessions/${sid}`)).json()) as {
      session: unknown;
    };
    await testEnv.LOCATION_HUB.get(
      testEnv.LOCATION_HUB.idFromName(`session:${sid}`),
    ).fetch("https://hub.internal/internal/session/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preSnap.session),
    });

    // Connect runner1 & runner2 WebSockets
    const r1Ws = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner1.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    const r2Ws = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner2.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    r1Ws.accept();
    r2Ws.accept();
    await waitForWsMessage(r1Ws, (m) => m.type === "session_snapshot");
    await waitForWsMessage(r2Ws, (m) => m.type === "session_snapshot");

    // Get runner1's 4-digit catch PIN
    const r1Me = (await (
      await SELF.fetch("https://example.com/api/players/me", {
        headers: { Authorization: `Bearer ${runner1.player_token}` },
      })
    ).json()) as {
      session: { players: Array<{ player_id: string; catch_pin?: string }> };
    };
    const r1Pin = r1Me.session.players.find((p) => p.player_id === runner1.player_id)?.catch_pin!;
    expect(r1Pin).toMatch(/^\d{4}$/);

    // Catch runner1 -> broadcast dead marker coords to runner2, runner1 becomes 'detained' with 0 pins
    const r2CaughtPromise = waitForWsMessage(
      r2Ws,
      (m) => m.type === "player_caught" && m.target_id === runner1.player_id,
      4000,
    );
    const r1DetainedSnapPromise = waitForWsMessage(
      r1Ws,
      (m) =>
        m.type === "session_updated" &&
        m.session.players.some(
          (p) => p.player_id === runner1.player_id && p.status === "detained",
        ),
      4000,
    );
    const r1SpectatorStatusPromise = waitForWsMessage(
      r1Ws,
      (m) =>
        m.type === "player_status_changed" &&
        m.player_id === runner1.player_id &&
        m.status === "spectator",
      5000,
    );
    const r1SpectatorSnapPromise = waitForWsMessage(
      r1Ws,
      (m) =>
        m.type === "session_updated" &&
        m.session.players.some(
          (p) => p.player_id === runner1.player_id && p.status === "spectator",
        ),
      5000,
    );

    const catchRes = await postJson(
      `/api/sessions/${sid}/catch`,
      { target_player_id: runner1.player_id, pin: r1Pin },
      hunter.player_token,
    );
    expect(catchRes.status).toBe(200);

    // 1. Everyone sees dead marker coordinates in player_caught
    const caughtMsg = await r2CaughtPromise;
    if (caughtMsg.type === "player_caught") {
      expect(caughtMsg.caught_lat).toBeCloseTo(20.356, 4);
      expect(caughtMsg.caught_lon).toBeCloseTo(85.819, 4);
      expect(caughtMsg.detained_until_ms).not.toBeNull();
    }

    // 2. Detained player receives ZERO pins/coords in their snapshot
    const detainedSnap = await r1DetainedSnapPromise;
    if (detainedSnap.type === "session_updated") {
      expect(detainedSnap.session.headcount).toEqual({ hunters: 1, runners: 1 });
      for (const p of detainedSnap.session.players) {
        expect(p.lat).toBeNull();
        expect(p.lon).toBeNull();
        expect(p.caught_lat).toBeNull();
      }
    }

    // Keep hunter & runner2 alive while waiting 1.2s for detained -> spectator promotion
    const keepAlive = setInterval(() => {
      postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, hunter.player_token);
      postJson("/tracker/api/location", { lat: 20.3552, lon: 85.8185 }, runner2.player_token);
    }, 600);

    try {
      // 3. After DETAINED_DURATION_MS -> promoted to 'spectator' with full live map + dead marker
      await r1SpectatorStatusPromise;
      const specSnap = await r1SpectatorSnapPromise;
      if (specSnap.type === "session_updated") {
        const hView = specSnap.session.players.find((p) => p.player_id === hunter.player_id);
        const r1View = specSnap.session.players.find((p) => p.player_id === runner1.player_id);
        expect(hView?.lat).not.toBeNull();
        expect(r1View?.status).toBe("spectator");
        expect(r1View?.caught_lat).toBeCloseTo(20.356, 4);
      }
    } finally {
      clearInterval(keepAlive);
    }

    r1Ws.close();
    r2Ws.close();
  }, 12_000);

  it("enforces customizable detained state in Infection mode before unlocking unified Hunter view", async () => {
    const hunter = await createVerifiedPlayer("InfHunter", 20.3555, 85.8189);
    const runner1 = await createVerifiedPlayer("InfRunner1", 20.356, 85.819);
    const runner2 = await createVerifiedPlayer("InfRunner2", 20.3552, 85.8185);

    const createdRes = await postJson("/api/sessions", undefined, hunter.player_token);
    const { session } = (await createdRes.json()) as { session: { session_id: string } };
    const sid = session.session_id;
    await postJson(`/api/sessions/${sid}/join`, undefined, runner1.player_token);
    await postJson(`/api/sessions/${sid}/join`, undefined, runner2.player_token);

    // Host configures Infection mode + custom detained time (180s)
    const cfgRes = await postJson(
      `/api/sessions/${sid}/config`,
      {
        catch_mode: "infection",
        infection_detained_sec: 180,
        hide_time_sec: 15,
        zone_radius_m: 400,
      },
      hunter.player_token,
    );
    expect(cfgRes.status).toBe(200);
    const cfgBody = (await cfgRes.json()) as {
      session: { catch_mode: string; infection_detained_sec: number };
    };
    expect(cfgBody.session.catch_mode).toBe("infection");
    expect(cfgBody.session.infection_detained_sec).toBe(180);

    await postJson(`/api/sessions/${sid}/start`, undefined, hunter.player_token);

    // Fast-forward into SEEKING
    await testEnv.DB.prepare(
      "UPDATE game_sessions SET sub_phase = 'SEEKING', hide_ends_at_ms = ? WHERE session_id = ?",
    )
      .bind(Date.now() - 1000, sid)
      .run();
    const preSnap = (
      await (await SELF.fetch(`https://example.com/api/sessions/${sid}`)).json()
    ) as { session: unknown };
    await testEnv.LOCATION_HUB.get(
      testEnv.LOCATION_HUB.idFromName(`session:${sid}`),
    ).fetch("https://hub.internal/internal/session/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preSnap.session),
    });

    // Connect Hunter & Runner1 WebSockets
    const hWs = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${hunter.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    const r1Ws = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner1.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    hWs.accept();
    r1Ws.accept();
    await waitForWsMessage(hWs, (m) => m.type === "session_snapshot");
    await waitForWsMessage(r1Ws, (m) => m.type === "session_snapshot");

    // Fetch Runner 1 & Runner 2 PINs
    const r1Me = (await (
      await SELF.fetch("https://example.com/api/players/me", {
        headers: { Authorization: `Bearer ${runner1.player_token}` },
      })
    ).json()) as {
      session: { players: Array<{ player_id: string; catch_pin?: string }> };
    };
    const r2Me = (await (
      await SELF.fetch("https://example.com/api/players/me", {
        headers: { Authorization: `Bearer ${runner2.player_token}` },
      })
    ).json()) as {
      session: { players: Array<{ player_id: string; catch_pin?: string }> };
    };
    const r1Pin = r1Me.session.players.find((p) => p.player_id === runner1.player_id)?.catch_pin!;
    const r2Pin = r2Me.session.players.find((p) => p.player_id === runner2.player_id)?.catch_pin!;

    const r1DetainedSnapPromise = waitForWsMessage(
      r1Ws,
      (m) =>
        m.type === "session_updated" &&
        m.session.players.some(
          (p) =>
            p.player_id === runner1.player_id &&
            p.role === "hunter" &&
            p.status === "detained",
        ),
      4000,
    );
    const r1ActiveStatusPromise = waitForWsMessage(
      r1Ws,
      (m) =>
        m.type === "player_status_changed" &&
        m.player_id === runner1.player_id &&
        m.status === "active",
      5000,
    );
    const hcPromotedPromise = waitForWsMessage(
      hWs,
      (m) => m.type === "headcount_update" && m.hunters === 2 && m.runners === 1,
      5000,
    );
    const r1HunterSnapPromise = waitForWsMessage(
      r1Ws,
      (m) =>
        m.type === "session_updated" &&
        m.session.players.some(
          (p) =>
            p.player_id === runner1.player_id &&
            p.role === "hunter" &&
            p.status === "active",
        ),
      5000,
    );

    // Hunter catches Runner 1 in Infection mode
    const catchRes = await postJson(
      `/api/sessions/${sid}/catch`,
      { target_player_id: runner1.player_id, pin: r1Pin },
      hunter.player_token,
    );
    expect(catchRes.status).toBe(200);

    // 1. Runner 1 is now detained (role='hunter', status='detained') with 0 pins
    const detainedSnap = await r1DetainedSnapPromise;
    if (detainedSnap.type === "session_updated") {
      expect(detainedSnap.session.headcount).toEqual({ hunters: 1, runners: 1 });
      for (const p of detainedSnap.session.players) {
        expect(p.lat).toBeNull();
        expect(p.lon).toBeNull();
        expect(p.circle_lat).toBeNull();
        expect(p.caught_lat).toBeNull();
      }
    }

    // 2. While detained, Runner 1 cannot catch Runner 2 or push GPS
    const blockedCatch = await postJson(
      `/api/sessions/${sid}/catch`,
      { target_player_id: runner2.player_id, pin: r2Pin },
      runner1.player_token,
    );
    expect(blockedCatch.status).toBe(403);
    const blockedGps = await postJson(
      "/tracker/api/location",
      { lat: 20.356, lon: 85.819 },
      runner1.player_token,
    );
    expect(blockedGps.status).toBe(403);

    // Keep Hunter & Runner 2 alive while waiting for INFECTION_DETAINED_MS (1.2s)
    const keepAlive = setInterval(() => {
      postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, hunter.player_token);
      postJson("/tracker/api/location", { lat: 20.3552, lon: 85.8185 }, runner2.player_token);
    }, 500);

    try {
      // 3. After detained expires -> Runner 1 becomes active Hunter & gets unified Hunter view
      await r1ActiveStatusPromise;
      await hcPromotedPromise;
      const hunterSnap = await r1HunterSnapPromise;
      if (hunterSnap.type === "session_updated") {
        const h0View = hunterSnap.session.players.find((p) => p.player_id === hunter.player_id);
        const r1View = hunterSnap.session.players.find((p) => p.player_id === runner1.player_id);
        const r2View = hunterSnap.session.players.find((p) => p.player_id === runner2.player_id);
        // Unified Hunter view: sees other Hunter live, Runner 2 exact coords stripped, Dead Marker visible
        expect(h0View?.lat).not.toBeNull();
        expect(h0View?.lon).not.toBeNull();
        expect(r1View?.role).toBe("hunter");
        expect(r1View?.status).toBe("active");
        expect(r1View?.caught_lat).toBeCloseTo(20.356, 4);
        expect(r2View?.lat).toBeNull();
        expect(r2View?.lon).toBeNull();
      }
    } finally {
      clearInterval(keepAlive);
    }

    // 4. Now as an active Hunter, Runner 1 can catch Runner 2 and end the match!
    const finalCatch = await postJson(
      `/api/sessions/${sid}/catch`,
      { target_player_id: runner2.player_id, pin: r2Pin },
      runner1.player_token,
    );
    expect(finalCatch.status).toBe(200);
    const finalBody = (await finalCatch.json()) as { match_ended: boolean; winner: string };
    expect(finalBody.match_ended).toBe(true);
    expect(finalBody.winner).toBe("hunters");

    hWs.close();
    r1Ws.close();
  }, 14_000);

  it("sends role-tailored alerts for all 4 visibility transitions and hides other Runners' search circles", async () => {
    const hunter = await createVerifiedPlayer("AlertHunter", 20.3555, 85.8189);
    const runner1 = await createVerifiedPlayer("AlertRunner1", 20.3555, 85.8189);
    const runner2 = await createVerifiedPlayer("AlertRunner2", 20.3553, 85.8187);

    const createdRes = await postJson("/api/sessions", undefined, hunter.player_token);
    const { session } = (await createdRes.json()) as { session: { session_id: string } };
    const sid = session.session_id;
    await postJson(`/api/sessions/${sid}/join`, undefined, runner1.player_token);
    await postJson(`/api/sessions/${sid}/join`, undefined, runner2.player_token);
    await postJson(
      `/api/sessions/${sid}/config`,
      { catch_mode: "elimination", hide_time_sec: 15, zone_radius_m: 500 },
      hunter.player_token,
    );

    const hWs = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${hunter.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    const r1Ws = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner1.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    const r2Ws = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner2.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    hWs.accept();
    r1Ws.accept();
    r2Ws.accept();
    await waitForWsMessage(hWs, (m) => m.type === "session_snapshot");
    await waitForWsMessage(r1Ws, (m) => m.type === "session_snapshot");
    await waitForWsMessage(r2Ws, (m) => m.type === "session_snapshot");

    // Track whether runner2 ever receives runner1's runner_vis_update (must NEVER happen!)
    let r2SawR1Vis = false;
    r2Ws.addEventListener("message", (ev) => {
      const m = JSON.parse(String(ev.data)) as SessionWsMessage;
      if (m.type === "runner_vis_update" && m.player_id === runner1.player_id) {
        r2SawR1Vis = true;
      }
    });

    await postJson(`/api/sessions/${sid}/start`, undefined, hunter.player_token);

    // Fast-forward hide_ends_at_ms to 200ms from now
    await testEnv.DB.prepare("UPDATE game_sessions SET hide_ends_at_ms = ? WHERE session_id = ?")
      .bind(Date.now() + 200, sid)
      .run();
    const snapBody = (
      await (await SELF.fetch(`https://example.com/api/sessions/${sid}`)).json()
    ) as { session: unknown };
    await testEnv.LOCATION_HUB.get(
      testEnv.LOCATION_HUB.idFromName(`session:${sid}`),
    ).fetch("https://hub.internal/internal/session/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(snapBody.session),
    });

    // 1. Initial circle ready -> hunter gets crucial alert, r1 gets own circle + self alert, r2 gets update alert
    const hCircleReady = waitForWsMessage(
      hWs,
      (m) =>
        m.type === "game_event" &&
        m.event_type === "search_circle_ready" &&
        m.severity === "crucial" &&
        m.message.includes("AlertRunner1"),
      5000,
    );
    const r1OwnCircle = waitForWsMessage(
      r1Ws,
      (m) =>
        m.type === "runner_vis_update" &&
        m.player_id === runner1.player_id &&
        m.vis_state === "IN_CIRCLE",
      5000,
    );
    const r2CircleUpdate = waitForWsMessage(
      r2Ws,
      (m) =>
        m.type === "game_event" &&
        m.event_type === "search_circle_ready" &&
        m.severity === "update" &&
        m.message.includes("AlertRunner1"),
      5000,
    );

    await postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, hunter.player_token);
    await postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, runner1.player_token);
    await postJson("/tracker/api/location", { lat: 20.3553, lon: 85.8187 }, runner2.player_token);

    await Promise.all([hCircleReady, r1OwnCircle, r2CircleUpdate]);
    expect(r2SawR1Vis).toBe(false);

    // Reconnect a fresh WS as runner2 -> verify snapshot strips runner1's circle_lat/lon but keeps runner1's live pin
    const r2CheckWs = (
      await SELF.fetch(`https://example.com/ws/sessions/${sid}?token=${runner2.player_token}`, {
        headers: { Upgrade: "websocket" },
      })
    ).webSocket!;
    r2CheckWs.accept();
    const r2Snap = await waitForWsMessage(r2CheckWs, (m) => m.type === "session_snapshot");
    if (r2Snap.type === "session_snapshot") {
      const r1InR2View = r2Snap.session.players.find((p) => p.player_id === runner1.player_id);
      const r2InR2View = r2Snap.session.players.find((p) => p.player_id === runner2.player_id);
      expect(r1InR2View?.lat).not.toBeNull();
      expect(r1InR2View?.circle_lat).toBeNull();
      expect(r1InR2View?.circle_lon).toBeNull();
      expect(r2InR2View?.circle_lat).not.toBeNull();
    }
    r2CheckWs.close();

    // 2. Compromised -> 3. Going Cold -> 4. After Cold (resampling) -> 5. Search circle reinstated
    const hComp = waitForWsMessage(
      hWs,
      (m) =>
        m.type === "game_event" &&
        m.event_type === "runner_compromised" &&
        m.severity === "crucial",
      4000,
    );
    const r2Comp = waitForWsMessage(
      r2Ws,
      (m) =>
        m.type === "game_event" &&
        m.event_type === "runner_compromised" &&
        m.severity === "update",
      4000,
    );
    const hCold = waitForWsMessage(
      hWs,
      (m) => m.type === "game_event" && m.event_type === "trail_cold" && m.severity === "crucial",
      9000,
    );
    const r2Cold = waitForWsMessage(
      r2Ws,
      (m) => m.type === "game_event" && m.event_type === "trail_cold" && m.severity === "update",
      9000,
    );
    const hResample = waitForWsMessage(
      hWs,
      (m) =>
        m.type === "game_event" &&
        m.event_type === "circle_resampling" &&
        m.severity === "crucial",
      11_000,
    );
    const r2Resample = waitForWsMessage(
      r2Ws,
      (m) =>
        m.type === "game_event" &&
        m.event_type === "circle_resampling" &&
        m.severity === "update",
      11_000,
    );
    const hReinstated = waitForWsMessage(
      hWs,
      (m) =>
        m.type === "game_event" &&
        m.event_type === "search_circle_ready" &&
        m.severity === "crucial" &&
        m.message.includes("AlertRunner1"),
      13_000,
    );

    // Move runner1 ~55m north -> COMPROMISED
    await postJson("/tracker/api/location", { lat: 20.356, lon: 85.8189 }, runner1.player_token);
    await Promise.all([hComp, r2Comp]);

    const keepAlive = setInterval(() => {
      postJson("/tracker/api/location", { lat: 20.3555, lon: 85.8189 }, hunter.player_token);
      postJson("/tracker/api/location", { lat: 20.356, lon: 85.8189 }, runner1.player_token);
      postJson("/tracker/api/location", { lat: 20.3553, lon: 85.8187 }, runner2.player_token);
    }, 900);

    try {
      await Promise.all([hCold, r2Cold]);
      await Promise.all([hResample, r2Resample]);
      await hReinstated;
    } finally {
      clearInterval(keepAlive);
    }

    expect(r2SawR1Vis).toBe(false);
    hWs.close();
    r1Ws.close();
    r2Ws.close();
  }, 18_000);
});
