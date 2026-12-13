import { extractPlayerToken, hashToken } from "./auth";
import { getPlayerByTokenHash } from "./db";
import {
  getDashboardHubStub,
  getSessionHubStub,
  handleCatchPlayer,
  handleCreatePlayer,
  handleCreateSession,
  handleDashboardOverview,
  handleDisconnect,
  handleEndSession,
  handleGetMe,
  handleGetSession,
  handleJoinSession,
  handleLeaveSession,
  handleListSessions,
  handleLocationPush,
  handlePlayerHistory,
  handleSetRole,
  handleStartSession,
  handleTestGps,
  handleUpdateSessionConfig,
  jsonResponse,
} from "./game-service";
import { LocationHub } from "./hub";
import { handleTrackerApi } from "./tracker/router";
import { getTimeoutMs, type Env } from "./types";
import { normalizeSessionCode } from "./validation";

export { LocationHub };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // Temporary PWA/Browser GPS API (remove this block + src/tracker/ + public/tracker/ when switching to APK)
    if (pathname.startsWith("/tracker/api/")) {
      return handleTrackerApi(request, env, pathname);
    }

    if (pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        timeout_ms: getTimeoutMs(env),
        timestamp: new Date().toISOString(),
      });
    }

    // --- WebSockets ---
    if (pathname === "/ws/dashboard" && request.method === "GET") {
      return getDashboardHubStub(env).fetch(request);
    }

    const wsSessionMatch = pathname.match(/^\/ws\/sessions\/([^/]+)$/);
    if (wsSessionMatch && request.method === "GET") {
      const sessionId = normalizeSessionCode(decodeURIComponent(wsSessionMatch[1]));
      if (!sessionId) return jsonResponse({ error: "Invalid session code" }, 400);

      // Optional player token authentication so LocationHub knows which socket is the host
      const token =
        url.searchParams.get("token")?.trim() || extractPlayerToken(request);
      let forwardedReq = request;
      if (token) {
        const player = await getPlayerByTokenHash(env.DB, await hashToken(token));
        if (player) {
          const headers = new Headers(request.headers);
          headers.set("X-Player-Id", player.player_id);
          forwardedReq = new Request(request.url, {
            method: request.method,
            headers,
          });
        }
      }
      return getSessionHubStub(env, sessionId).fetch(forwardedReq);
    }

    // --- Players ---
    if (pathname === "/api/players" && request.method === "POST") {
      return handleCreatePlayer(request, env);
    }

    if (pathname === "/api/players/me" && request.method === "GET") {
      return handleGetMe(request, env);
    }

    // --- Core GPS endpoints (future native APK) ---
    if (pathname === "/api/gps/test" && request.method === "POST") {
      return handleTestGps(request, env);
    }

    if (pathname === "/api/location" && request.method === "POST") {
      return handleLocationPush(request, env);
    }

    if (pathname === "/api/disconnect" && request.method === "POST") {
      return handleDisconnect(request, env);
    }

    // --- Game Sessions ---
    if (pathname === "/api/sessions" && request.method === "GET") {
      return handleListSessions(env);
    }

    if (pathname === "/api/sessions" && request.method === "POST") {
      return handleCreateSession(request, env);
    }

    const sessionActionMatch = pathname.match(
      /^\/api\/sessions\/([^/]+)\/(join|role|config|start|catch|leave|end)$/,
    );
    if (sessionActionMatch && request.method === "POST") {
      const sessionId = decodeURIComponent(sessionActionMatch[1]);
      const action = sessionActionMatch[2];
      switch (action) {
        case "join":
          return handleJoinSession(request, env, sessionId);
        case "role":
          return handleSetRole(request, env, sessionId);
        case "config":
          return handleUpdateSessionConfig(request, env, sessionId);
        case "start":
          return handleStartSession(request, env, sessionId);
        case "catch":
          return handleCatchPlayer(request, env, sessionId);
        case "leave":
          return handleLeaveSession(request, env, sessionId);
        case "end":
          return handleEndSession(request, env, sessionId);
      }
    }

    const sessionGetMatch = pathname.match(/^\/api\/sessions\/([^/]+)$/);
    if (sessionGetMatch && request.method === "GET") {
      return handleGetSession(env, decodeURIComponent(sessionGetMatch[1]));
    }

    const historyMatch = pathname.match(
      /^\/api\/sessions\/([^/]+)\/players\/([^/]+)\/history$/,
    );
    if (historyMatch && request.method === "GET") {
      return handlePlayerHistory(
        env,
        decodeURIComponent(historyMatch[1]),
        decodeURIComponent(historyMatch[2]),
        url.searchParams.get("limit"),
      );
    }

    // --- Standalone Dev/Test Global Dashboard API (unauthenticated during testing) ---
    if (pathname === "/api/dashboard" && request.method === "GET") {
      return handleDashboardOverview(env);
    }

    if (pathname.startsWith("/api/")) {
      return jsonResponse({ error: "Not found" }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
