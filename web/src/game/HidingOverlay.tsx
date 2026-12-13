import { fmtClock } from "../lib/time";

export function HidingOverlay({
  hideEndsAtMs,
  nowMs,
}: {
  hideEndsAtMs: number | null;
  nowMs: number;
}) {
  const remSec = hideEndsAtMs
    ? Math.max(0, Math.ceil((hideEndsAtMs - nowMs) / 1000))
    : 0;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-center"
    >
      <div className="px-8 py-5 rounded-[20px] bg-bg/75 backdrop-blur-md border border-line/60 flex flex-col items-center">
        <span className="font-mono-num text-[72px] sm:text-[96px] leading-none font-bold text-text-hi">
          {fmtClock(remSec)}
        </span>
        <span className="font-hud text-sm uppercase tracking-widest text-hunter mt-2">
          Runners hiding
        </span>
      </div>
    </div>
  );
}
