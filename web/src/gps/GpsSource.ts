import type { ZoneStatus } from "../lib/protocol";

export interface GpsFix {
  lat: number;
  lon: number;
  accuracy_m: number | null;
  timestamp: string;
}

export interface GpsProgress {
  phase: "prompting" | "acquiring" | "verifying" | "verified" | "retry" | "denied";
  attempt: number;
  accuracy_m?: number | null;
  error_code?: number | null;
  message?: string;
}

export interface GameGpsSent {
  lat: number;
  lon: number;
  accuracy_m: number | null;
  battery: number | null;
  intervalMs: number;
  zone_status: ZoneStatus;
  distance_m: number | null;
  red_zone_entered_at_ms: number | null;
  red_zone_timeout_ms: number;
}

export interface GameGpsCallbacks {
  onFix?(fix: GpsFix): void;
  onSent?(res: GameGpsSent): void;
  onError?(msg: string, code?: number | null): void;
  onDisconnected?(reason: string): void;
  onIntervalChange?(ms: number): void;
}

export interface GameGpsController {
  start(): void;
  stop(opts?: { notifyServer?: boolean }): void;
  getIntervalMs(): number;
  setIntervalMs(ms: number): number;
  isRunning(): boolean;
}

export interface GpsSource {
  verifyTestFix(
    playerToken: string,
    signal: AbortSignal,
    onProgress: (p: GpsProgress) => void,
  ): Promise<unknown>;
  createGameSender(
    playerToken: string,
    callbacks: GameGpsCallbacks,
  ): GameGpsController;
}
