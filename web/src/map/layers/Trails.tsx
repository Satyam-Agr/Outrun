import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";
import type { LineStringFeature } from "../../lib/geo";
import type { SessionPlayerView } from "../../lib/protocol";
import { shouldShowPlayerPin, type ViewerMapRole } from "../pinModels";

export function Trails({
  trails,
  players,
  enabled,
  viewerRole,
}: {
  trails: Record<string, [number, number][]>;
  players: SessionPlayerView[];
  enabled: boolean;
  viewerRole: ViewerMapRole;
}) {
  const data = useMemo(() => {
    if (!enabled || viewerRole === "detained") {
      return { type: "FeatureCollection" as const, features: [] };
    }
    const byId = new Map(players.map((p) => [p.player_id, p]));
    const features: LineStringFeature[] = [];

    for (const [playerId, coords] of Object.entries(trails)) {
      if (coords.length < 2) continue;
      const p = byId.get(playerId);
      if (!p || !shouldShowPlayerPin(p, viewerRole, true)) continue;
      const isExposed = p.role === "runner" && p.runner_vis_state === "COMPROMISED";
      const color = isExposed
        ? "#FF5F45"
        : p.role === "hunter"
          ? "#FF5F45"
          : "#34E0A1";

      features.push({
        type: "Feature",
        properties: { color, opacity: isExposed ? 0.85 : 0.45 },
        geometry: {
          type: "LineString",
          coordinates: coords,
        },
      });
    }

    return { type: "FeatureCollection" as const, features };
  }, [trails, players, enabled, viewerRole]);

  if (!enabled || data.features.length === 0) return null;

  return (
    <Source id="player-trails-src" type="geojson" data={data}>
      <Layer
        id="player-trails-line"
        type="line"
        layout={{ "line-cap": "round", "line-join": "round" }}
        paint={{
          "line-color": ["get", "color"],
          "line-width": 2.5,
          "line-opacity": ["get", "opacity"],
        }}
      />
    </Source>
  );
}
