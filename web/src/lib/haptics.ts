export type HapticPattern =
  | "seeking"
  | "samplingTick"
  | "circleLocked"
  | "exposed"
  | "yellowZone"
  | "redZone"
  | "caughtSelf"
  | "catchSuccess"
  | "promoted";

const PATTERNS: Record<HapticPattern, number[]> = {
  seeking: [300],
  samplingTick: [20],
  circleLocked: [40, 60, 40],
  exposed: [100, 60, 100, 60, 300],
  yellowZone: [80],
  redZone: [200, 100, 200],
  caughtSelf: [400, 100, 400],
  catchSuccess: [60, 40, 60],
  promoted: [150, 80, 300],
};

export function triggerHaptic(pattern: HapticPattern, enabled: boolean): void {
  if (!enabled) return;
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    navigator.vibrate(PATTERNS[pattern]);
  } catch {
    // Ignore unsupported platforms
  }
}
