import { Marker } from "react-map-gl/maplibre";
import type { SessionPlayerView } from "../../lib/protocol";
import {
  AlliedHunterPinVisual,
  FriendlyRunnerPinVisual,
  getInitials,
  HotTargetRunnerPinVisual,
  InteractivePinShell,
  selectLivePinModel,
  shouldShowPlayerPin,
  type ViewerMapRole,
} from "../pinModels";

export function PlayerMarkers({
  players,
  myId,
  myFix,
  gpsRetrying,
  detained,
  viewerRole,
  selectedPinId,
  onSelectPin,
}: {
  players: SessionPlayerView[];
  myId: string | null;
  myFix: { lat: number; lon: number; accuracy_m: number | null } | null;
  gpsRetrying: boolean;
  detained: boolean;
  viewerRole: ViewerMapRole;
  selectedPinId: string | null;
  onSelectPin: (id: string | null) => void;
}) {
  if (detained || viewerRole === "detained") return null;

  const visible = players.filter((p) => {
    const isSelf = p.player_id === myId;
    const lat = isSelf ? (myFix?.lat ?? p.lat) : p.lat;
    const lon = isSelf ? (myFix?.lon ?? p.lon) : p.lon;
    return shouldShowPlayerPin(p, viewerRole, lat != null && lon != null);
  });

  return (
    <>
      {visible.map((p) => {
        const isSelf = p.player_id === myId;
        const lat = (isSelf ? (myFix?.lat ?? p.lat) : p.lat)!;
        const lon = (isSelf ? (myFix?.lon ?? p.lon) : p.lon)!;
        const isDc = p.status === "disconnected";
        const isCompromised =
          p.role === "runner" && p.runner_vis_state === "COMPROMISED";
        const model = selectLivePinModel(p.role, viewerRole, isCompromised);
        const initials = getInitials(p.name);
        const pinId = `player:${p.player_id}`;
        const selected = selectedPinId === pinId;

        const subtitle = isSelf
          ? "You"
          : isDc
            ? "Offline"
            : model === "runner-on-hunter"
              ? "Hot trail"
              : p.role === "hunter"
                ? "Hunter"
                : "Runner";

        const accent =
          model === "hunter-on-hunter" || model === "runner-on-hunter"
            ? "hunter"
            : "runner";

        return (
          <Marker
            key={p.player_id}
            longitude={lon}
            latitude={lat}
            anchor="center"
            style={{ zIndex: selected ? 35 : isSelf ? 25 : 15 }}
          >
            <InteractivePinShell
              ariaLabel={`${p.name}${isSelf ? " (You)" : ""} (${p.role})`}
              selected={selected}
              onToggle={() => onSelectPin(selected ? null : pinId)}
              name={p.name}
              subtitle={subtitle}
              accent={accent}
            >
              {model === "hunter-on-hunter" ? (
                <AlliedHunterPinVisual
                  initials={initials}
                  isSelf={isSelf}
                  isDisconnected={isDc}
                  gpsRetrying={isSelf && gpsRetrying}
                />
              ) : model === "runner-on-hunter" ? (
                <HotTargetRunnerPinVisual
                  initials={initials}
                  isDisconnected={isDc}
                />
              ) : (
                <FriendlyRunnerPinVisual
                  initials={initials}
                  isSelf={isSelf}
                  isDisconnected={isDc}
                  gpsRetrying={isSelf && gpsRetrying}
                />
              )}
            </InteractivePinShell>
          </Marker>
        );
      })}
    </>
  );
}
