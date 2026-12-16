import { Marker } from "react-map-gl/maplibre";
import type { HunterPulsePin } from "../../lib/protocol";
import {
  getInitials,
  InteractivePinShell,
  RadarHunterPinVisual,
} from "../pinModels";

export function HunterPulse({
  pulse,
  nowMs,
  visible,
  selectedPinId,
  onSelectPin,
}: {
  pulse: {
    pins: HunterPulsePin[];
    receivedAtMs: number;
    pulseMs: number;
  } | null;
  nowMs: number;
  visible: boolean;
  selectedPinId: string | null;
  onSelectPin: (id: string | null) => void;
}) {
  if (!visible || !pulse || pulse.pins.length === 0) return null;

  const ageMs = Math.max(0, nowMs - pulse.receivedAtMs);
  const ratio = Math.min(1, ageMs / Math.max(1000, pulse.pulseMs));
  const opacity = Math.max(0.35, 1 - ratio * 0.65);
  const ageSec = Math.floor(ageMs / 1000);

  return (
    <>
      {pulse.pins.map((h) => {
        const pinId = `pulse:${h.player_id}`;
        const selected = selectedPinId === pinId;
        return (
          <Marker
            key={`pulse-${h.player_id}`}
            longitude={h.lon}
            latitude={h.lat}
            anchor="center"
            style={{ zIndex: selected ? 35 : 14 }}
          >
            <InteractivePinShell
              ariaLabel={`${h.name} (Hunter radar ping ${ageSec}s ago)`}
              selected={selected}
              onToggle={() => onSelectPin(selected ? null : pinId)}
              name={h.name}
              subtitle={`Hunter · ${ageSec}s`}
              accent="hunter"
              style={{ opacity: selected ? 1 : opacity }}
            >
              <RadarHunterPinVisual
                initials={getInitials(h.name)}
                ageSec={ageSec}
              />
            </InteractivePinShell>
          </Marker>
        );
      })}
    </>
  );
}
