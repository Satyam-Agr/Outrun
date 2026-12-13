import {
  ArrowUp,
  CircleNotch,
  Warning,
  WarningOctagon,
} from "@phosphor-icons/react";
import type { HudStrip, StripTone } from "../store/derive";

const TONE_BG: Record<StripTone, string> = {
  runner: "bg-runner text-runner-ink",
  hunter: "bg-hunter text-hunter-ink",
  caution: "bg-caution text-caution-ink",
  hazard: "bg-hazard text-hazard-ink",
  cold: "bg-cold text-cold-ink",
  spectator: "bg-spectator text-spectator-ink",
  detained: "bg-detained text-detained-ink",
  neutral: "bg-surface-2 text-text-hi border-b border-line",
};

export function StateStrips({ strips }: { strips: HudStrip[] }) {
  if (strips.length === 0) return null;

  return (
    <div className="w-full flex flex-col z-20 pt-safe">
      {strips.map((strip) => {
        const isInfectedGradient = strip.infectionProgress !== undefined;
        const pct = Math.round((strip.infectionProgress ?? 0) * 100);

        const bgClass = strip.striped
          ? strip.tone === "hazard"
            ? "stripe-hazard text-white"
            : "stripe-caution text-white"
          : isInfectedGradient
            ? "text-white"
            : TONE_BG[strip.tone];

        const customBg = isInfectedGradient
          ? {
              background: `linear-gradient(90deg, var(--hunter) 0%, var(--hunter) ${pct}%, var(--detained) ${Math.min(100, pct + 18)}%, var(--detained) 100%)`,
            }
          : undefined;

        return (
          <div
            key={`${strip.kind}-${strip.label}`}
            role={strip.kind === "zone" ? "alert" : "status"}
            style={customBg}
            className={`relative w-full min-h-11 px-4 flex items-center justify-between gap-3 ${bgClass}`}
          >
            {/* Dark readability plate for striped strips */}
            <div
              className={`flex items-center gap-2 min-w-0 ${
                strip.striped ? "bg-bg/85 px-2.5 py-1 rounded-[6px]" : ""
              }`}
            >
              {strip.kind === "conn" && (
                <CircleNotch size={16} weight="bold" className="animate-spin shrink-0" />
              )}
              {strip.kind === "zone" && strip.tone === "caution" && (
                <Warning size={18} weight="fill" className="text-caution shrink-0" />
              )}
              {strip.kind === "zone" && strip.tone === "hazard" && (
                <WarningOctagon size={18} weight="fill" className="text-hazard shrink-0" />
              )}
              <span className="font-hud text-sm uppercase tracking-wide truncate">
                {strip.label}
              </span>
            </div>

            <div
              className={`flex items-center gap-2 shrink-0 ${
                strip.striped ? "bg-bg/85 px-2.5 py-1 rounded-[6px]" : ""
              }`}
            >
              {strip.arrowDeg != null && (
                <ArrowUp
                  size={strip.largeValue ? 24 : 18}
                  weight="bold"
                  className={strip.tone === "hazard" ? "text-hazard" : "text-caution"}
                  style={{ transform: `rotate(${Math.round(strip.arrowDeg)}deg)` }}
                />
              )}
              {strip.value && (
                <span
                  className={`font-mono-num font-bold leading-none ${
                    strip.largeValue ? "text-[32px] text-white" : "text-sm"
                  }`}
                >
                  {strip.value}
                </span>
              )}
            </div>

            {typeof strip.progress === "number" && (
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[3px] bg-black/25"
              >
                <div
                  className="h-full bg-white/80 transition-all duration-300"
                  style={{ width: `${Math.round(strip.progress * 100)}%` }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
