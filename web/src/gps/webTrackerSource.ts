import type { GameGpsCallbacks, GpsProgress, GpsSource } from "./GpsSource";

const SENDER_URL = "/tracker/js/gps-sender.js";

interface RawTrackerModule {
  DEFAULT_GPS_POLL_INTERVAL_MS: number;
  verifyTestGpsUntilSuccess: (opts: {
    playerToken: string;
    signal?: AbortSignal;
    onStatus?: (msg: string) => void;
    onProgress?: (p: GpsProgress) => void;
    retryDelayMs?: number;
  }) => Promise<unknown>;
  createGameGpsSender: (opts: {
    playerToken: string;
    initialIntervalMs?: number;
    onFix?: GameGpsCallbacks["onFix"];
    onSent?: GameGpsCallbacks["onSent"];
    onError?: GameGpsCallbacks["onError"];
    onDisconnected?: GameGpsCallbacks["onDisconnected"];
    onIntervalChange?: GameGpsCallbacks["onIntervalChange"];
  }) => {
    start(): void;
    stop(opts?: { notifyServer?: boolean }): void;
    getIntervalMs(): number;
    setIntervalMs(ms: number): number;
    isRunning(): boolean;
  };
}

let cachedSource: Promise<GpsSource> | null = null;

export function loadWebTracker(): Promise<GpsSource> {
  if (!cachedSource) {
    cachedSource = (
      import(/* @vite-ignore */ SENDER_URL) as Promise<RawTrackerModule>
    ).then((mod) => ({
      verifyTestFix(playerToken, signal, onProgress) {
        return mod.verifyTestGpsUntilSuccess({
          playerToken,
          signal,
          onProgress,
        });
      },
      createGameSender(playerToken, callbacks) {
        return mod.createGameGpsSender({
          playerToken,
          initialIntervalMs: mod.DEFAULT_GPS_POLL_INTERVAL_MS,
          ...callbacks,
        });
      },
    }));
  }
  return cachedSource;
}
