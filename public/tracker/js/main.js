import { connectSession, disconnectSession, pushLocation } from "./api.js";
import { createWakeLockController, readBatteryPercent } from "./device.js";
import { createGpsController } from "./gps.js";
import { createUi } from "./ui.js";

const STORAGE_TOKEN_KEY = "runs_tracker_api_token";
const STORAGE_LABEL_KEY = "runs_tracker_label";

const ui = createUi();
const wakeLock = createWakeLockController((state) => ui.setWakeLock(state));

let activeSession = null; // { session_id, session_token } — never persisted across reloads
let pushCount = 0;
let isPushing = false;

const gps = createGpsController({
  onFix(fix) {
    ui.setFix(fix);
  },
  async onPushDue(fix) {
    if (!activeSession || isPushing) return;
    isPushing = true;
    try {
      const battery = await readBatteryPercent();
      ui.setBattery(battery);

      await pushLocation({
        sessionToken: activeSession.session_token,
        payload: {
          lat: fix.lat,
          lon: fix.lon,
          accuracy_m: fix.accuracy_m,
          battery,
          timestamp: fix.timestamp,
        },
      });

      pushCount += 1;
      ui.setPushCount(pushCount);
      ui.setLastPush(new Date());
      ui.clearError();
      ui.setStatus("tracking", "Live");
    } catch (err) {
      if (err?.status === 401) {
        ui.showError(err.message || "Session expired. Tap Start Tracking to reconnect.");
        await stopTracking({ skipServerDisconnect: true });
      } else {
        ui.showError(err?.message || "Failed to send location update.");
        ui.setStatus("error", "Retry…");
      }
    } finally {
      isPushing = false;
    }
  },
  onError(message) {
    ui.showError(`GPS error: ${message}`);
  },
});

async function startTracking() {
  const apiToken = ui.els.tokenInput.value.trim();
  const label = ui.els.labelInput.value.trim();
  const intervalMs = Number(ui.els.intervalSelect.value) || 3000;

  if (!apiToken) {
    ui.showError("Please enter the server API_TOKEN first.");
    ui.els.tokenInput.focus();
    return;
  }

  localStorage.setItem(STORAGE_TOKEN_KEY, apiToken);
  if (label) {
    localStorage.setItem(STORAGE_LABEL_KEY, label);
  } else {
    localStorage.removeItem(STORAGE_LABEL_KEY);
  }

  ui.clearError();
  ui.setStatus("connecting", "Connecting…");
  ui.setTrackingMode(false, true);

  try {
    const conn = await connectSession({ apiToken, label });
    activeSession = {
      session_id: conn.session_id,
      session_token: conn.session_token,
    };
    pushCount = 0;

    ui.setSession(conn.session_id);
    ui.setPushCount(0);
    ui.setStatus("tracking", "Waiting GPS…");
    ui.setTrackingMode(true, false);

    await wakeLock.enable();
    const battery = await readBatteryPercent();
    ui.setBattery(battery);

    gps.start(intervalMs);
  } catch (err) {
    activeSession = null;
    ui.setStatus("error", "Failed");
    ui.setTrackingMode(false, false);
    ui.showError(err?.message || "Could not connect to server.");
  }
}

async function stopTracking({ skipServerDisconnect = false } = {}) {
  ui.setTrackingMode(true, true);
  gps.stop();
  await wakeLock.disable();

  const sessionToClose = activeSession;
  activeSession = null;

  if (sessionToClose && !skipServerDisconnect) {
    await disconnectSession({ sessionToken: sessionToClose.session_token });
  }

  ui.resetTelemetry();
  ui.setStatus("idle", "Idle");
  ui.setTrackingMode(false, false);
}

ui.els.toggleBtn.addEventListener("click", () => {
  if (activeSession) {
    stopTracking();
  } else {
    startTracking();
  }
});

ui.els.clearTokenBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_TOKEN_KEY);
  ui.els.tokenInput.value = "";
  ui.clearError();
});

// Best-effort graceful disconnect when closing the PWA tab/app
window.addEventListener("pagehide", () => {
  if (activeSession) {
    disconnectSession({
      sessionToken: activeSession.session_token,
      keepalive: true,
    });
  }
});

// Restore saved token & label (never restores ephemeral session_id)
ui.els.tokenInput.value = localStorage.getItem(STORAGE_TOKEN_KEY) || "";
ui.els.labelInput.value = localStorage.getItem(STORAGE_LABEL_KEY) || "";

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/tracker/sw.js", { scope: "/tracker/" }).catch(() => {});
}
