const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:8787").replace(/\/$/, "");

const SIM_PLAYERS = [
  { name: "Alice", role: "hunter", lat: 20.3555, lon: 85.8189, dLat: 0.00018, dLon: 0.00012, battery: 92 },
  { name: "Bob", role: "runner", lat: 20.3572, lon: 85.821, dLat: -0.00014, dLon: 0.00016, battery: 78 },
  { name: "Charlie (DC)", role: "runner", lat: 20.3538, lon: 85.8172, dLat: 0.0001, dLon: -0.00015, battery: 64, dropAfterTick: 5 },
];

async function postJson(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`${path} failed (${res.status}): ${data.error || "unknown"}`);
  }
  return data;
}

async function main() {
  console.log(`Simulating a 3-player Runs game session on ${BASE_URL}...`);
  const active = [];

  for (const cfg of SIM_PLAYERS) {
    const p = await postJson("/api/players", { name: cfg.name });
    await postJson(
      "/tracker/api/gps/test",
      { lat: cfg.lat, lon: cfg.lon, accuracy_m: 5.5, battery: cfg.battery },
      p.player_token,
    );
    active.push({ ...cfg, playerId: p.player_id, token: p.player_token, stopped: false });
  }

  const host = active[0];
  const created = await postJson("/api/sessions", undefined, host.token);
  const sessionId = created.session.session_id;
  console.log(`  Created session #${sessionId} (host: ${host.name})`);

  for (let i = 1; i < active.length; i++) {
    await postJson(`/api/sessions/${sessionId}/join`, undefined, active[i].token);
    console.log(`  ${active[i].name} joined #${sessionId}`);
  }

  await postJson(`/api/sessions/${sessionId}/start`, undefined, host.token);
  console.log(`  Match STARTED! Open ${BASE_URL}/dashboard/ to watch all live pins.`);

  let tick = 0;
  const interval = setInterval(async () => {
    tick += 1;
    for (const p of active) {
      if (p.stopped) continue;
      if (p.dropAfterTick && tick > p.dropAfterTick) {
        p.stopped = true;
        console.log(`  [${p.name}] Stopped sending GPS (will auto-DC after timeout)`);
        continue;
      }

      p.lat += p.dLat + (Math.random() - 0.5) * 0.00005;
      p.lon += p.dLon + (Math.random() - 0.5) * 0.00005;
      p.battery -= 0.1;

      await postJson(
        "/tracker/api/location",
        {
          lat: p.lat,
          lon: p.lon,
          accuracy_m: Number((4 + Math.random() * 5).toFixed(1)),
          battery: Math.max(5, Math.round(p.battery)),
          timestamp: new Date().toISOString(),
        },
        p.token,
      ).catch((err) => console.warn(err.message));
    }
    console.log(`Tick #${tick} pushed (session #${sessionId}).`);
  }, 2000);

  process.on("SIGINT", async () => {
    clearInterval(interval);
    console.log(`\nEnding simulated session #${sessionId}...`);
    await postJson(`/api/sessions/${sessionId}/end`, undefined, host.token).catch(() => {});
    process.exit(0);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
