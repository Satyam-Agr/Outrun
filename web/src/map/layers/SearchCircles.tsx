import { useMemo } from "react";
import { Layer, Marker, Source } from "react-map-gl/maplibre";
import { circlePolygon } from "../../lib/geo";
import type { SessionPlayerView } from "../../lib/protocol";
import {
  getInitials,
  InteractivePinShell,
  type ViewerMapRole,
} from "../pinModels";

export function SearchCircles({
  players,
  myId,
  viewerRole,
  selectedPinId,
  onSelectPin,
}: {
  players: SessionPlayerView[];
  myId: string | null;
  viewerRole: ViewerMapRole;
  selectedPinId: string | null;
  onSelectPin: (id: string | null) => void;
}) {
  const circles = useMemo(() => {
    if (viewerRole === "detained") return [];
    return players.filter((p) => {
      if (p.role !== "runner") return false;
      if (
        p.status === "detained" ||
        p.status === "spectator" ||
        p.status === "disqualified"
      ) {
        return false;
      }
      if (p.runner_vis_state !== "IN_CIRCLE") return false;
      if (p.circle_lat == null || p.circle_lon == null) return false;
      // Runners only ever see their own circle
      if (viewerRole === "runner" && p.player_id !== myId) return false;
      return true;
    });
  }, [players, myId, viewerRole]);

  const ownFeature = useMemo(() => {
    const own = circles.filter((c) => c.player_id === myId);
    return {
      type: "FeatureCollection" as const,
      features: own.map((c) =>
        circlePolygon(c.circle_lat!, c.circle_lon!, c.circle_radius_m || 20, 48),
      ),
    };
  }, [circles, myId]);

  const otherFeatures = useMemo(() => {
    const others = circles.filter((c) => c.player_id !== myId);
    return {
      type: "FeatureCollection" as const,
      features: others.map((c) =>
        circlePolygon(c.circle_lat!, c.circle_lon!, c.circle_radius_m || 20, 48),
      ),
    };
  }, [circles, myId]);

  if (circles.length === 0) return null;

  return (
    <>
      <Source id="own-circle-src" type="geojson" data={ownFeature}>
        <Layer
          id="own-circle-fill"
          type="fill"
          paint={{ "fill-color": "#34E0A1", "fill-opacity": 0.14 }}
        />
        <Layer
          id="own-circle-line"
          type="line"
          paint={{ "line-color": "#34E0A1", "line-width": 2 }}
        />
      </Source>

      <Source id="other-circles-src" type="geojson" data={otherFeatures}>
        <Layer
          id="other-circles-fill"
          type="fill"
          paint={{ "fill-color": "#34E0A1", "fill-opacity": 0.1 }}
        />
        <Layer
          id="other-circles-line"
          type="line"
          paint={{
            "line-color": "#34E0A1",
            "line-width": 2,
            "line-dasharray": [4, 3],
          }}
        />
      </Source>

      {/* Compact initials chip along top edge of hiding circle for Hunters / Spectators */}
      {circles
        .filter((c) => c.player_id !== myId)
        .map((c) => {
          const offsetLat = (c.circle_radius_m || 20) / 111_111;
          const pinId = `circle:${c.player_id}`;
          const selected = selectedPinId === pinId;
          return (
            <Marker
              key={`circle-lbl-${c.player_id}`}
              longitude={c.circle_lon!}
              latitude={c.circle_lat! + offsetLat}
              anchor="bottom"
              style={{ zIndex: selected ? 35 : 11 }}
            >
              <InteractivePinShell
                ariaLabel={`${c.name} (Hiding search zone)`}
                selected={selected}
                onToggle={() => onSelectPin(selected ? null : pinId)}
                name={c.name}
                subtitle="Search zone"
                accent="runner"
              >
                <span
                  data-pin-model="search-circle-chip"
                  className="px-1.5 py-0.5 rounded-full bg-surface-1/95 border border-runner/70 font-hud text-[10px] font-extrabold text-runner shadow-sm leading-tight"
                >
                  {getInitials(c.name)}
                </span>
              </InteractivePinShell>
            </Marker>
          );
        })}
    </>
  );
}
