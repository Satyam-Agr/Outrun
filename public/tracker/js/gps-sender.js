/**
 * Temporary browser-side GPS sender module (`/tracker/*` boundary).
 *
 * All browser-originated GPS HTTP pushes go strictly to `/tracker/api/*`
 * so this entire folder can be deleted when the native APK replaces it.
 */

const TRACKER_API = "/tracker/api";
export const DEFAULT_GPS_POLL_INTERVAL_MS = 2000;
const MIN_POLL_INTERVAL_MS = 500;

async function parseError(res) {
  try {
    const body = await res.json();
    if (body && typeof body.error === "string") return body.error;
  } catch {
    // ignore non-JSON
  }
  return `Request failed (${res.status})`;
}

async function readBatteryPercent() {
  if (typeof navigator.getBattery !== "function") return null;
  try {
    const battery = await navigator.getBattery();
    if (typeof battery?.level === "number" && Number.isFinite(battery.level)) {
      return Math.round(battery.level * 100);
    }
  } catch {
    // ignore
  }
  return null;
}

function getSingleGpsFix(timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("Geolocation is not supported by this browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy_m:
            typeof pos.coords.accuracy === "number" &&
            Number.isFinite(pos.coords.accuracy)
              ? Number(pos.coords.accuracy.toFixed(1))
              : null,
          timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
        });
      },
      (err) => {
        const error = new Error(err.message || "Failed to acquire GPS fix.");
        error.code = typeof err.code === "number" ? err.code : null;
        reject(error);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: timeoutMs,
      },
    );
  });
}

/**
 * Acquires one live GPS fix and verifies it against `POST /tracker/api/gps/test`.
 * Keeps retrying until at least one fix succeeds or the caller cancels via AbortSignal.
 */
export async function verifyTestGpsUntilSuccess({
  playerToken,
  signal,
  onStatus,
  onProgress,
  retryDelayMs = 2000,
}) {
  let attempt = 0;

  while (!signal?.aborted) {
    attempt += 1;
    onStatus?.(`Attempt #${attempt}: Requesting GPS fix from device…`);
    onProgress?.({ phase: attempt === 1 ? "prompting" : "acquiring", attempt });

    try {
      const fix = await getSingleGpsFix();
      if (signal?.aborted) throw new Error("GPS verification cancelled.");

      onStatus?.(
        `Attempt #${attempt}: Fix acquired (±${fix.accuracy_m ?? "?"}m). Verifying with server…`,
      );
      onProgress?.({
        phase: "verifying",
        attempt,
        accuracy_m: fix.accuracy_m,
      });

      const battery = await readBatteryPercent();
      const res = await fetch(`${TRACKER_API}/gps/test`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${playerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...fix, battery }),
        signal,
      });

      if (!res.ok) {
        throw new Error(await parseError(res));
      }

      const data = await res.json();
      onStatus?.("GPS verified successfully.");
      onProgress?.({
        phase: "verified",
        attempt,
        accuracy_m: fix.accuracy_m,
      });
      return data;
    } catch (err) {
      if (signal?.aborted) {
        throw new Error("GPS verification cancelled.");
      }
      const msg = err instanceof Error ? err.message : "GPS check failed";
      const code = err && typeof err.code === "number" ? err.code : null;
      if (code === 1) {
        onProgress?.({
          phase: "denied",
          attempt,
          error_code: code,
          message: msg,
        });
      } else {
        onProgress?.({
          phase: "retry",
          attempt,
          error_code: code,
          message: msg,
        });
      }
      onStatus?.(`Attempt #${attempt} failed (${msg}). Retrying in ${retryDelayMs / 1000}s…`);
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, retryDelayMs);
        signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
    }
  }

  throw new Error("GPS verification cancelled.");
}

/**
 * Continuous in-game GPS sender with a dynamically adjustable polling interval.
 * Default interval is locked to 2000ms, stored in a mutable variable so other
 * game functions can vary it safely via `setIntervalMs(ms)` without breaking.
 */
export function createGameGpsSender({
  playerToken,
  initialIntervalMs = DEFAULT_GPS_POLL_INTERVAL_MS,
  onFix,
  onSent,
  onError,
  onDisconnected,
  onIntervalChange,
}) {
  let pollIntervalMs = Math.max(MIN_POLL_INTERVAL_MS, Number(initialIntervalMs) || DEFAULT_GPS_POLL_INTERVAL_MS);
  let running = false;
  let watchId = null;
  let pushTimer = null;
  let latestFix = null;
  let hasPushedFirst = false;
  let inFlight = false;
  let wakeLockSentinel = null;

  async function enableWakeLock() {
    if (!("wakeLock" in navigator) || typeof navigator.wakeLock?.request !== "function") {
      return;
    }
    try {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
    } catch {
      // Ignore if unsupported or denied
    }
  }

  async function releaseWakeLock() {
    if (!wakeLockSentinel) return;
    try {
      await wakeLockSentinel.release();
    } catch {
      // Ignore
    }
    wakeLockSentinel = null;
  }

  async function handleVisibilityChange() {
    if (running && document.visibilityState === "visible" && !wakeLockSentinel) {
      await enableWakeLock();
    }
  }

  async function pushFix(fix) {
    if (!running || inFlight || !fix) return;
    inFlight = true;
    try {
      const battery = await readBatteryPercent();
      const res = await fetch(`${TRACKER_API}/location`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${playerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          lat: fix.lat,
          lon: fix.lon,
          accuracy_m: fix.accuracy_m,
          battery,
          timestamp: new Date().toISOString(),
        }),
      });

      if (!res.ok) {
        const message = await parseError(res);
        // Stop only if player explicitly left / session ended (403/409); keep retrying otherwise so DC auto-reinstates
        if (res.status === 403 || res.status === 409) {
          stop({ notifyServer: false });
          onDisconnected?.(message);
          return;
        }
        onError?.(message);
        return;
      }

      const data = await res.json().catch(() => ({}));
      onSent?.({
        ...fix,
        battery,
        intervalMs: pollIntervalMs,
        zone_status: data.zone_status ?? "PLAY_ZONE",
        distance_m: data.distance_m ?? null,
        red_zone_entered_at_ms: data.red_zone_entered_at_ms ?? null,
        red_zone_timeout_ms: data.red_zone_timeout_ms ?? 30_000,
      });
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Network error sending GPS");
    } finally {
      inFlight = false;
    }
  }

  function armTimer() {
    if (pushTimer !== null) {
      clearInterval(pushTimer);
      pushTimer = null;
    }
    if (!running) return;
    pushTimer = setInterval(() => {
      if (latestFix) {
        pushFix(latestFix);
      }
    }, pollIntervalMs);
  }

  function handlePageHide() {
    if (!running) return;
    fetch(`${TRACKER_API}/disconnect`, {
      method: "POST",
      headers: { Authorization: `Bearer ${playerToken}` },
      keepalive: true,
    }).catch(() => {});
  }

  function start() {
    if (running) return;
    if (!("geolocation" in navigator)) {
      onError?.("Geolocation is not supported by this browser.");
      return;
    }

    running = true;
    hasPushedFirst = false;
    latestFix = null;

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    enableWakeLock();

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        latestFix = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy_m:
            typeof pos.coords.accuracy === "number" &&
            Number.isFinite(pos.coords.accuracy)
              ? Number(pos.coords.accuracy.toFixed(1))
              : null,
          timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
        };
        onFix?.(latestFix);

        if (!hasPushedFirst) {
          hasPushedFirst = true;
          pushFix(latestFix);
        }
      },
      (geoErr) => {
        onError?.(
          geoErr.message || "GPS read failed",
          typeof geoErr.code === "number" ? geoErr.code : null,
        );
      },
      {
        enableHighAccuracy: true,
        maximumAge: Math.min(pollIntervalMs, 2000),
        timeout: 15000,
      },
    );

    armTimer();
    onIntervalChange?.(pollIntervalMs);
  }

  function stop({ notifyServer = false } = {}) {
    if (!running) return;
    running = false;

    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    if (pushTimer !== null) {
      clearInterval(pushTimer);
      pushTimer = null;
    }

    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("pagehide", handlePageHide);
    releaseWakeLock();

    if (notifyServer) {
      fetch(`${TRACKER_API}/disconnect`, {
        method: "POST",
        headers: { Authorization: `Bearer ${playerToken}` },
      }).catch(() => {});
    }
  }

  function getIntervalMs() {
    return pollIntervalMs;
  }

  function setIntervalMs(nextMs) {
    const parsed = Number(nextMs);
    if (!Number.isFinite(parsed)) return pollIntervalMs;
    const clamped = Math.max(MIN_POLL_INTERVAL_MS, Math.round(parsed));
    if (clamped === pollIntervalMs) return pollIntervalMs;
    pollIntervalMs = clamped;
    if (running) {
      armTimer();
    }
    onIntervalChange?.(pollIntervalMs);
    return pollIntervalMs;
  }

  return {
    start,
    stop,
    getIntervalMs,
    setIntervalMs,
    isRunning: () => running,
  };
}
