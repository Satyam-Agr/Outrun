(() => {
  const PALETTE = [
    "#00f2fe",
    "#10e897",
    "#ff3b6b",
    "#f59e0b",
    "#a855f7",
    "#3b82f6",
    "#ec4899",
    "#84cc16",
    "#f97316",
    "#6366f1",
  ];

  const MAX_TRAIL_POINTS = 100;

  const map = L.map("map", {
    center: [20.3555, 85.8189],
    zoom: 15,
  });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);

  const wsStatusEl = document.getElementById("ws-status");
  const sessionCountEl = document.getElementById("session-count");
  const deviceCountEl = document.getElementById("device-count");
  const timeoutHintEl = document.getElementById("timeout-hint");
  const sessionsBodyEl = document.getElementById("sessions-body");
  const btnFitAll = document.getElementById("btn-fit-all");
  const toggleTrails = document.getElementById("toggle-trails");

  const sessions = new Map(); // session_id -> DashboardSessionSummary
  const sessionZones = new Map(); // session_id -> { playCircle, yellowCircle }
  const devices = new Map(); // `${session_id}:${player_id}` -> { device, color, marker, circle, trail, points }
  let showTrails = true;
  let hasAutoFitted = false;

  function syncSessionZoneRings(session) {
    removeSessionZoneRings(session.session_id);
    const z = session.zone;
    if (!z || z.center_lat == null || z.center_lon == null) return;

    const center = [z.center_lat, z.center_lon];
    const yellowCircle = L.circle(center, {
      radius: z.radius_m + (z.yellow_zone_m ?? 25),
      color: "#f59e0b",
      weight: 1.5,
      dashArray: "6 6",
      fillOpacity: 0.03,
      interactive: false,
    }).addTo(map);
    const playCircle = L.circle(center, {
      radius: z.radius_m,
      color: "#10e897",
      weight: 2,
      fillOpacity: 0.03,
      interactive: false,
    }).addTo(map);
    sessionZones.set(session.session_id, { playCircle, yellowCircle });
  }

  function removeSessionZoneRings(sessionId) {
    const existing = sessionZones.get(sessionId);
    if (!existing) return;
    map.removeLayer(existing.playCircle);
    map.removeLayer(existing.yellowCircle);
    sessionZones.delete(sessionId);
  }

  function colorForKey(key) {
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    return PALETTE[hash % PALETTE.length];
  }

  const DC_COLOR = "#64748b";

  function createPinIcon(color, isDisconnected = false) {
    const fill = isDisconnected ? DC_COLOR : color;
    const opacity = isDisconnected ? 0.55 : 1;
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="30" height="40" viewBox="0 0 32 42" style="opacity:${opacity}">
        <path d="M16 1C7.716 1 1 7.716 1 16c0 10.5 15 25 15 25s15-14.5 15-25C31 7.716 24.284 1 16 1z"
              fill="${fill}" stroke="#ffffff" stroke-width="2.5"/>
        <circle cx="16" cy="15.5" r="5.5" fill="#ffffff"/>
      </svg>`;
    return L.divIcon({
      className: "gps-pin-wrapper",
      html: svg,
      iconSize: [30, 40],
      iconAnchor: [15, 40],
      popupAnchor: [0, -36],
      tooltipAnchor: [0, -38],
    });
  }

  function formatAge(ms) {
    const secs = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (secs < 2) return "just now";
    if (secs < 60) return `${secs}s ago`;
    return `${Math.floor(secs / 60)}m ${secs % 60}s ago`;
  }

  function buildPopup(device) {
    const isDc = device.status === "disconnected";
    const div = document.createElement("div");
    div.style.fontSize = "12px";
    div.style.color = "#0f172a";

    const title = document.createElement("div");
    title.style.fontWeight = "700";
    title.textContent = `${device.name} (${device.role.toUpperCase()})${isDc ? " — DC" : ""}`;
    div.appendChild(title);

    const lines = [
      `Status: ${isDc ? "Disconnected (last known)" : "Active"}`,
      `Session: #${device.session_id} (${device.session_state})`,
      `Player ID: ${device.player_id}`,
      `Coords: ${device.lat.toFixed(6)}, ${device.lon.toFixed(6)}`,
      `Accuracy: ${device.accuracy_m != null ? `±${device.accuracy_m.toFixed(1)}m` : "—"}`,
      `Battery: ${device.battery != null ? `${Math.round(device.battery)}%` : "—"}`,
      `Updated: ${formatAge(device.last_seen_ms)}`,
    ];

    for (const text of lines) {
      const row = document.createElement("div");
      row.textContent = text;
      div.appendChild(row);
    }
    return div;
  }

  function applyPinVisual(entry) {
    const isDc = entry.device.status === "disconnected";
    const activeColor = isDc ? DC_COLOR : entry.color;
    entry.marker.setIcon(createPinIcon(entry.color, isDc));
    entry.marker.setTooltipContent(
      `${entry.device.name} (#${entry.device.session_id})${isDc ? " DC" : ""}`,
    );
    entry.marker.setPopupContent(buildPopup(entry.device));
    entry.circle.setStyle({
      color: activeColor,
      fillColor: activeColor,
      fillOpacity: isDc ? 0.05 : 0.12,
    });
    entry.trail.setStyle({
      color: activeColor,
      opacity: isDc ? 0.35 : 0.75,
    });
  }

  function upsertDevice(device) {
    const latLng = [device.lat, device.lon];
    const isDc = device.status === "disconnected";
    let entry = devices.get(device.key);

    if (!entry) {
      const color = colorForKey(device.key);
      const marker = L.marker(latLng, { icon: createPinIcon(color, isDc) }).addTo(map);
      marker.bindTooltip(`${device.name} (#${device.session_id})${isDc ? " DC" : ""}`, {
        permanent: true,
        direction: "top",
        className: "gps-pin-label",
      });
      marker.bindPopup(buildPopup(device));

      const circle = L.circle(latLng, {
        radius: device.accuracy_m ?? 0,
        color: isDc ? DC_COLOR : color,
        fillColor: isDc ? DC_COLOR : color,
        fillOpacity: isDc ? 0.05 : 0.12,
        weight: 1,
      });
      if (device.accuracy_m != null && device.accuracy_m > 0) {
        circle.addTo(map);
      }

      const points = [latLng];
      const trail = L.polyline(points, {
        color: isDc ? DC_COLOR : color,
        weight: 3,
        opacity: isDc ? 0.35 : 0.75,
      });
      if (showTrails) trail.addTo(map);

      entry = { device, color, marker, circle, trail, points };
      devices.set(device.key, entry);
    } else {
      entry.device = device;
      entry.marker.setLatLng(latLng);
      applyPinVisual(entry);

      if (device.accuracy_m != null && device.accuracy_m > 0) {
        entry.circle.setLatLng(latLng);
        entry.circle.setRadius(device.accuracy_m);
        if (!map.hasLayer(entry.circle)) entry.circle.addTo(map);
      } else if (map.hasLayer(entry.circle)) {
        map.removeLayer(entry.circle);
      }

      entry.points.push(latLng);
      if (entry.points.length > MAX_TRAIL_POINTS) entry.points.shift();
      entry.trail.setLatLngs(entry.points);
    }

    if (!hasAutoFitted && devices.size > 0) {
      fitAll();
      hasAutoFitted = true;
    }
    renderCountsAndDrawer();
  }

  function setDeviceStatus(key, status) {
    const entry = devices.get(key);
    if (!entry) return;
    entry.device = { ...entry.device, status };
    applyPinVisual(entry);
    renderCountsAndDrawer();
  }

  function removeDevice(key) {
    const entry = devices.get(key);
    if (!entry) return;
    map.removeLayer(entry.marker);
    map.removeLayer(entry.circle);
    map.removeLayer(entry.trail);
    devices.delete(key);
    renderCountsAndDrawer();
  }

  function clearAll() {
    for (const key of Array.from(devices.keys())) {
      removeDevice(key);
    }
    for (const sid of Array.from(sessionZones.keys())) {
      removeSessionZoneRings(sid);
    }
    sessions.clear();
  }

  function fitAll() {
    if (devices.size === 0) return;
    const coords = Array.from(devices.values()).map((e) => [
      e.device.lat,
      e.device.lon,
    ]);
    if (coords.length === 1) {
      map.setView(coords[0], Math.max(map.getZoom(), 16));
    } else {
      map.fitBounds(L.latLngBounds(coords), { padding: [70, 70], maxZoom: 17 });
    }
  }

  function renderCountsAndDrawer() {
    sessionCountEl.textContent = `${sessions.size} session${sessions.size === 1 ? "" : "s"}`;
    deviceCountEl.textContent = `${devices.size} live pin${devices.size === 1 ? "" : "s"}`;
    sessionsBodyEl.textContent = "";

    if (sessions.size === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No active sessions right now.";
      sessionsBodyEl.appendChild(empty);
      return;
    }

    for (const s of sessions.values()) {
      const card = document.createElement("div");
      card.className = "session-card";

      const head = document.createElement("div");
      head.className = "session-card-head";

      const codeEl = document.createElement("span");
      codeEl.className = "session-code";
      const radiusInfo = s.zone?.radius_m ? ` • ${Math.round(s.zone.radius_m)}m` : "";
      const durInfo = s.duration_sec ? ` • ${Math.round(s.duration_sec / 60)}m` : "";
      codeEl.textContent = `#${s.session_id} (${s.players.length})${radiusInfo}${durInfo}`;

      const badge = document.createElement("span");
      badge.className = `state-badge state-${s.state}`;
      badge.textContent = s.state.replace("_", " ");

      head.appendChild(codeEl);
      head.appendChild(badge);
      card.appendChild(head);

      const list = document.createElement("div");
      list.className = "session-players";

      for (const p of s.players) {
        const key = `${s.session_id}:${p.player_id}`;
        const pinEntry = devices.get(key);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "player-btn";
        btn.addEventListener("click", () => {
          if (pinEntry) {
            map.setView(
              [pinEntry.device.lat, pinEntry.device.lon],
              Math.max(map.getZoom(), 17),
            );
            pinEntry.marker.openPopup();
          }
        });

        const left = document.createElement("span");
        left.className = "player-left";

        const isDc = pinEntry
          ? pinEntry.device.status === "disconnected"
          : p.status === "disconnected";
        const dot = document.createElement("span");
        dot.className = "dot";
        dot.style.backgroundColor = pinEntry && !isDc ? pinEntry.color : "#64748b";
        left.appendChild(dot);

        const label = document.createElement("span");
        label.textContent = `${p.name} [${p.role[0].toUpperCase()}]`;
        left.appendChild(label);

        const right = document.createElement("span");
        right.className = "hint";
        right.textContent = isDc
          ? "DC"
          : pinEntry
            ? formatAge(pinEntry.device.last_seen_ms)
            : "Lobby";

        btn.appendChild(left);
        btn.appendChild(right);
        list.appendChild(btn);
      }

      card.appendChild(list);
      sessionsBodyEl.appendChild(card);
    }
  }

  btnFitAll.addEventListener("click", fitAll);
  toggleTrails.addEventListener("change", () => {
    showTrails = toggleTrails.checked;
    for (const entry of devices.values()) {
      if (showTrails) entry.trail.addTo(map);
      else map.removeLayer(entry.trail);
    }
  });

  setInterval(() => {
    if (devices.size > 0) renderCountsAndDrawer();
  }, 1000);

  let ws = null;
  let pingTimer = null;
  let reconnectDelayMs = 1000;

  function setStatus(cls, text) {
    wsStatusEl.className = `pill pill-${cls}`;
    wsStatusEl.textContent = text;
  }

  function connectWs() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws/dashboard`;
    setStatus("warn", "Connecting…");

    ws = new WebSocket(url);

    ws.onopen = () => {
      setStatus("ok", "Connected");
      reconnectDelayMs = 1000;
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 20_000);
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "dashboard_snapshot") {
        clearAll();
        if (typeof msg.timeout_ms === "number") {
          timeoutHintEl.textContent = `DC ${Math.round(msg.timeout_ms / 1000)}s`;
        }
        for (const s of msg.sessions || []) {
          sessions.set(s.session_id, s);
          syncSessionZoneRings(s);
        }
        for (const d of msg.devices || []) {
          upsertDevice(d);
        }
        renderCountsAndDrawer();
      } else if (msg.type === "session_changed" && msg.session) {
        sessions.set(msg.session.session_id, msg.session);
        syncSessionZoneRings(msg.session);
        renderCountsAndDrawer();
      } else if (msg.type === "session_removed" && msg.session_id) {
        sessions.delete(msg.session_id);
        removeSessionZoneRings(msg.session_id);
        for (const key of Array.from(devices.keys())) {
          if (key.startsWith(`${msg.session_id}:`)) {
            removeDevice(key);
          }
        }
        renderCountsAndDrawer();
      } else if (msg.type === "device_update" && msg.device) {
        upsertDevice(msg.device);
      } else if (msg.type === "device_status" && msg.key) {
        setDeviceStatus(msg.key, msg.status);
      } else if (msg.type === "device_removed" && msg.key) {
        removeDevice(msg.key);
      }
    };

    ws.onclose = () => {
      clearInterval(pingTimer);
      pingTimer = null;
      setStatus("offline", `Reconnecting…`);
      setTimeout(connectWs, reconnectDelayMs);
      reconnectDelayMs = Math.min(reconnectDelayMs * 2, 10_000);
    };

    ws.onerror = () => {
      if (ws) ws.close();
    };
  }

  connectWs();
})();
