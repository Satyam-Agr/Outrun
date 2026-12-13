import { setWorkerUrl, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import type { ReactNode, RefObject } from "react";
import Map, {
  AttributionControl,
  type ControlPosition,
  type MapProps,
  type MapRef,
} from "react-map-gl/maplibre";
import runsDarkRaw from "./runs-dark.json";

setWorkerUrl(workerUrl);

export const RUNS_DARK_STYLE = runsDarkRaw as unknown as StyleSpecification;

export interface RunsMapProps
  extends Omit<MapProps, "mapStyle" | "attributionControl"> {
  mapRef?: RefObject<MapRef | null>;
  className?: string;
  attributionPosition?: ControlPosition;
  children?: ReactNode;
}

export function RunsMap({
  mapRef,
  className = "w-full h-full",
  attributionPosition = "bottom-left",
  children,
  ...rest
}: RunsMapProps) {
  return (
    <div className={`runs-map-canvas-wrap relative ${className}`}>
      <Map
        ref={mapRef}
        mapStyle={RUNS_DARK_STYLE}
        attributionControl={false}
        dragRotate={false}
        pitchWithRotate={false}
        touchPitch={false}
        style={{ width: "100%", height: "100%" }}
        {...rest}
      >
        <AttributionControl
          compact
          position={attributionPosition}
          customAttribution="OpenFreeMap · OpenMapTiles · OpenStreetMap"
        />
        {children}
      </Map>
    </div>
  );
}
