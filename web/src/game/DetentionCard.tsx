import { Biohazard, LockSimple } from "@phosphor-icons/react";
import type { CatchMode } from "../lib/protocol";
import { fmtClock } from "../lib/time";

export function DetentionCard({
  catchMode,
  detainedUntilMs,
  totalSec,
  caughtByName,
  nowMs,
}: {
  catchMode: CatchMode;
  detainedUntilMs: number | null;
  totalSec: number;
  caughtByName: string | null;
  nowMs: number;
}) {
  const isInfection = catchMode === "infection";
  const totalMs = Math.max(1000, totalSec * 1000);
  const remMs = detainedUntilMs ? Math.max(0, detainedUntilMs - nowMs) : 0;
  const elapsedFrac = Math.min(1, Math.max(0, 1 - remMs / totalMs));

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - remMs / totalMs);

  const ringColor = isInfection
    ? `color-mix(in srgb, var(--hunter) ${Math.round(elapsedFrac * 100)}%, var(--detained))`
    : "var(--detained)";

  return (
    <div className="w-full max-w-[320px] mx-auto p-6 rounded-[20px] glass-card flex flex-col items-center gap-4 text-center">
      <div className="relative w-36 h-36 flex items-center justify-center">
        <svg className="absolute inset-0 -rotate-90" width="144" height="144" viewBox="0 0 144 144">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke="var(--line)"
            strokeWidth="6"
          />
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke={ringColor}
            strokeWidth="6"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </svg>
        <div className="relative z-10 flex flex-col items-center">
          {isInfection ? (
            <Biohazard size={22} weight="fill" className="text-hunter mb-1" />
          ) : (
            <LockSimple size={22} weight="fill" className="text-detained mb-1" />
          )}
          <span className="font-mono-num text-[44px] leading-none font-bold text-text-hi">
            {fmtClock(remMs / 1000)}
          </span>
        </div>
      </div>

      {caughtByName && (
        <p className="text-sm font-semibold text-text-hi m-0">
          Caught by {caughtByName}
        </p>
      )}

      <p className="text-sm text-text-mid font-mono-num m-0">
        {isInfection
          ? `Joining hunters in ${fmtClock(remMs / 1000)}`
          : `Spectating in ${fmtClock(remMs / 1000)}`}
      </p>
    </div>
  );
}
