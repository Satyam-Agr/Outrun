import { Broadcast } from "@phosphor-icons/react";
import { fmtClock } from "../lib/time";

export function ClockCard({
  startedAt,
  durationSec,
  nowMs,
  wsState,
  gpsState,
}: {
  startedAt: string | null;
  durationSec: number;
  nowMs: number;
  wsState: "idle" | "connecting" | "live" | "reconnecting";
  gpsState: "off" | "ok" | "retry";
}) {
  const startMs = startedAt ? Date.parse(startedAt) : nowMs;
  const endMs = startMs + (durationSec || 900) * 1000;
  const remSec = Math.max(0, Math.ceil((endMs - nowMs) / 1000));

  const wsDotClass =
    wsState === "live"
      ? "bg-runner"
      : wsState === "connecting"
        ? "bg-caution"
        : "bg-hazard";

  return (
    <div className="glass-card h-11 px-3 rounded-[12px] flex items-center gap-2.5 select-none">
      <span className="font-mono-num text-base font-bold text-text-hi">
        {fmtClock(remSec)}
      </span>
      <span
        aria-label={wsState === "live" ? "Connected" : "Reconnecting"}
        className={`w-2 h-2 rounded-full ${wsDotClass}`}
      />
      {gpsState !== "off" && (
        <Broadcast
          size={16}
          weight="bold"
          aria-label={gpsState === "retry" ? "GPS retrying" : "GPS active"}
          className={gpsState === "retry" ? "text-caution" : "text-text-mid"}
        />
      )}
    </div>
  );
}
