export function createUi() {
  const els = {
    statusBadge: document.getElementById("status-badge"),
    tokenInput: document.getElementById("input-token"),
    labelInput: document.getElementById("input-label"),
    intervalSelect: document.getElementById("input-interval"),
    toggleBtn: document.getElementById("btn-toggle"),
    clearTokenBtn: document.getElementById("btn-clear-token"),
    errorBanner: document.getElementById("error-banner"),
    statSession: document.getElementById("stat-session"),
    statCount: document.getElementById("stat-count"),
    statLat: document.getElementById("stat-lat"),
    statLon: document.getElementById("stat-lon"),
    statAccuracy: document.getElementById("stat-accuracy"),
    statBattery: document.getElementById("stat-battery"),
    statWakeLock: document.getElementById("stat-wakelock"),
    statLastPush: document.getElementById("stat-last-push"),
  };

  return {
    els,

    setStatus(state, text) {
      els.statusBadge.className = `badge badge-${state}`;
      els.statusBadge.textContent = text;
    },

    setTrackingMode(isTracking, isBusy = false) {
      els.tokenInput.disabled = isTracking || isBusy;
      els.labelInput.disabled = isTracking || isBusy;
      els.intervalSelect.disabled = isTracking || isBusy;
      els.toggleBtn.disabled = isBusy;
      els.toggleBtn.className = isTracking ? "btn-danger" : "btn-primary";
      els.toggleBtn.textContent = isBusy
        ? isTracking
          ? "Stopping…"
          : "Connecting…"
        : isTracking
          ? "Stop Tracking"
          : "Start Tracking";
    },

    showError(message) {
      els.errorBanner.textContent = message;
      els.errorBanner.hidden = false;
    },

    clearError() {
      els.errorBanner.textContent = "";
      els.errorBanner.hidden = true;
    },

    setSession(sessionId) {
      els.statSession.textContent = sessionId || "—";
    },

    setPushCount(count) {
      els.statCount.textContent = String(count);
    },

    setFix(fix) {
      els.statLat.textContent = fix ? fix.lat.toFixed(6) : "—";
      els.statLon.textContent = fix ? fix.lon.toFixed(6) : "—";
      els.statAccuracy.textContent =
        fix && fix.accuracy_m != null ? `±${fix.accuracy_m.toFixed(1)} m` : "—";
    },

    setBattery(percent) {
      els.statBattery.textContent = percent != null ? `${percent}%` : "N/A";
    },

    setWakeLock(text) {
      els.statWakeLock.textContent = text;
    },

    setLastPush(date) {
      els.statLastPush.textContent = date ? date.toLocaleTimeString() : "—";
    },

    resetTelemetry() {
      this.setSession(null);
      this.setPushCount(0);
      this.setFix(null);
      this.setLastPush(null);
    },
  };
}
