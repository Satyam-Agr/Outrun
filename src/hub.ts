import { DurableObject } from "cloudflare:workers";
import {
  endGameSession,
  getSessionSnapshot,
  listActiveSessions,
  markPlayersDisconnectedBatch,
  markPlayersDisqualifiedBatch,
  promoteDetainedToActiveHunterBatch,
  promoteDetainedToSpectatorBatch,
  setSessionSubPhase,
  updateRunnerVisibility,
} from "./db";
import {
  averageCoordinates,
  computeCompromisedDurationMs,
  haversineDistanceMeters,
  MAX_ZONE_RADIUS_M,
  MIN_ZONE_RADIUS_M,
  randomPointInCircle,
  SEARCH_CIRCLE_RADIUS_M,
  SEARCH_OFFSET_RADIUS_M,
} from "./geo";
import {
  computeRoleHeadcount,
  getColdCooldownMs,
  getCompromisedMinSec,
  getDcHeadcountGraceMs,
  getHunterPulseMs,
  getRedZoneTimeoutMs,
  getSamplingDurationMs,
  getTimeoutMs,
  type CatchMode,
  type ClientWsMessage,
  type DashboardDevicePin,
  type DashboardSessionSummary,
  type DashboardWsMessage,
  type Env,
  type HunterPulsePin,
  type SessionPlayerView,
  type SessionSnapshot,
  type SessionWsMessage,
  type SubPhase,
} from "./types";

interface WsAttachment {
  playerId: string | null;
}

interface SamplingState {
  endsAtMs: number;
  samples: Array<{ lat: number; lon: number }>;
}

export class LocationHub extends DurableObject<Env> {
  // Per-session room state
  private sessionId: string | null = null;
  private hostPlayerId: string | null = null;
  private sessionState: "WAITING_LOBBY" | "IN_GAME" | "ENDED" | null = null;
  private catchMode: CatchMode = "elimination";
  private subPhase: SubPhase = "HIDING";
  private hideEndsAtMs: number | null = null;
  private matchEndsAtMs: number | null = null;
  private nextHunterPulseMs: number | null = null;
  private activePlayers = new Map<string, SessionPlayerView>();
  private samplingBuffers = new Map<string, SamplingState>();
  private dcHeadcountDroppedIds = new Set<string>();

  private getSocketPlayerId(ws: WebSocket): string | null {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    return att?.playerId ?? null;
  }

  private getViewerRoleAndStatus(playerId: string | null): {
    role: "hunter" | "runner" | null;
    status: string | null;
  } {
    if (!playerId) return { role: null, status: null };
    const p = this.activePlayers.get(playerId);
    if (!p) return { role: null, status: null };
    return { role: p.role, status: p.status };
  }

  private filterSnapshotForViewer(
    snapshot: SessionSnapshot,
    viewerPlayerId: string | null,
  ): SessionSnapshot {
    if (snapshot.state !== "IN_GAME") {
      return snapshot;
    }

    const viewer = viewerPlayerId
      ? snapshot.players.find((p) => p.player_id === viewerPlayerId)
      : null;

    // Detained players get ZERO pins, circles, or last-known markers until promoted to spectator
    if (viewer?.status === "detained") {
      return {
        ...snapshot,
        players: snapshot.players.map((p) => ({
          ...p,
          lat: null,
          lon: null,
          accuracy_m: null,
          circle_lat: null,
          circle_lon: null,
          last_known_lat: null,
          last_known_lon: null,
          caught_lat: null,
          caught_lon: null,
          catch_pin: undefined,
        })),
      };
    }

    // Spectators or unauthenticated observers see full map state (without private PINs)
    if (!viewer || viewer.status === "spectator") {
      return {
        ...snapshot,
        players: snapshot.players.map((p) => ({
          ...p,
          catch_pin: viewerPlayerId === p.player_id ? p.catch_pin : undefined,
        })),
      };
    }

    const filteredPlayers = snapshot.players.map((p) => {
      const base: SessionPlayerView = {
        ...p,
        catch_pin: viewerPlayerId === p.player_id ? p.catch_pin : undefined,
      };

      if (p.status === "detained") {
        // Detained players do not appear as live pins (Dead/Caught marker still shows at caught_lat/caught_lon)
        base.lat = null;
        base.lon = null;
        base.accuracy_m = null;
      } else if (p.status === "disqualified") {
        // Disqualified players leave a static marker at their disqualification coordinates
        base.circle_lat = null;
        base.circle_lon = null;
        base.last_known_lat = null;
        base.last_known_lon = null;
        base.compromised_until_ms = null;
        base.cold_until_ms = null;
      } else if (viewer.role === "hunter" && p.role === "runner") {
        // Hunters only see exact runner coords while runner is COMPROMISED
        if (p.runner_vis_state !== "COMPROMISED") {
          base.lat = null;
          base.lon = null;
          base.accuracy_m = null;
        }
      } else if (viewer.role === "runner" && p.role === "hunter") {
        // Runners get hunter positions via pulsating hunter_pulse, not live coords
        base.lat = null;
        base.lon = null;
        base.accuracy_m = null;
      } else if (
        viewer.role === "runner" &&
        p.role === "runner" &&
        p.player_id !== viewer.player_id
      ) {
        // Runners see ONLY their own hiding/search circle & timers; for other Runners they see only the live pin
        base.circle_lat = null;
        base.circle_lon = null;
        base.last_known_lat = null;
        base.last_known_lon = null;
        base.compromised_until_ms = null;
        base.cold_until_ms = null;
      }

      return base;
    });

    return {
      ...snapshot,
      players: filteredPlayers,
    };
  }

  private async broadcastSessionUpdated(
    baseSnapshot: SessionSnapshot,
    nowMs: number,
  ): Promise<void> {
    const timeoutMs = getTimeoutMs(this.env);
    const redZoneTimeoutMs = getRedZoneTimeoutMs(this.env);
    const hunterPulseMs = getHunterPulseMs(this.env);

    for (const ws of this.ctx.getWebSockets()) {
      const viewerId = this.getSocketPlayerId(ws);
      let snapForViewer = baseSnapshot;
      const viewer = viewerId
        ? baseSnapshot.players.find((p) => p.player_id === viewerId)
        : null;
      if (
        viewerId &&
        baseSnapshot.state === "IN_GAME" &&
        viewer?.role === "runner" &&
        viewer.status !== "detained" &&
        viewer.status !== "spectator"
      ) {
        const withPin = await getSessionSnapshot(
          this.env.DB,
          baseSnapshot.session_id,
          timeoutMs,
          nowMs,
          {
            redZoneTimeoutMs,
            hunterPulseMs,
            viewerPlayerId: viewerId,
          },
        );
        if (withPin) snapForViewer = withPin;
      }
      this.sendToSocket(ws, {
        type: "session_updated",
        session: this.filterSnapshotForViewer(snapForViewer, viewerId),
      });
    }
  }

  private sendToSocket(ws: WebSocket, message: SessionWsMessage | DashboardWsMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      try {
        ws.close(1011, "Failed to deliver message");
      } catch {
        // ignore
      }
    }
  }

  private broadcast(
    message: SessionWsMessage | DashboardWsMessage,
    excludeWs?: WebSocket,
  ): void {
    const serialized = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      if (excludeWs && ws === excludeWs) continue;
      try {
        ws.send(serialized);
      } catch {
        try {
          ws.close(1011, "Failed to deliver message");
        } catch {
          // ignore
        }
      }
    }
  }

  private broadcastToRole(
    roles: Array<"hunter" | "runner" | "spectator" | "detained" | "observer">,
    message: SessionWsMessage,
  ): void {
    const serialized = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      const pid = this.getSocketPlayerId(ws);
      const { role, status } = this.getViewerRoleAndStatus(pid);
      const bucket =
        !role
          ? "observer"
          : status === "detained"
            ? "detained"
            : status === "spectator"
              ? "spectator"
              : role;
      if (!roles.includes(bucket)) continue;
      try {
        ws.send(serialized);
      } catch {
        // ignore
      }
    }
  }

  private sendToPlayer(playerId: string, message: SessionWsMessage): void {
    const serialized = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      if (this.getSocketPlayerId(ws) === playerId) {
        try {
          ws.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  }

  private broadcastGameEvent(
    eventType: string,
    message: string,
    roles?: Array<"hunter" | "runner" | "spectator" | "observer">,
  ): void {
    const msg: SessionWsMessage = {
      type: "game_event",
      event_type: eventType,
      message,
      timestamp: new Date().toISOString(),
    };
    if (roles) {
      this.broadcastToRole(roles, msg);
    } else {
      this.broadcast(msg);
    }
  }

  private sendHunterAlert(eventType: string, message: string, nowMs: number): void {
    const msg: SessionWsMessage = {
      type: "game_event",
      event_type: eventType,
      message,
      severity: "crucial",
      timestamp: new Date(nowMs).toISOString(),
    };
    this.broadcastToRole(["hunter", "spectator", "observer"], msg);
  }

  private sendRunnerAlert(
    eventType: string,
    opts: {
      targetPlayerId: string;
      selfMessage: string;
      teammateMessage: string;
      selfEventType?: string;
    },
    nowMs: number,
  ): void {
    const timestamp = new Date(nowMs).toISOString();
    const selfMsg: SessionWsMessage = {
      type: "game_event",
      event_type: opts.selfEventType ?? eventType,
      message: opts.selfMessage,
      severity: "crucial",
      timestamp,
    };
    const teammateMsg: SessionWsMessage = {
      type: "game_event",
      event_type: eventType,
      message: opts.teammateMessage,
      severity: "update",
      timestamp,
    };
    for (const ws of this.ctx.getWebSockets()) {
      const pid = this.getSocketPlayerId(ws);
      const { role, status } = this.getViewerRoleAndStatus(pid);
      if (pid === opts.targetPlayerId) {
        this.sendToSocket(ws, selfMsg);
      } else if (role === "runner" || status === "detained") {
        this.sendToSocket(ws, teammateMsg);
      }
    }
  }

  private broadcastRunnerVisUpdate(
    player: SessionPlayerView,
    samplingEndsAtMs: number | null = null,
  ): void {
    const msg: SessionWsMessage = {
      type: "runner_vis_update",
      player_id: player.player_id,
      name: player.name,
      vis_state: player.runner_vis_state,
      circle_lat: player.circle_lat,
      circle_lon: player.circle_lon,
      circle_radius_m: player.circle_radius_m,
      compromised_until_ms: player.compromised_until_ms,
      cold_until_ms: player.cold_until_ms,
      sampling_ends_at_ms: samplingEndsAtMs,
      last_known_lat: player.last_known_lat,
      last_known_lon: player.last_known_lon,
    };
    // Hunters/spectators/observers see all Runner search circles; Runners ONLY receive their own circle
    this.broadcastToRole(["hunter", "spectator", "observer"], msg);
    this.sendToPlayer(player.player_id, msg);
  }

  private sendHunterPulse(): void {
    const hunters: HunterPulsePin[] = [];
    for (const p of this.activePlayers.values()) {
      if (
        p.role === "hunter" &&
        p.status !== "left" &&
        p.status !== "disqualified" &&
        p.status !== "detained" &&
        p.status !== "spectator" &&
        p.lat !== null &&
        p.lon !== null
      ) {
        hunters.push({
          player_id: p.player_id,
          name: p.name,
          lat: p.lat,
          lon: p.lon,
          accuracy_m: p.accuracy_m,
          last_seen_ms: p.last_seen_ms,
        });
      }
    }
    this.broadcastToRole(["runner"], {
      type: "hunter_pulse",
      hunters,
      pulse_ms: getHunterPulseMs(this.env),
    });
  }

  private async persistMeta(): Promise<void> {
    if (this.sessionId) await this.ctx.storage.put("sessionId", this.sessionId);
    if (this.hostPlayerId) await this.ctx.storage.put("hostPlayerId", this.hostPlayerId);
    if (this.sessionState) await this.ctx.storage.put("sessionState", this.sessionState);
    await this.ctx.storage.put("catchMode", this.catchMode);
    await this.ctx.storage.put("subPhase", this.subPhase);
    await this.ctx.storage.put("hideEndsAtMs", this.hideEndsAtMs);
    await this.ctx.storage.put("matchEndsAtMs", this.matchEndsAtMs);
    await this.ctx.storage.put("nextHunterPulseMs", this.nextHunterPulseMs);
  }

  private async finishMatch(
    winner: "hunters" | "runners" | "none",
    reason: string,
    nowMs: number,
  ): Promise<void> {
    if (!this.sessionId || this.sessionState === "ENDED") return;
    const sid = this.sessionId;
    const nowIso = new Date(nowMs).toISOString();

    this.sessionState = "ENDED";
    const priorPlayers = Array.from(this.activePlayers.values());
    this.activePlayers.clear();
    this.samplingBuffers.clear();
    this.dcHeadcountDroppedIds.clear();
    await this.ctx.storage.deleteAlarm();
    await this.persistMeta();

    await endGameSession(this.env.DB, sid, nowIso);
    this.broadcast({
      type: "match_ended",
      session_id: sid,
      winner,
      reason,
    });

    const dashboardStub = this.env.LOCATION_HUB.get(
      this.env.LOCATION_HUB.idFromName("dashboard"),
    );
    for (const p of priorPlayers) {
      await dashboardStub.fetch("https://hub.internal/internal/dashboard/device-removed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: `${sid}:${p.player_id}`,
          session_id: sid,
          player_id: p.player_id,
        }),
      });
    }
    await dashboardStub.fetch("https://hub.internal/internal/dashboard/session-removed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sid }),
    });
  }

  private async evaluateWinCondition(
    triggers: Set<"hunter" | "runner" | "timer">,
    nowMs: number,
  ): Promise<boolean> {
    if (!this.sessionId || this.sessionState !== "IN_GAME") return false;

    const timeoutMs = getTimeoutMs(this.env);
    const dcGraceMs = getDcHeadcountGraceMs(this.env);
    const hc = computeRoleHeadcount(
      this.activePlayers.values(),
      nowMs,
      timeoutMs,
      dcGraceMs,
    );

    this.broadcast({
      type: "headcount_update",
      hunters: hc.hunters,
      runners: hc.runners,
    });

    if (triggers.has("timer")) {
      if (hc.runners > 0) {
        await this.finishMatch("runners", "Time's up! Runners survived!", nowMs);
      } else {
        await this.finishMatch("hunters", "Time's up! No Runners remaining.", nowMs);
      }
      return true;
    }

    if (triggers.has("runner") && hc.runners === 0) {
      if (hc.hunters > 0) {
        await this.finishMatch(
          "hunters",
          "All Runners are out! Hunters win!",
          nowMs,
        );
      } else {
        await this.finishMatch("none", "No active players remaining.", nowMs);
      }
      return true;
    }

    if (triggers.has("hunter") && hc.hunters === 0) {
      if (hc.runners > 0) {
        await this.finishMatch(
          "runners",
          "No Hunters remaining! Runners win!",
          nowMs,
        );
      } else {
        await this.finishMatch("none", "No active players remaining.", nowMs);
      }
      return true;
    }

    return false;
  }

  private async scheduleNextAlarm(): Promise<void> {
    if (!this.sessionId || this.sessionState !== "IN_GAME") {
      await this.ctx.storage.deleteAlarm();
      return;
    }

    const timeoutMs = getTimeoutMs(this.env);
    const dcGraceMs = getDcHeadcountGraceMs(this.env);
    const redZoneTimeoutMs = getRedZoneTimeoutMs(this.env);
    let earliestDeadlineMs = Infinity;

    const consider = (ts: number | null | undefined) => {
      if (typeof ts === "number" && Number.isFinite(ts) && ts < earliestDeadlineMs) {
        earliestDeadlineMs = ts;
      }
    };

    if (this.subPhase === "HIDING" && this.hideEndsAtMs !== null) {
      consider(this.hideEndsAtMs);
    }

    if (this.matchEndsAtMs !== null) {
      consider(this.matchEndsAtMs);
    }

    if (this.nextHunterPulseMs !== null) {
      consider(this.nextHunterPulseMs);
    }

    for (const s of this.samplingBuffers.values()) {
      consider(s.endsAtMs);
    }

    for (const player of this.activePlayers.values()) {
      if (player.status === "detained") {
        if (player.detained_until_ms !== null) {
          consider(player.detained_until_ms);
        }
        continue;
      }
      if (player.status === "spectator") continue;

      if (player.status === "active") {
        consider(player.last_seen_ms + timeoutMs);
      } else if (
        player.status === "disconnected" &&
        !this.dcHeadcountDroppedIds.has(player.player_id)
      ) {
        // Still in 30s DC grace window (60s total) -> schedule headcount drop alarm
        consider(player.last_seen_ms + timeoutMs + dcGraceMs);
      }

      if (player.red_zone_entered_at_ms !== null) {
        consider(player.red_zone_entered_at_ms + redZoneTimeoutMs);
      }
      if (player.role === "runner") {
        if (player.runner_vis_state === "COMPROMISED" && player.compromised_until_ms !== null) {
          consider(player.compromised_until_ms);
        }
        if (player.runner_vis_state === "COLD" && player.cold_until_ms !== null) {
          consider(player.cold_until_ms);
        }
      }
    }

    if (!Number.isFinite(earliestDeadlineMs)) {
      await this.ctx.storage.deleteAlarm();
      return;
    }

    const nextAlarmMs = Math.max(Date.now() + 150, earliestDeadlineMs);
    await this.ctx.storage.setAlarm(nextAlarmMs);
  }

  private async hydrateSession(sessionId: string, nowMs: number): Promise<SessionSnapshot | null> {
    this.sessionId = sessionId;
    const timeoutMs = getTimeoutMs(this.env);
    const dcGraceMs = getDcHeadcountGraceMs(this.env);
    const redZoneTimeoutMs = getRedZoneTimeoutMs(this.env);
    const hunterPulseMs = getHunterPulseMs(this.env);

    const snapshot = await getSessionSnapshot(this.env.DB, sessionId, timeoutMs, nowMs, {
      includeExpired: true,
      dcGraceMs,
      redZoneTimeoutMs,
      hunterPulseMs,
    });
    if (!snapshot) {
      this.sessionState = "ENDED";
      this.activePlayers.clear();
      return null;
    }

    this.hostPlayerId = snapshot.host_player_id;
    this.sessionState = snapshot.state;
    this.catchMode = snapshot.catch_mode;
    this.subPhase = snapshot.sub_phase;
    this.hideEndsAtMs = snapshot.hide_ends_at_ms;
    this.matchEndsAtMs = snapshot.started_at
      ? Date.parse(snapshot.started_at) + snapshot.duration_sec * 1000
      : null;
    this.activePlayers.clear();
    for (const p of snapshot.players) {
      if (p.status !== "disqualified") {
        this.activePlayers.set(p.player_id, p);
      }
    }

    if (this.sessionState === "IN_GAME" && this.nextHunterPulseMs === null) {
      this.nextHunterPulseMs =
        (await this.ctx.storage.get<number | null>("nextHunterPulseMs")) ??
        nowMs + hunterPulseMs;
    }

    await this.persistMeta();
    return snapshot;
  }

  private async startSamplingForRunner(
    player: SessionPlayerView,
    nowMs: number,
    reason: "seeking_start" | "after_cold" = "seeking_start",
  ): Promise<void> {
    if (!this.sessionId) return;
    const samplingDurationMs = getSamplingDurationMs(this.env);
    const endsAtMs = nowMs + samplingDurationMs;
    const updated: SessionPlayerView = {
      ...player,
      runner_vis_state: "SAMPLING",
      circle_lat: null,
      circle_lon: null,
      circle_radius_m: SEARCH_CIRCLE_RADIUS_M,
      compromised_until_ms: null,
      cold_until_ms: null,
      last_known_lat: null,
      last_known_lon: null,
    };
    this.activePlayers.set(player.player_id, updated);
    this.samplingBuffers.set(player.player_id, {
      endsAtMs,
      samples:
        player.lat !== null && player.lon !== null
          ? [{ lat: player.lat, lon: player.lon }]
          : [],
    });

    await updateRunnerVisibility(this.env.DB, {
      sessionId: this.sessionId,
      playerId: player.player_id,
      visState: "SAMPLING",
      circleLat: null,
      circleLon: null,
      circleRadiusM: SEARCH_CIRCLE_RADIUS_M,
      compromisedUntilMs: null,
      coldUntilMs: null,
      lastKnownLat: null,
      lastKnownLon: null,
    });

    this.broadcastRunnerVisUpdate(updated, endsAtMs);
    // Tell runner client to switch to 1s GPS polling for the 5s sampling window
    this.sendToPlayer(player.player_id, {
      type: "poll_interval",
      interval_ms: 1000,
      reason: "sampling",
    });

    if (reason === "after_cold") {
      const sampleSec = Math.max(1, Math.round(samplingDurationMs / 1000));
      this.sendHunterAlert(
        "circle_resampling",
        `📡 [HUNTER ALERT] ${player.name}'s cold cooldown ended — locking new search area (${sampleSec}s)!`,
        nowMs,
      );
      this.sendRunnerAlert(
        "circle_resampling",
        {
          targetPlayerId: player.player_id,
          selfMessage: `📡 Cold cooldown ended — locking your new 20m hiding circle (${sampleSec}s)…`,
          teammateMessage: `ℹ️ Update: ${player.name}'s cold cooldown ended — new search area locking.`,
        },
        nowMs,
      );
    }
  }

  private async finalizeSamplingForRunner(
    player: SessionPlayerView,
    nowMs: number,
  ): Promise<void> {
    if (!this.sessionId) return;
    const buf = this.samplingBuffers.get(player.player_id);
    this.samplingBuffers.delete(player.player_id);

    const avg =
      (buf && averageCoordinates(buf.samples)) ||
      (player.lat !== null && player.lon !== null
        ? { lat: player.lat, lon: player.lon }
        : null);

    if (!avg) return;

    // Place a dot uniformly at random within 15m of averaged GPS -> center of 20m search circle
    const center = randomPointInCircle(avg.lat, avg.lon, SEARCH_OFFSET_RADIUS_M);

    const updated: SessionPlayerView = {
      ...player,
      runner_vis_state: "IN_CIRCLE",
      circle_lat: center.lat,
      circle_lon: center.lon,
      circle_radius_m: SEARCH_CIRCLE_RADIUS_M,
      compromised_until_ms: null,
      cold_until_ms: null,
      last_known_lat: null,
      last_known_lon: null,
    };
    this.activePlayers.set(player.player_id, updated);

    await updateRunnerVisibility(this.env.DB, {
      sessionId: this.sessionId,
      playerId: player.player_id,
      visState: "IN_CIRCLE",
      circleLat: center.lat,
      circleLon: center.lon,
      circleRadiusM: SEARCH_CIRCLE_RADIUS_M,
      compromisedUntilMs: null,
      coldUntilMs: null,
      lastKnownLat: null,
      lastKnownLon: null,
    });

    this.broadcastRunnerVisUpdate(updated, null);
    // Restore runner's normal 2s polling interval
    this.sendToPlayer(player.player_id, {
      type: "poll_interval",
      interval_ms: 2000,
      reason: "normal",
    });

    this.sendHunterAlert(
      "search_circle_ready",
      `🎯 [HUNTER ALERT] ${player.name}'s ${SEARCH_CIRCLE_RADIUS_M}m search area is active on the map!`,
      nowMs,
    );
    this.sendRunnerAlert(
      "search_circle_ready",
      {
        targetPlayerId: player.player_id,
        selfMessage: `🟣 Your ${SEARCH_CIRCLE_RADIUS_M}m hiding circle is active — stay inside to avoid being compromised!`,
        teammateMessage: `ℹ️ Update: ${player.name}'s ${SEARCH_CIRCLE_RADIUS_M}m search area has been reinstated.`,
      },
      nowMs,
    );
  }

  private computeNearestHunterDistanceM(lat: number, lon: number): number {
    let minDist = Infinity;
    for (const p of this.activePlayers.values()) {
      if (
        p.role === "hunter" &&
        p.status !== "left" &&
        p.status !== "disqualified" &&
        p.status !== "detained" &&
        p.status !== "spectator" &&
        p.lat !== null &&
        p.lon !== null
      ) {
        const d = haversineDistanceMeters(lat, lon, p.lat, p.lon);
        if (d < minDist) minDist = d;
      }
    }
    return Number.isFinite(minDist) ? minDist : 0;
  }

  private async processTimers(nowMs: number): Promise<void> {
    if (!this.sessionId || this.sessionState !== "IN_GAME") return;

    const timeoutMs = getTimeoutMs(this.env);
    const dcGraceMs = getDcHeadcountGraceMs(this.env);
    const redZoneTimeoutMs = getRedZoneTimeoutMs(this.env);
    const coldCooldownMs = getColdCooldownMs(this.env);
    const hunterPulseMs = getHunterPulseMs(this.env);

    // 0. Match Duration Timer hits 00:00 -> Runners win if any remain
    if (this.matchEndsAtMs !== null && nowMs >= this.matchEndsAtMs) {
      await this.evaluateWinCondition(new Set(["timer"]), nowMs);
      return;
    }

    // 1. HIDING -> SEEKING transition
    if (
      this.subPhase === "HIDING" &&
      this.hideEndsAtMs !== null &&
      nowMs >= this.hideEndsAtMs
    ) {
      this.subPhase = "SEEKING";
      await setSessionSubPhase(this.env.DB, this.sessionId, "SEEKING");
      await this.persistMeta();

      this.broadcastGameEvent(
        "seeking_started",
        "Hiding time is up! Locking search circles (5s) — Seekers are hunting!",
      );

      for (const p of Array.from(this.activePlayers.values())) {
        if (p.role === "runner" && p.status !== "detained" && p.status !== "spectator") {
          await this.startSamplingForRunner(p, nowMs);
        }
      }

      // Broadcast updated session state so HUD switches from HIDING -> SEEKING
      const snap = await getSessionSnapshot(this.env.DB, this.sessionId, timeoutMs, nowMs, {
        redZoneTimeoutMs,
        hunterPulseMs,
      });
      if (snap) {
        await this.broadcastSessionUpdated(snap, nowMs);
      }

      this.sendHunterPulse();
      this.nextHunterPulseMs = nowMs + hunterPulseMs;
      await this.persistMeta();
    }

    // 2. Periodic Hunter Pulse to Runners
    if (this.nextHunterPulseMs !== null && nowMs >= this.nextHunterPulseMs) {
      this.sendHunterPulse();
      this.nextHunterPulseMs = nowMs + hunterPulseMs;
      await this.persistMeta();
    }

    // 3. Sampling completion -> create 20m search circle
    for (const [playerId, buf] of Array.from(this.samplingBuffers.entries())) {
      if (nowMs >= buf.endsAtMs) {
        const player = this.activePlayers.get(playerId);
        if (
          player &&
          player.role === "runner" &&
          player.status !== "detained" &&
          player.status !== "spectator"
        ) {
          await this.finalizeSamplingForRunner(player, nowMs);
        } else {
          this.samplingBuffers.delete(playerId);
        }
      }
    }

    // 4. Compromised expiry -> COLD (last location pin) & Cold expiry -> SAMPLING
    for (const player of Array.from(this.activePlayers.values())) {
      if (
        player.role !== "runner" ||
        player.status === "detained" ||
        player.status === "spectator"
      ) {
        continue;
      }

      if (
        player.runner_vis_state === "COMPROMISED" &&
        player.compromised_until_ms !== null &&
        nowMs >= player.compromised_until_ms
      ) {
        const coldUntilMs = nowMs + coldCooldownMs;
        const updated: SessionPlayerView = {
          ...player,
          runner_vis_state: "COLD",
          circle_lat: null,
          circle_lon: null,
          compromised_until_ms: null,
          cold_until_ms: coldUntilMs,
          last_known_lat: player.lat,
          last_known_lon: player.lon,
        };
        this.activePlayers.set(player.player_id, updated);

        await updateRunnerVisibility(this.env.DB, {
          sessionId: this.sessionId,
          playerId: player.player_id,
          visState: "COLD",
          circleLat: null,
          circleLon: null,
          circleRadiusM: SEARCH_CIRCLE_RADIUS_M,
          compromisedUntilMs: null,
          coldUntilMs,
          lastKnownLat: player.lat,
          lastKnownLon: player.lon,
        });

        this.broadcastRunnerVisUpdate(updated);
        const coldSec = Math.max(1, Math.round(coldCooldownMs / 1000));
        this.sendHunterAlert(
          "trail_cold",
          `❄️ [HUNTER ALERT] ${player.name}'s trail went cold! Last location pinned for ${coldSec}s.`,
          nowMs,
        );
        this.sendRunnerAlert(
          "trail_cold",
          {
            targetPlayerId: player.player_id,
            selfMessage: `❄️ Your trail has gone cold! New search circle locks in ${coldSec}s.`,
            teammateMessage: `ℹ️ Update: ${player.name}'s trail has gone cold (${coldSec}s until new circle).`,
          },
          nowMs,
        );
      } else if (
        player.runner_vis_state === "COLD" &&
        player.cold_until_ms !== null &&
        nowMs >= player.cold_until_ms
      ) {
        await this.startSamplingForRunner(player, nowMs, "after_cold");
      }
    }

    // 4.5 Detained promotion:
    // - Elimination: detained -> spectator (full live map view)
    // - Infection: detained -> active Hunter (unified Hunter view + headcount +1)
    const promotedDetained: SessionPlayerView[] = [];
    for (const [playerId, player] of this.activePlayers.entries()) {
      if (
        player.status === "detained" &&
        player.detained_until_ms !== null &&
        nowMs >= player.detained_until_ms
      ) {
        const nextStatus =
          this.catchMode === "infection" ? "active" : "spectator";
        const promoted: SessionPlayerView = {
          ...player,
          status: nextStatus,
          detained_until_ms: null,
          last_seen_ms:
            this.catchMode === "infection" ? nowMs : player.last_seen_ms,
        };
        this.activePlayers.set(playerId, promoted);
        promotedDetained.push(promoted);
      }
    }

    if (promotedDetained.length > 0) {
      const ids = promotedDetained.map((p) => p.player_id);
      if (this.catchMode === "infection") {
        await promoteDetainedToActiveHunterBatch(
          this.env.DB,
          this.sessionId,
          ids,
          nowMs,
        );
      } else {
        await promoteDetainedToSpectatorBatch(
          this.env.DB,
          this.sessionId,
          ids,
        );
      }

      const snap = await getSessionSnapshot(this.env.DB, this.sessionId, timeoutMs, nowMs, {
        dcGraceMs,
        redZoneTimeoutMs,
        hunterPulseMs,
      });

      if (this.catchMode === "infection") {
        const hc = computeRoleHeadcount(
          this.activePlayers.values(),
          nowMs,
          timeoutMs,
          dcGraceMs,
        );
        this.broadcast({
          type: "headcount_update",
          hunters: hc.hunters,
          runners: hc.runners,
        });
      }

      for (const p of promotedDetained) {
        this.broadcast({
          type: "player_status_changed",
          session_id: this.sessionId,
          player_id: p.player_id,
          status: p.status,
        });

        if (this.catchMode === "infection") {
          this.broadcastGameEvent(
            "hunter_unlocked",
            `☣️ ${p.name} has been released from detention and is now an active Hunter!`,
          );
        } else {
          this.sendToPlayer(p.player_id, {
            type: "game_event",
            event_type: "spectator_unlocked",
            message: "👁️ Detained time ended — you are now a Spectator with full live map view.",
            timestamp: new Date(nowMs).toISOString(),
          });
        }

        if (snap) {
          this.sendToPlayer(p.player_id, {
            type: "session_updated",
            session: this.filterSnapshotForViewer(snap, p.player_id),
          });
        }
      }
    }

    // 5. Red Zone Disqualification, DC (30s) & DC Headcount Expiry (60s total)
    const disqualifiedPlayers: SessionPlayerView[] = [];
    const newlyDcIds: string[] = [];
    const winTriggers = new Set<"hunter" | "runner" | "timer">();

    for (const [playerId, player] of this.activePlayers.entries()) {
      if (player.status === "detained" || player.status === "spectator") continue;

      // Red Zone timeout -> DISQUALIFIED (eliminates both Hunter & Runner, no exception)
      if (
        player.red_zone_entered_at_ms !== null &&
        nowMs - player.red_zone_entered_at_ms >= redZoneTimeoutMs
      ) {
        disqualifiedPlayers.push(player);
        this.activePlayers.delete(playerId);
        this.samplingBuffers.delete(playerId);
        this.dcHeadcountDroppedIds.delete(playerId);
        winTriggers.add(player.role);
        continue;
      }

      // Stage 1 DC (after 30s silence): gray out pin, STILL counts in headcount
      if (player.status === "active" && nowMs - player.last_seen_ms >= timeoutMs) {
        newlyDcIds.push(playerId);
        this.activePlayers.set(playerId, { ...player, status: "disconnected" });
      }

      // Stage 2 DC Headcount Expiry (after 30s + 30s = 60s total silence): drop from headcount
      const current = this.activePlayers.get(playerId);
      if (
        current &&
        current.status === "disconnected" &&
        !this.dcHeadcountDroppedIds.has(playerId) &&
        nowMs - current.last_seen_ms >= timeoutMs + dcGraceMs
      ) {
        this.dcHeadcountDroppedIds.add(playerId);
        winTriggers.add(current.role);
        this.broadcastGameEvent(
          "dc_headcount_expired",
          `⚠️ ${current.name} dropped from headcount after ${Math.round((timeoutMs + dcGraceMs) / 1000)}s of no GPS.`,
        );
      }
    }

    if (disqualifiedPlayers.length > 0 || newlyDcIds.length > 0) {
      const nowIso = new Date(nowMs).toISOString();
      const dashboardStub = this.env.LOCATION_HUB.get(
        this.env.LOCATION_HUB.idFromName("dashboard"),
      );

      if (disqualifiedPlayers.length > 0) {
        const dqIds = disqualifiedPlayers.map((p) => p.player_id);
        await markPlayersDisqualifiedBatch(this.env.DB, this.sessionId, dqIds, nowIso);
        for (const p of disqualifiedPlayers) {
          this.broadcast({
            type: "player_disqualified",
            session_id: this.sessionId,
            player_id: p.player_id,
            reason: "Disqualified: stayed in Red Zone past timeout",
            name: p.name,
            role: p.role,
            lat: p.lat,
            lon: p.lon,
          });
          this.broadcastGameEvent(
            "player_disqualified",
            `🚫 ${p.name} (${p.role.toUpperCase()}) was disqualified for staying in the Red Zone!`,
          );
          await dashboardStub.fetch("https://hub.internal/internal/dashboard/device-removed", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              key: `${this.sessionId}:${p.player_id}`,
              session_id: this.sessionId,
              player_id: p.player_id,
            }),
          });
        }
      }

      if (newlyDcIds.length > 0) {
        await markPlayersDisconnectedBatch(this.env.DB, this.sessionId, newlyDcIds, nowIso);
        for (const playerId of newlyDcIds) {
          this.broadcast({
            type: "player_disconnected",
            session_id: this.sessionId,
            player_id: playerId,
          });
          await dashboardStub.fetch("https://hub.internal/internal/dashboard/device-status", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              key: `${this.sessionId}:${playerId}`,
              session_id: this.sessionId,
              player_id: playerId,
              status: "disconnected",
            }),
          });
        }
      }

      const refreshed = await getSessionSnapshot(
        this.env.DB,
        this.sessionId,
        timeoutMs,
        nowMs,
        { dcGraceMs, redZoneTimeoutMs, hunterPulseMs },
      );
      if (refreshed) {
        await dashboardStub.fetch("https://hub.internal/internal/dashboard/session-changed", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session_id: refreshed.session_id,
            host_player_id: refreshed.host_player_id,
            state: refreshed.state,
            game_mode: refreshed.game_mode,
            catch_mode: refreshed.catch_mode,
            sub_phase: refreshed.sub_phase,
            duration_sec: refreshed.duration_sec,
            zone: refreshed.zone,
            created_at: refreshed.created_at,
            started_at: refreshed.started_at,
            players: refreshed.players,
          }),
        });
      }
    }

    if (winTriggers.size > 0) {
      await this.evaluateWinCondition(winTriggers, nowMs);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const nowMs = Date.now();

    // --- WebSocket: Global Dashboard ---
    if (url.pathname === "/ws/dashboard") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected Upgrade: websocket", { status: 426 });
      }

      const timeoutMs = getTimeoutMs(this.env);
      const { sessions, devices } = await listActiveSessions(
        this.env.DB,
        timeoutMs,
        nowMs,
      );

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);

      const msg: DashboardWsMessage = {
        type: "dashboard_snapshot",
        sessions,
        devices,
        timeout_ms: timeoutMs,
      };
      server.send(JSON.stringify(msg));
      return new Response(null, { status: 101, webSocket: client });
    }

    // --- WebSocket: Per-Session Room ---
    const wsSessionMatch = url.pathname.match(/^\/ws\/sessions\/([^/]+)$/);
    if (wsSessionMatch) {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("Expected Upgrade: websocket", { status: 426 });
      }

      const sessionId = decodeURIComponent(wsSessionMatch[1]);
      const viewerId = request.headers.get("X-Player-Id");
      const snapshot = await this.hydrateSession(sessionId, nowMs);
      if (!snapshot || snapshot.state === "ENDED") {
        return new Response("Session not found or ended", { status: 404 });
      }

      await this.processTimers(nowMs);
      await this.scheduleNextAlarm();

      // Re-fetch with viewer's own catch_pin included
      const viewerSnap = await getSessionSnapshot(
        this.env.DB,
        sessionId,
        getTimeoutMs(this.env),
        nowMs,
        {
          redZoneTimeoutMs: getRedZoneTimeoutMs(this.env),
          hunterPulseMs: getHunterPulseMs(this.env),
          viewerPlayerId: viewerId,
        },
      );

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      const attachment: WsAttachment = { playerId: viewerId };
      server.serializeAttachment(attachment);

      const filtered = this.filterSnapshotForViewer(viewerSnap ?? snapshot, viewerId);
      server.send(
        JSON.stringify({
          type: "session_snapshot",
          session: filtered,
        } satisfies SessionWsMessage),
      );
      return new Response(null, { status: 101, webSocket: client });
    }

    // --- Internal: Session Room Events ---
    if (url.pathname === "/internal/session/sync" && request.method === "POST") {
      const snapshot = (await request.json()) as SessionSnapshot;
      this.sessionId = snapshot.session_id;
      this.hostPlayerId = snapshot.host_player_id;
      this.sessionState = snapshot.state;
      this.catchMode = snapshot.catch_mode;
      this.subPhase = snapshot.sub_phase;
      this.hideEndsAtMs = snapshot.hide_ends_at_ms;
      this.matchEndsAtMs = snapshot.started_at
        ? Date.parse(snapshot.started_at) + snapshot.duration_sec * 1000
        : null;
      this.activePlayers.clear();
      for (const p of snapshot.players) {
        if (p.status !== "disqualified") {
          this.activePlayers.set(p.player_id, p);
        }
      }

      if (snapshot.state === "IN_GAME" && this.nextHunterPulseMs === null) {
        this.nextHunterPulseMs = nowMs + getHunterPulseMs(this.env);
      }
      await this.persistMeta();

      // Send role-filtered snapshot (with each player's own catch_pin if runner)
      await this.broadcastSessionUpdated(snapshot, nowMs);

      await this.scheduleNextAlarm();
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/zone" && request.method === "POST") {
      const body = (await request.json()) as {
        lat: number | null;
        lon: number | null;
        r: number;
        y: number;
        d: number;
        h?: number;
        cm?: "elimination" | "infection";
        id_sec?: number;
      };
      if (body.cm) {
        this.catchMode = body.cm;
      }
      this.broadcast({
        type: "zone_updated",
        lat: body.lat,
        lon: body.lon,
        r: body.r,
        y: body.y,
        d: body.d,
        h: body.h,
        cm: body.cm,
        id_sec: body.id_sec,
      });
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/location" && request.method === "POST") {
      let player = (await request.json()) as SessionPlayerView;
      this.sessionId = player.session_id;
      this.sessionState = "IN_GAME";
      await this.persistMeta();

      const prev = this.activePlayers.get(player.player_id);
      const wasDroppedFromHeadcount = this.dcHeadcountDroppedIds.delete(player.player_id);
      if (prev) {
        // Keep authoritative DO visibility state in sync
        player = {
          ...player,
          runner_vis_state: prev.runner_vis_state,
          circle_lat: prev.circle_lat,
          circle_lon: prev.circle_lon,
          circle_radius_m: prev.circle_radius_m,
          compromised_until_ms: prev.compromised_until_ms,
          cold_until_ms: prev.cold_until_ms,
          last_known_lat: prev.last_known_lat,
          last_known_lon: prev.last_known_lon,
        };
      }
      this.activePlayers.set(player.player_id, player);

      // If player was previously dropped from headcount (>60s DC), reinstating them increases headcount
      if (wasDroppedFromHeadcount) {
        const hc = computeRoleHeadcount(
          this.activePlayers.values(),
          nowMs,
          getTimeoutMs(this.env),
          getDcHeadcountGraceMs(this.env),
        );
        this.broadcast({
          type: "headcount_update",
          hunters: hc.hunters,
          runners: hc.runners,
        });
        this.broadcastGameEvent(
          "player_reinstated",
          `🔄 ${player.name} (${player.role.toUpperCase()}) reconnected and rejoined headcount!`,
        );
      }

      let compromisedMeta: {
        vis_state: SessionPlayerView["runner_vis_state"];
        compromised_until_ms: number | null;
        compromised_duration_sec: number | null;
      } = {
        vis_state: player.runner_vis_state,
        compromised_until_ms: player.compromised_until_ms,
        compromised_duration_sec: null,
      };

      // Hide & Seek Runner visibility rules
      if (player.role === "runner" && player.lat !== null && player.lon !== null) {
        if (player.runner_vis_state === "SAMPLING") {
          const buf = this.samplingBuffers.get(player.player_id);
          if (buf) {
            buf.samples.push({ lat: player.lat, lon: player.lon });
          }
        } else if (
          player.runner_vis_state === "IN_CIRCLE" &&
          player.circle_lat !== null &&
          player.circle_lon !== null
        ) {
          const distFromCircle = haversineDistanceMeters(
            player.circle_lat,
            player.circle_lon,
            player.lat,
            player.lon,
          );
          if (distFromCircle > player.circle_radius_m) {
            // Runner left their search circle -> COMPROMISED!
            const nearestHunterDist = this.computeNearestHunterDistanceM(
              player.lat,
              player.lon,
            );
            const durationMs = computeCompromisedDurationMs(
              nearestHunterDist,
              getCompromisedMinSec(this.env),
            );
            const untilMs = nowMs + durationMs;
            const durationSec = Math.round(durationMs / 1000);

            player = {
              ...player,
              runner_vis_state: "COMPROMISED",
              circle_lat: null,
              circle_lon: null,
              compromised_until_ms: untilMs,
              cold_until_ms: null,
              last_known_lat: null,
              last_known_lon: null,
            };
            this.activePlayers.set(player.player_id, player);

            await updateRunnerVisibility(this.env.DB, {
              sessionId: player.session_id,
              playerId: player.player_id,
              visState: "COMPROMISED",
              circleLat: null,
              circleLon: null,
              circleRadiusM: SEARCH_CIRCLE_RADIUS_M,
              compromisedUntilMs: untilMs,
              coldUntilMs: null,
              lastKnownLat: null,
              lastKnownLon: null,
            });

            compromisedMeta = {
              vis_state: "COMPROMISED",
              compromised_until_ms: untilMs,
              compromised_duration_sec: durationSec,
            };

            this.broadcastRunnerVisUpdate(player);
            this.sendHunterAlert(
              "runner_compromised",
              `🚨 [HUNTER ALERT] ${player.name} left their search circle! Live GPS feed active for ${durationSec}s!`,
              nowMs,
            );
            this.sendRunnerAlert(
              "runner_compromised",
              {
                targetPlayerId: player.player_id,
                selfEventType: "location_compromised",
                selfMessage: `⚠️ LOCATION COMPROMISED! You left your search circle — Hunters have your live feed for ${durationSec}s!`,
                teammateMessage: `ℹ️ Update: ${player.name}'s location is compromised for ${durationSec}s.`,
              },
              nowMs,
            );
          }
        }
      }

      // Role-filtered location broadcast
      if (player.role === "hunter") {
        // Hunters see other hunters live; runners receive hunters via hunter_pulse only
        this.broadcastToRole(["hunter", "spectator", "observer"], {
          type: "location_update",
          player,
        });
      } else {
        // Runners always see other runners live
        this.broadcastToRole(["runner", "spectator", "observer"], {
          type: "location_update",
          player,
        });
        // Hunters only see runner live while runner is COMPROMISED
        if (player.runner_vis_state === "COMPROMISED") {
          this.broadcastToRole(["hunter"], {
            type: "location_update",
            player,
          });
        }
      }

      await this.scheduleNextAlarm();
      return Response.json({ ok: true, ...compromisedMeta });
    }

    if (url.pathname === "/internal/session/event" && request.method === "POST") {
      const body = (await request.json()) as {
        event_type: string;
        message: string;
      };
      this.broadcastGameEvent(body.event_type, body.message);
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/caught" && request.method === "POST") {
      const body = (await request.json()) as {
        session_id: string;
        catcher_id: string;
        catcher_name: string;
        target_id: string;
        target_name: string;
        catch_mode: "elimination" | "infection";
        caught_lat: number | null;
        caught_lon: number | null;
        detained_until_ms: number | null;
      };
      this.samplingBuffers.delete(body.target_id);
      this.broadcast({
        type: "player_caught",
        ...body,
      });
      this.broadcastGameEvent(
        "player_caught",
        body.catch_mode === "infection"
          ? `☣️ ${body.catcher_name} infected ${body.target_name}! Detained before joining the Hunters.`
          : `🎯 ${body.catcher_name} caught ${body.target_name}! (${body.target_name} is now Detained for 1 min)`,
      );
      await this.scheduleNextAlarm();
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/match-ended" && request.method === "POST") {
      const body = (await request.json()) as {
        session_id: string;
        winner: "hunters" | "runners" | "none";
        reason: string;
      };
      this.sessionState = "ENDED";
      this.activePlayers.clear();
      this.samplingBuffers.clear();
      await this.ctx.storage.deleteAlarm();
      this.broadcast({
        type: "match_ended",
        session_id: body.session_id,
        winner: body.winner,
        reason: body.reason,
      });
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/disconnect" && request.method === "POST") {
      const body = (await request.json()) as {
        session_id: string;
        player_id: string;
      };
      this.sessionId = body.session_id;
      const existing = this.activePlayers.get(body.player_id);
      if (existing) {
        this.activePlayers.set(body.player_id, { ...existing, status: "disconnected" });
      }

      this.broadcast({
        type: "player_disconnected",
        session_id: body.session_id,
        player_id: body.player_id,
      });
      await this.scheduleNextAlarm();
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/left" && request.method === "POST") {
      const body = (await request.json()) as {
        session_id: string;
        player_id: string;
      };
      this.sessionId = body.session_id;
      const leaving = this.activePlayers.get(body.player_id);
      this.activePlayers.delete(body.player_id);
      this.samplingBuffers.delete(body.player_id);
      this.dcHeadcountDroppedIds.delete(body.player_id);

      this.broadcast({
        type: "player_left",
        session_id: body.session_id,
        player_id: body.player_id,
      });

      if (this.sessionState === "IN_GAME" && leaving) {
        await this.evaluateWinCondition(new Set([leaving.role]), nowMs);
      }
      await this.scheduleNextAlarm();
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/disqualified" && request.method === "POST") {
      const body = (await request.json()) as {
        session_id: string;
        player_id: string;
        reason: string;
      };
      this.sessionId = body.session_id;
      const dqPlayer = this.activePlayers.get(body.player_id);
      this.activePlayers.delete(body.player_id);
      this.samplingBuffers.delete(body.player_id);
      this.dcHeadcountDroppedIds.delete(body.player_id);

      this.broadcast({
        type: "player_disqualified",
        session_id: body.session_id,
        player_id: body.player_id,
        reason: body.reason,
        name: dqPlayer?.name,
        role: dqPlayer?.role,
        lat: dqPlayer?.lat ?? null,
        lon: dqPlayer?.lon ?? null,
      });
      if (dqPlayer) {
        this.broadcastGameEvent(
          "player_disqualified",
          `🚫 ${dqPlayer.name} (${dqPlayer.role.toUpperCase()}) was disqualified!`,
        );
      }
      if (this.sessionState === "IN_GAME" && dqPlayer) {
        await this.evaluateWinCondition(new Set([dqPlayer.role]), nowMs);
      }
      await this.scheduleNextAlarm();
      return Response.json({ ok: true });
    }

    if (url.pathname === "/internal/session/ended" && request.method === "POST") {
      const body = (await request.json()) as {
        session_id: string;
        reason: string;
      };
      this.sessionId = body.session_id;
      this.sessionState = "ENDED";
      this.activePlayers.clear();
      this.samplingBuffers.clear();
      await this.ctx.storage.deleteAlarm();

      this.broadcast({
        type: "session_ended",
        session_id: body.session_id,
        reason: body.reason,
      });
      return Response.json({ ok: true });
    }

    // --- Internal: Global Dashboard Events ---
    if (
      url.pathname === "/internal/dashboard/session-changed" &&
      request.method === "POST"
    ) {
      const session = (await request.json()) as DashboardSessionSummary;
      this.broadcast({ type: "session_changed", session });
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/dashboard/session-removed" &&
      request.method === "POST"
    ) {
      const body = (await request.json()) as { session_id: string };
      this.broadcast({ type: "session_removed", session_id: body.session_id });
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/dashboard/device-update" &&
      request.method === "POST"
    ) {
      const device = (await request.json()) as DashboardDevicePin;
      this.broadcast({ type: "device_update", device });
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/dashboard/device-status" &&
      request.method === "POST"
    ) {
      const body = (await request.json()) as {
        key: string;
        session_id: string;
        player_id: string;
        status:
          | "active"
          | "disconnected"
          | "left"
          | "disqualified"
          | "detained"
          | "spectator";
      };
      this.broadcast({
        type: "device_status",
        key: body.key,
        session_id: body.session_id,
        player_id: body.player_id,
        status: body.status,
      });
      return Response.json({ ok: true });
    }

    if (
      url.pathname === "/internal/dashboard/device-removed" &&
      request.method === "POST"
    ) {
      const body = (await request.json()) as {
        key: string;
        session_id: string;
        player_id: string;
      };
      this.broadcast({
        type: "device_removed",
        key: body.key,
        session_id: body.session_id,
        player_id: body.player_id,
      });
      return Response.json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  }

  async alarm(): Promise<void> {
    if (!this.sessionId) {
      this.sessionId = (await this.ctx.storage.get<string>("sessionId")) ?? null;
    }
    if (!this.sessionId) return;
    const nowMs = Date.now();
    await this.hydrateSession(this.sessionId, nowMs);
    await this.processTimers(nowMs);
    await this.scheduleNextAlarm();
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;
    try {
      const parsed = JSON.parse(message) as Partial<ClientWsMessage>;
      if (parsed.type === "ping") {
        ws.send(JSON.stringify({ type: "pong" }));
        return;
      }

      if (parsed.type === "zone_preview") {
        const attachment = ws.deserializeAttachment() as WsAttachment | null;
        if (!this.hostPlayerId) {
          this.hostPlayerId = (await this.ctx.storage.get<string>("hostPlayerId")) ?? null;
        }
        if (!this.sessionState) {
          this.sessionState =
            (await this.ctx.storage.get<"WAITING_LOBBY" | "IN_GAME" | "ENDED">(
              "sessionState",
            )) ?? null;
        }
        if (
          !attachment?.playerId ||
          attachment.playerId !== this.hostPlayerId ||
          this.sessionState !== "WAITING_LOBBY"
        ) {
          return;
        }

        const { lat, lon, r } = parsed;
        if (
          typeof lat !== "number" ||
          typeof lon !== "number" ||
          typeof r !== "number" ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          !Number.isFinite(r) ||
          lat < -90 ||
          lat > 90 ||
          lon < -180 ||
          lon > 180 ||
          r < MIN_ZONE_RADIUS_M ||
          r > MAX_ZONE_RADIUS_M
        ) {
          return;
        }

        this.broadcast(
          {
            type: "zone_preview",
            lat: Number(lat.toFixed(6)),
            lon: Number(lon.toFixed(6)),
            r: Math.round(r),
          },
          ws,
        );
      }
    } catch {
      // Ignore malformed client frames
    }
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // ignore
    }
  }

  webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, "WebSocket error");
    } catch {
      // ignore
    }
  }
}

export { endGameSession };
