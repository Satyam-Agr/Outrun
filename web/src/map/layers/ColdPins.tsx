import { Snowflake } from "@phosphor-icons/react";
import { Marker } from "react-map-gl/maplibre";
import type { SessionPlayerView } from "../../lib/protocol";

export function ColdPins({
  players,
  nowMs,
  visible,
}: {
  players: SessionPlayerView[];
  nowMs: number;
  visible: boolean;
}) {
  if (!visible) return null;

  const coldPlayers = players.filter(
    (p) =>
      p.role === "runner" &&
      p.status !== "detained" &&
      p.status !== "spectator" &&
      p.runner_vis_state === "COLD" &&
      p.last_known_lat != null &&
      p.last_known_lon != null,
  );

  if (coldPlayers.length === 0) return null;

  const radius = 14;
  const circumference = 2 * Math.PI * radius;

  return (
    <>
      {coldPlayers.map((p) => {
        const remMs = p.cold_until_ms
          ? Math.max(0, p.cold_until_ms - nowMs)
          : 0;
        const frac = Math.min(1, Math.max(0, remMs / 40_000));
        const dashOffset = circumference * (1 - frac);

        return (
          <Marker
            key={`cold-${p.player_id}`}
            longitude={p.last_known_lon!}
            latitude={p.last_known_lat!}
            anchor="center"
          >
            <div className="flex flex-col items-center pointer-events-none select-none">
              <div className="relative w-9 h-9 flex items-center justify-center">
                <svg
                  className="absolute inset-0 -rotate-90"
                  width="36"
                  height="36"
                  viewBox="0 0 36 36"
                >
                  <circle
                    cx="18"
                    cy="18"
                    r={radius}
                    fill="rgb(22 26 34 / 0.8)"
                    stroke="rgb(140 203 255 / 0.25)"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r={radius}
                    fill="none"
                    stroke="#8CCBFF"
                    strokeWidth="2.5"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="round"
                  />
                </svg>
                <Snowflake size={15} weight="fill" className="text-cold relative z-10" />
              </div>
              <span
                className="mt-0.5 text-[11px] font-semibold text-cold whitespace-nowrap"
                style={{ textShadow: "0 0 4px #161A22, 0 0 8px #161A22" }}
              >
                {p.name}
              </span>
            </div>
          </Marker>
        );
      })}
    </>
  );
}
