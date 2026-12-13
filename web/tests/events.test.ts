import { describe, expect, it } from "vitest";
import { sanitizeMessage } from "../src/lib/events";

const SERVER_STRINGS = [
  "📡 [HUNTER ALERT] Ghost01's cold cooldown ended — locking new search area (5s)!",
  "📡 Cold cooldown ended — locking your new 20m hiding circle (5s)…",
  "ℹ️ Update: Ghost01's cold cooldown ended — new search area locking.",
  "🎯 [HUNTER ALERT] Ghost01's 20m search area is active on the map!",
  "🟣 Your 20m hiding circle is active — stay inside to avoid being compromised!",
  "ℹ️ Update: Ghost01's 20m search area has been reinstated.",
  "❄️ [HUNTER ALERT] Ghost01's trail went cold! Last location pinned for 40s.",
  "❄️ Your trail has gone cold! New search circle locks in 40s.",
  "👁️ Detained time ended — you are now a Spectator with full live map view.",
  "🚨 [HUNTER ALERT] Ghost01 left their search circle! Live GPS feed active for 45s!",
  "⚠️ LOCATION COMPROMISED! You left your search circle — Hunters have your live feed for 45s!",
];

describe("sanitizeMessage", () => {
  it("removes emoji, prefixes, em/en dashes, exclamation marks, and ellipses", () => {
    for (const raw of SERVER_STRINGS) {
      const cleaned = sanitizeMessage(raw);
      expect(cleaned).not.toMatch(/[\u2014\u2013]/);
      expect(cleaned).not.toContain("!");
      expect(cleaned).not.toContain("…");
      expect(cleaned).not.toContain("[HUNTER ALERT]");
      expect(cleaned).not.toMatch(/^Update:/i);
      expect(cleaned).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(cleaned.length).toBeGreaterThan(5);
    }
  });
});
