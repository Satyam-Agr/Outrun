export type EventAccent =
  | "runner"
  | "hunter"
  | "caution"
  | "hazard"
  | "cold"
  | "spectator"
  | "detained";

export interface EventMeta {
  title: string;
  accent: EventAccent;
  icon:
    | "runner"
    | "hunter"
    | "circle"
    | "exposed"
    | "cold"
    | "sampling"
    | "caught"
    | "spectator"
    | "infected"
    | "hazard"
    | "dc"
    | "back";
}

export const EVENT_CATALOG: Record<string, EventMeta> = {
  hiding_started: { title: "Match on", accent: "runner", icon: "runner" },
  seeking_started: { title: "Hunters out", accent: "hunter", icon: "hunter" },
  search_circle_ready: { title: "Circle set", accent: "runner", icon: "circle" },
  location_compromised: { title: "Exposed", accent: "hunter", icon: "exposed" },
  runner_compromised: { title: "Exposed", accent: "hunter", icon: "exposed" },
  trail_cold: { title: "Trail cold", accent: "cold", icon: "cold" },
  circle_resampling: { title: "Relocking", accent: "caution", icon: "sampling" },
  player_caught: { title: "Caught", accent: "hunter", icon: "caught" },
  spectator_unlocked: { title: "Spectating", accent: "spectator", icon: "spectator" },
  hunter_unlocked: { title: "New hunter", accent: "hunter", icon: "infected" },
  player_disqualified: { title: "Disqualified", accent: "hazard", icon: "hazard" },
  dc_headcount_expired: { title: "Dropped", accent: "detained", icon: "dc" },
  player_reinstated: { title: "Back", accent: "runner", icon: "back" },
};

export function getEventMeta(eventType: string): EventMeta {
  return (
    EVENT_CATALOG[eventType] ?? {
      title: "Update",
      accent: "detained",
      icon: "circle",
    }
  );
}

/**
 * Strips emoji, server alert prefixes, em/en dashes, exclamation marks,
 * and ellipses from backend event strings so UI copy stays clean.
 */
export function sanitizeMessage(raw: string): string {
  let out = raw.trim();
  // Strip leading emoji/pictographs (loop twice in case of compound prefix like "ℹ️ Update:")
  for (let i = 0; i < 2; i++) {
    out = out
      .replace(/^[\p{Extended_Pictographic}\u2139\u26A0\u2744\uFE0F\u200D]+\s*/gu, "")
      .replace(/^\[HUNTER ALERT\]\s*/i, "")
      .replace(/^Update:\s*/i, "");
  }
  out = out
    // Remove any remaining inline emoji
    .replace(/[\p{Extended_Pictographic}\u2139\u26A0\u2744\uFE0F\u200D]+/gu, "")
    // Replace em/en dashes with sentence break
    .replace(/\s*[\u2014\u2013]\s*/g, ". ")
    // Replace exclamation marks with periods
    .replace(/!+/g, ".")
    // Strip ellipsis
    .replace(/…/g, "")
    // Collapse repeated periods/spaces
    .replace(/\s{2,}/g, " ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s+\./g, ".")
    .trim();
  return out;
}
