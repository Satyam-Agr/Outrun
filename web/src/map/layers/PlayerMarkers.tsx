import { WifiSlash } from "@phosphor-icons/react";
import { Marker } from "react-map-gl/maplibre";
import type { SessionPlayerView } from "../../lib/protocol";

export function PlayerMarkers({
  players,
  myId,
  myFix,
  gpsRetrying,
  detained,
}: {
  players: SessionPlayerView[];
  myId: string | null;
  myFix: { lat: number; lon: number; accuracy_m: number | null } | null;
  gpsRetrying: boolean;
  detained: boolean;
}) {
  if (detained) return null;

  const visible = players.filter((p) => {
    if (p.status === "detained" || p.status === "spectator") return false;
    const isSelf = p.player_id === myId;
    const lat = isSelf ? (myFix?.lat ?? p.lat) : p.lat;
    const lon = isSelf ? (myFix?.lon ?? p.lon) : p.lon;
    return lat != null && lon != null;
  });

  return (
    <>
      {visible.map((p) => {
        const isSelf = p.player_id === myId;
        const lat = (isSelf ? (myFix?.lat ?? p.lat) : p.lat)!;
        const lon = (isSelf ? (myFix?.lon ?? p.lon) : p.lon)!;
        const isHunter = p.role === "hunter";
        const isDc = p.status === "disconnected";
        const isExposed =
          !isHunter && p.runner_vis_state === "COMPROMISED" && !isSelf;

        const teamColor = isHunter ? "var(--hunter)" : "var(--runner)";

        if (isSelf) {
          return (
            <Marker key={p.player_id} longitude={lon} latitude={lat} anchor="center">
              <div className="relative flex items-center justify-center pointer-events-none">
                <span
                  className="absolute w-10 h-10 rounded-full animate-breathe"
                  style={{ backgroundColor: teamColor }}
                />
                <span
                  className="relative w-4 h-4 rounded-full border-2 border-text-hi"
                  style={{
                    backgroundColor: gpsRetrying ? "transparent" : teamColor,
                  }}
                />
              </div>
            </Marker>
          );
        }

        return (
          <Marker key={p.player_id} longitude={lon} latitude={lat} anchor="center">
            <div className="relative flex flex-col items-center pointer-events-none select-none">
              <div className="relative flex items-center justify-center">
                {isExposed && (
                  <span
                    className="absolute w-9 h-9 rounded-full border-2 border-hunter animate-pulse-halo"
                    style={{ backgroundColor: "rgb(255 95 69 / 0.2)" }}
                  />
                )}
                <span
                  className={`relative w-3 h-3 rounded-full ${
                    isDc ? "opacity-40 border border-dashed border-text-hi" : ""
                  }`}
                  style={{
                    backgroundColor: isDc ? "var(--detained)" : teamColor,
                    boxShadow: isDc ? "none" : "0 0 0 1.5px var(--bg)",
                  }}
                />
                {isDc && (
                  <WifiSlash
                    size={11}
                    weight="bold"
                    className="absolute -top-2.5 -right-2.5 text-detained"
                  />
                )}
              </div>
              <span
                className={`mt-1 text-[12px] font-medium whitespace-nowrap ${
                  isDc
                    ? "text-detained opacity-60"
                    : isExposed
                      ? "text-hunter font-bold"
                      : "text-text-mid"
                }`}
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
