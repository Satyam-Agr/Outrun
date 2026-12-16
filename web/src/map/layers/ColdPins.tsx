import { Marker } from "react-map-gl/maplibre";
import type { SessionPlayerView } from "../../lib/protocol";
import {
  ColdRunnerPinVisual,
  getInitials,
  InteractivePinShell,
} from "../pinModels";

export function ColdPins({
  players,
  nowMs,
  visible,
  selectedPinId,
  onSelectPin,
}: {
  players: SessionPlayerView[];
  nowMs: number;
  visible: boolean;
  selectedPinId: string | null;
  onSelectPin: (id: string | null) => void;
}) {
  if (!visible) return null;

  const coldPlayers = players.filter(
    (p) =>
      p.role === "runner" &&
      p.status !== "detained" &&
      p.status !== "spectator" &&
      p.status !== "disqualified" &&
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
        const pinId = `cold:${p.player_id}`;
        const selected = selectedPinId === pinId;

        return (
          <Marker
            key={`cold-${p.player_id}`}
            longitude={p.last_known_lon!}
            latitude={p.last_known_lat!}
            anchor="center"
            style={{ zIndex: selected ? 35 : 12 }}
          >
            <InteractivePinShell
              ariaLabel={`${p.name} (Cold trail last seen)`}
              selected={selected}
              onToggle={() => onSelectPin(selected ? null : pinId)}
              name={p.name}
              subtitle="Cold trail"
              accent="cold"
            >
              <ColdRunnerPinVisual
                initials={getInitials(p.name)}
                circumference={circumference}
                dashOffset={dashOffset}
                radius={radius}
              />
            </InteractivePinShell>
          </Marker>
        );
      })}
    </>
  );
}
