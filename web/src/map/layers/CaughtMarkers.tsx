import { X } from "@phosphor-icons/react";
import { Marker } from "react-map-gl/maplibre";

export function CaughtMarkers({
  markers,
  visible,
}: {
  markers: Record<string, { name: string; lat: number; lon: number }>;
  visible: boolean;
}) {
  if (!visible) return null;
  const entries = Object.entries(markers);
  if (entries.length === 0) return null;

  return (
    <>
      {entries.map(([id, m]) => (
        <Marker key={`caught-${id}`} longitude={m.lon} latitude={m.lat} anchor="center">
          <div className="flex flex-col items-center opacity-70 pointer-events-none select-none">
            <X size={20} weight="bold" className="text-detained" />
            <span
              className="text-[11px] font-medium text-detained whitespace-nowrap"
              style={{ textShadow: "0 0 4px #161A22, 0 0 8px #161A22" }}
            >
              {m.name}
            </span>
          </div>
        </Marker>
      ))}
    </>
  );
}
