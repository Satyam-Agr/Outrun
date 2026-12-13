import { Marker } from "react-map-gl/maplibre";
import type { HunterPulsePin } from "../../lib/protocol";

export function HunterPulse({
  pulse,
  nowMs,
  visible,
}: {
  pulse: {
    pins: HunterPulsePin[];
    receivedAtMs: number;
    pulseMs: number;
  } | null;
  nowMs: number;
  visible: boolean;
}) {
  if (!visible || !pulse || pulse.pins.length === 0) return null;

  const ageMs = Math.max(0, nowMs - pulse.receivedAtMs);
  const ratio = Math.min(1, ageMs / Math.max(1000, pulse.pulseMs));
  const opacity = Math.max(0.25, 1 - ratio * 0.75);
  const ageSec = Math.floor(ageMs / 1000);

  return (
    <>
      {pulse.pins.map((h) => (
        <Marker
          key={`pulse-${h.player_id}`}
          longitude={h.lon}
          latitude={h.lat}
          anchor="center"
        >
          <div
            className="flex flex-col items-center pointer-events-none select-none transition-opacity duration-300"
            style={{ opacity }}
          >
            <div className="relative flex items-center justify-center">
              <span className="absolute w-10 h-10 rounded-full border-2 border-hunter animate-pulse-halo" />
              <span className="w-3 h-3 rounded-full bg-hunter border border-bg" />
            </div>
            <span
              className="mt-1 font-mono-num text-[11px] font-semibold text-hunter whitespace-nowrap"
              style={{ textShadow: "0 0 4px #161A22, 0 0 8px #161A22" }}
            >
              {ageSec}s
            </span>
          </div>
        </Marker>
      ))}
    </>
  );
}
