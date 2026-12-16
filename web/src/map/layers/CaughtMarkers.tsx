import { Marker } from "react-map-gl/maplibre";
import type { DownedMarker } from "../../store/types";
import {
  DownedPinVisual,
  getInitials,
  InteractivePinShell,
} from "../pinModels";

export function CaughtMarkers({
  markers,
  visible,
  selectedPinId,
  onSelectPin,
}: {
  markers: Record<string, DownedMarker>;
  visible: boolean;
  selectedPinId: string | null;
  onSelectPin: (id: string | null) => void;
}) {
  if (!visible) return null;
  const entries = Object.entries(markers);
  if (entries.length === 0) return null;

  return (
    <>
      {entries.map(([id, m]) => {
        const kind = m.kind ?? "caught";
        const isDq = kind === "disqualified";
        const pinId = `downed:${id}`;
        const selected = selectedPinId === pinId;

        return (
          <Marker
            key={`caught-${id}`}
            longitude={m.lon}
            latitude={m.lat}
            anchor="center"
            style={{ zIndex: selected ? 35 : 8 }}
          >
            <InteractivePinShell
              ariaLabel={`${m.name} (${isDq ? "Disqualified" : "Caught"})`}
              selected={selected}
              onToggle={() => onSelectPin(selected ? null : pinId)}
              name={m.name}
              subtitle={isDq ? "Disqualified" : "Caught"}
              accent={isDq ? "hazard" : "detained"}
            >
              <DownedPinVisual initials={getInitials(m.name)} kind={kind} />
            </InteractivePinShell>
          </Marker>
        );
      })}
    </>
  );
}
