import { useMemo } from "react";
import { Layer, Marker, Source } from "react-map-gl/maplibre";
import { circlePolygon } from "../../lib/geo";
import type { SessionPlayerView } from "../../lib/protocol";

export function SearchCircles({
  players,
  myId,
  viewerRole,
}: {
  players: SessionPlayerView[];
  myId: string | null;
  viewerRole: "hunter" | "runner" | "spectator" | "detained";
}) {
  const circles = useMemo(() => {
    if (viewerRole === "detained") return [];
    return players.filter((p) => {
      if (p.role !== "runner") return false;
      if (p.status === "detained" || p.status === "spectator") return false;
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

      {/* Runner name label along top edge for Hunters / Spectators */}
      {circles
        .filter((c) => c.player_id !== myId)
        .map((c) => {
          const offsetLat = (c.circle_radius_m || 20) / 111_111;
          return (
            <Marker
              key={`circle-lbl-${c.player_id}`}
              longitude={c.circle_lon!}
              latitude={c.circle_lat! + offsetLat}
              anchor="bottom"
            >
              <span
                className="text-[11px] font-semibold text-runner whitespace-nowrap px-1 select-none pointer-events-none"
                style={{ textShadow: "0 0 4px #161A22, 0 0 8px #161A22" }}
              >
                {c.name}
              </span>
            </Marker>
          );
        })}
    </>
  );
}
