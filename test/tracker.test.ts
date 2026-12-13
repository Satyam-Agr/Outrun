import { env, SELF } from "cloudflare:test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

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

describe("Temporary browser /tracker/api/* namespace", () => {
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

  it("handles /tracker/api/gps/test -> /tracker/api/location -> /tracker/api/disconnect without API_TOKEN", async () => {
    const pRes = await postJson("/api/players", { name: "PhoneUser" });
    expect(pRes.status).toBe(201);
    const player = (await pRes.json()) as { player_id: string; player_token: string };

    // 1. Test GPS check via /tracker/api/gps/test
    const testGpsRes = await postJson(
      "/tracker/api/gps/test",
      { lat: 20.3555, lon: 85.8189, accuracy_m: 9.2, battery: 82 },
      player.player_token,
    );
    expect(testGpsRes.status).toBe(200);

    // 2. Create session & start match
    const createRes = await postJson("/api/sessions", undefined, player.player_token);
    expect(createRes.status).toBe(201);
    const { session } = (await createRes.json()) as { session: { session_id: string } };

    const startRes = await postJson(
      `/api/sessions/${session.session_id}/start`,
      undefined,
      player.player_token,
    );
    expect(startRes.status).toBe(200);

    // 3. Push live GPS via /tracker/api/location (no API_TOKEN)
    const locRes = await postJson(
      "/tracker/api/location",
      { lat: 20.356, lon: 85.8195, accuracy_m: 5.5, battery: 81 },
      player.player_token,
    );
    expect(locRes.status).toBe(200);
    const locBody = (await locRes.json()) as {
      player: { session_id: string; player_id: string; lat: number };
    };
    expect(locBody.player.session_id).toBe(session.session_id);
    expect(locBody.player.player_id).toBe(player.player_id);
    expect(locBody.player.lat).toBe(20.356);

    // 4. Graceful disconnect via /tracker/api/disconnect
    const dcRes = await postJson("/tracker/api/disconnect", undefined, player.player_token);
    expect(dcRes.status).toBe(200);
  });

  it("returns 404 for unknown /tracker/api/* routes", async () => {
    const res = await postJson("/tracker/api/unknown");
    expect(res.status).toBe(404);
  });
});
