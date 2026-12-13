import { useMemo } from "react";
import { Layer, Source } from "react-map-gl/maplibre";
import { circlePolygon, zoneMaskPolygon } from "../../lib/geo";
import type { ZoneConfig } from "../../lib/protocol";
import type { Zone } from "../../store/derive";

export function ZoneLayer({
  zone,
  viewerZone,
}: {
  zone: ZoneConfig;
  viewerZone: Zone;
}) {
  const lat = zone.center_lat;
  const lon = zone.center_lon;
  const radiusM = zone.radius_m || 300;
  const yellowM = zone.yellow_zone_m ?? 25;

  const maskData = useMemo(() => {
    if (lat == null || lon == null) return null;
    return zoneMaskPolygon(lat, lon, radiusM, 72);
  }, [lat, lon, radiusM]);

  const playData = useMemo(() => {
    if (lat == null || lon == null) return null;
    return circlePolygon(lat, lon, radiusM, 72);
  }, [lat, lon, radiusM]);

  const yellowData = useMemo(() => {
    if (lat == null || lon == null) return null;
    return circlePolygon(lat, lon, radiusM + yellowM, 72);
  }, [lat, lon, radiusM, yellowM]);

  if (!maskData || !playData || !yellowData) return null;

  const maskColor = viewerZone === "red" ? "#FF2D55" : "#0E1117";
  const maskOpacity =
    viewerZone === "red" ? 0.22 : viewerZone === "yellow" ? 0.38 : 0.55;

  return (
    <>
      <Source id="zone-mask-src" type="geojson" data={maskData}>
        <Layer
          id="zone-mask-fill"
          type="fill"
          paint={{
            "fill-color": maskColor,
            "fill-opacity": maskOpacity,
          }}
        />
      </Source>

      <Source id="zone-yellow-src" type="geojson" data={yellowData}>
        <Layer
          id="zone-yellow-line"
          type="line"
          paint={{
            "line-color": "#FFB547",
            "line-width": 1.5,
            "line-opacity": 0.7,
            "line-dasharray": [4, 4],
          }}
        />
      </Source>

      <Source id="zone-play-src" type="geojson" data={playData}>
        <Layer
          id="zone-play-line"
          type="line"
          paint={{
            "line-color": "#EDEFF5",
            "line-width": 2,
            "line-opacity": 0.65,
          }}
        />
      </Source>
    </>
  );
}
