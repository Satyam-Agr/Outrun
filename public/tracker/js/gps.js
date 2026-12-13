export function createGpsController({ onFix, onPushDue, onError }) {
  let watchId = null;
  let pushTimer = null;
  let latestFix = null;
  let hasPushedFirstFix = false;

  function toFix(position) {
    return {
      lat: position.coords.latitude,
      lon: position.coords.longitude,
      accuracy_m:
        typeof position.coords.accuracy === "number" &&
        Number.isFinite(position.coords.accuracy)
          ? Number(position.coords.accuracy.toFixed(1))
          : null,
      timestamp: new Date(position.timestamp || Date.now()).toISOString(),
    };
  }

  return {
    start(intervalMs) {
      if (!("geolocation" in navigator)) {
        throw new Error("Geolocation is not supported by this browser.");
      }

      latestFix = null;
      hasPushedFirstFix = false;

      watchId = navigator.geolocation.watchPosition(
        (position) => {
          latestFix = toFix(position);
          onFix(latestFix);

          if (!hasPushedFirstFix) {
            hasPushedFirstFix = true;
            onPushDue(latestFix);
          }
        },
        (geoError) => {
          onError(geoError.message || "Unable to read GPS location.");
        },
        {
          enableHighAccuracy: true,
          maximumAge: Math.min(intervalMs, 5000),
          timeout: 15000,
        },
      );

      // Periodic heartbeat ensures stationary devices stay connected and don't DC
      pushTimer = setInterval(() => {
        if (latestFix) {
          onPushDue({
            ...latestFix,
            timestamp: new Date().toISOString(),
          });
        }
      }, intervalMs);
    },

    stop() {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (pushTimer !== null) {
        clearInterval(pushTimer);
        pushTimer = null;
      }
      latestFix = null;
      hasPushedFirstFix = false;
    },
  };
}
