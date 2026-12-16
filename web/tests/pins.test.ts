import { describe, expect, it } from "vitest";
import {
  getInitials,
  selectLivePinModel,
  shouldShowPlayerPin,
} from "../src/map/pinModels";

describe("map pin initials, models, and visibility", () => {
  it("extracts up to 2 uppercase initials from callsigns", () => {
    expect(getInitials("Quiet Fox")).toBe("QF");
    expect(getInitials("Neon-Moth")).toBe("NM");
    expect(getInitials("shadow_wolf_99")).toBe("SW");
    expect(getInitials("Rex")).toBe("R");
    expect(getInitials("  mia  ")).toBe("M");
    expect(getInitials("   ")).toBe("?");
  });

  it("hides non-hot runners on the hunter screen and shows only COMPROMISED runners", () => {
    for (const vis of ["HIDDEN", "SAMPLING", "IN_CIRCLE", "COLD"] as const) {
      expect(
        shouldShowPlayerPin(
          { role: "runner", status: "active", runner_vis_state: vis },
          "hunter",
          true,
        ),
      ).toBe(false);
    }

    expect(
      shouldShowPlayerPin(
        { role: "runner", status: "active", runner_vis_state: "COMPROMISED" },
        "hunter",
        true,
      ),
    ).toBe(true);

    // Hunters always see active/disconnected allied hunters
    expect(
      shouldShowPlayerPin(
        { role: "hunter", status: "active", runner_vis_state: "HIDDEN" },
        "hunter",
        true,
      ),
    ).toBe(true);
  });

  it("shows fellow runners on runner screen and excludes live hunter pins (handled by HunterPulse)", () => {
    expect(
      shouldShowPlayerPin(
        { role: "runner", status: "active", runner_vis_state: "IN_CIRCLE" },
        "runner",
        true,
      ),
    ).toBe(true);
    expect(
      shouldShowPlayerPin(
        { role: "hunter", status: "active", runner_vis_state: "HIDDEN" },
        "runner",
        true,
      ),
    ).toBe(false);
  });

  it("excludes detained, spectator, disqualified, and coordinate-less pins", () => {
    for (const status of ["detained", "spectator", "disqualified"] as const) {
      expect(
        shouldShowPlayerPin(
          { role: "runner", status, runner_vis_state: "COMPROMISED" },
          "spectator",
          true,
        ),
      ).toBe(false);
    }
    expect(
      shouldShowPlayerPin(
        { role: "runner", status: "active", runner_vis_state: "COMPROMISED" },
        "hunter",
        false,
      ),
    ).toBe(false);
  });

  it("maps roles and viewer screens to distinct pin model variants", () => {
    expect(selectLivePinModel("hunter", "hunter", false)).toBe("hunter-on-hunter");
    expect(selectLivePinModel("runner", "hunter", true)).toBe("runner-on-hunter");
    expect(selectLivePinModel("runner", "runner", false)).toBe("runner-on-runner");
    expect(selectLivePinModel("runner", "spectator", false)).toBe("runner-on-runner");
    expect(selectLivePinModel("runner", "spectator", true)).toBe("runner-on-hunter");
  });
});
