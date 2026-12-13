import type {
  OpenSessionSummary,
  PlayerRecord,
  PlayerRole,
  SessionConfigPatch,
  SessionSnapshot,
} from "./protocol";

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(
  path: string,
  opts: { method?: string; token?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(path, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    const code = typeof data.code === "string" ? data.code : undefined;
    throw new ApiError(msg, res.status, code);
  }
  return data as T;
}

export const gameApi = {
  createPlayer(name: string) {
    return apiFetch<{
      player_id: string;
      player_token: string;
      name: string;
      gps_verified: boolean;
    }>("/api/players", { method: "POST", body: { name } });
  },

  getMe(token: string) {
    return apiFetch<{
      player: PlayerRecord;
      session: SessionSnapshot | null;
    }>("/api/players/me", { token });
  },

  listSessions() {
    return apiFetch<{ sessions: OpenSessionSummary[] }>("/api/sessions");
  },

  createSession(token: string) {
    return apiFetch<{ session: SessionSnapshot }>("/api/sessions", {
      method: "POST",
      token,
    });
  },

  joinSession(token: string, sessionId: string) {
    return apiFetch<{ session: SessionSnapshot }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/join`,
      { method: "POST", token },
    );
  },

  setRole(token: string, sessionId: string, role: PlayerRole) {
    return apiFetch<{ session: SessionSnapshot }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/role`,
      { method: "POST", token, body: { role } },
    );
  },

  updateConfig(token: string, sessionId: string, config: SessionConfigPatch) {
    return apiFetch<{ session: SessionSnapshot }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/config`,
      { method: "POST", token, body: config },
    );
  },

  startSession(token: string, sessionId: string) {
    return apiFetch<{ session: SessionSnapshot }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/start`,
      { method: "POST", token },
    );
  },

  catchPlayer(
    token: string,
    sessionId: string,
    targetPlayerId: string,
    pin: string,
  ) {
    return apiFetch<{ ok: boolean }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/catch`,
      {
        method: "POST",
        token,
        body: { target_player_id: targetPlayerId, pin },
      },
    );
  },

  leaveSession(token: string, sessionId: string) {
    return apiFetch<{ ok: boolean }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/leave`,
      { method: "POST", token },
    );
  },

  endSession(token: string, sessionId: string) {
    return apiFetch<{ ok: boolean }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/end`,
      { method: "POST", token },
    );
  },
};
