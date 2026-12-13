export async function readBatteryPercent() {
  if (typeof navigator.getBattery !== "function") {
    return null;
  }
  try {
    const battery = await navigator.getBattery();
    if (typeof battery?.level === "number" && Number.isFinite(battery.level)) {
      return Math.round(battery.level * 100);
    }
  } catch {
    // Battery API unavailable or blocked
  }
  return null;
}

export function createWakeLockController(onStateChange) {
  let sentinel = null;
  let desired = false;

  async function acquire() {
    if (!("wakeLock" in navigator) || typeof navigator.wakeLock?.request !== "function") {
      onStateChange("Unsupported");
      return;
    }

    try {
      sentinel = await navigator.wakeLock.request("screen");
      onStateChange("Active");
      sentinel.addEventListener("release", () => {
        sentinel = null;
        if (!desired) {
          onStateChange("Off");
        } else {
          onStateChange("Released");
        }
      });
    } catch {
      onStateChange("Unavailable");
    }
  }

  async function handleVisibilityChange() {
    if (desired && document.visibilityState === "visible" && !sentinel) {
      await acquire();
    }
  }

  document.addEventListener("visibilitychange", handleVisibilityChange);

  return {
    async enable() {
      desired = true;
      await acquire();
    },
    async disable() {
      desired = false;
      if (sentinel) {
        try {
          await sentinel.release();
        } catch {
          // Ignore release errors
        }
        sentinel = null;
      }
      onStateChange("Off");
    },
  };
}
