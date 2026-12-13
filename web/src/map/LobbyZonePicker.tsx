import { GpsFix } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { MapRef, ViewStateChangeEvent } from "react-map-gl/maplibre";
import {
  MAX_ZONE_RADIUS_M,
  MIN_ZONE_RADIUS_M,
  radiusForZoom,
  zoomForRadius,
} from "../lib/geo";
import type { ZoneConfig } from "../lib/protocol";
import { fmtMeters } from "../lib/time";
import { RunsMap } from "./RunsMap";

export interface LobbyZonePickerProps {
  zone: ZoneConfig;
  isHost: boolean;
  recenterTarget?: { lat: number; lon: number } | null;
  onZonePreview?: (preview: { lat: number; lon: number; r: number }) => void;
  onZoneCommit?: (patch: {
    zone_center_lat: number;
    zone_center_lon: number;
    zone_radius_m: number;
  }) => void;
}

const DEFAULT_LAT = 20.3555;
const DEFAULT_LON = 85.8189;
const PREVIEW_THROTTLE_MS = 75;
const COMMIT_DEBOUNCE_MS = 280;

export function LobbyZonePicker({
  zone,
  isHost,
  recenterTarget,
  onZonePreview,
  onZoneCommit,
}: LobbyZonePickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapRef | null>(null);

  const [ringPx, setRingPx] = useState(96);
  const [liveRadiusM, setLiveRadiusM] = useState(zone.radius_m || 300);

  const isDraggingRef = useRef(false);
  const lastPreviewMsRef = useRef(0);
  const trailingPreviewRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedRef = useRef(false);

  const lat = zone.center_lat ?? DEFAULT_LAT;
  const lon = zone.center_lon ?? DEFAULT_LON;
  const yellowM = zone.yellow_zone_m ?? 25;

  // Track container dimensions so ringPx = 0.36 * min(w, h)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setRingPx(Math.max(48, Math.round(0.36 * Math.min(rect.width, rect.height))));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Sync external zone updates (always for guests, initial-only for host unless idle)
  useEffect(() => {
    const map = mapRef.current?.getMap();
    const targetR = zone.radius_m || 300;
    setLiveRadiusM(targetR);
    if (!map) return;

    const minZ = zoomForRadius(lat, MAX_ZONE_RADIUS_M, ringPx);
    const maxZ = zoomForRadius(lat, MIN_ZONE_RADIUS_M, ringPx);
    map.setMinZoom(minZ);
    map.setMaxZoom(maxZ);

    if (!isHost || !initializedRef.current) {
      const targetZ = Math.min(maxZ, Math.max(minZ, zoomForRadius(lat, targetR, ringPx)));
      map.jumpTo({ center: [lon, lat], zoom: targetZ });
      initializedRef.current = true;
    }
  }, [lat, lon, zone.radius_m, isHost, ringPx]);

  useEffect(() => {
    return () => {
      if (trailingPreviewRef.current) clearTimeout(trailingPreviewRef.current);
      if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    };
  }, []);

  function emitPreview(nextLat: number, nextLon: number, nextR: number) {
    if (!isHost || !onZonePreview) return;
    const now = Date.now();
    const elapsed = now - lastPreviewMsRef.current;
    const send = () => {
      lastPreviewMsRef.current = Date.now();
      onZonePreview({
        lat: Number(nextLat.toFixed(6)),
        lon: Number(nextLon.toFixed(6)),
        r: nextR,
      });
    };
    if (elapsed >= PREVIEW_THROTTLE_MS) {
      if (trailingPreviewRef.current) clearTimeout(trailingPreviewRef.current);
      send();
    } else {
      if (trailingPreviewRef.current) clearTimeout(trailingPreviewRef.current);
      trailingPreviewRef.current = setTimeout(send, PREVIEW_THROTTLE_MS - elapsed);
    }
  }

  function handleMove(e: ViewStateChangeEvent) {
    const { latitude, longitude, zoom } = e.viewState;
    const nextR = radiusForZoom(latitude, zoom, ringPx);
    setLiveRadiusM(nextR);
    if (isHost && isDraggingRef.current) {
      emitPreview(latitude, longitude, nextR);
    }
  }

  function handleMoveStart() {
    if (isHost) {
      isDraggingRef.current = true;
    }
  }

  function handleMoveEnd(e: ViewStateChangeEvent) {
    if (!isHost || !isDraggingRef.current) return;
    isDraggingRef.current = false;
    const { latitude, longitude, zoom } = e.viewState;
    const nextR = radiusForZoom(latitude, zoom, ringPx);
    setLiveRadiusM(nextR);
    if (commitTimerRef.current) clearTimeout(commitTimerRef.current);
    commitTimerRef.current = setTimeout(() => {
      onZoneCommit?.({
        zone_center_lat: Number(latitude.toFixed(6)),
        zone_center_lon: Number(longitude.toFixed(6)),
        zone_radius_m: nextR,
      });
    }, COMMIT_DEBOUNCE_MS);
  }

  function handleRecenter() {
    const map = mapRef.current?.getMap();
    if (!map || !recenterTarget) return;
    const minZ = zoomForRadius(recenterTarget.lat, MAX_ZONE_RADIUS_M, ringPx);
    const maxZ = zoomForRadius(recenterTarget.lat, MIN_ZONE_RADIUS_M, ringPx);
    const targetZ = Math.min(
      maxZ,
      Math.max(minZ, zoomForRadius(recenterTarget.lat, liveRadiusM, ringPx)),
    );
    map.easeTo({ center: [recenterTarget.lon, recenterTarget.lat], zoom: targetZ, duration: 300 });
    if (isHost) {
      onZoneCommit?.({
        zone_center_lat: Number(recenterTarget.lat.toFixed(6)),
        zone_center_lon: Number(recenterTarget.lon.toFixed(6)),
        zone_radius_m: liveRadiusM,
      });
    }
  }

  const initialZoom = zoomForRadius(lat, zone.radius_m || 300, ringPx);
  const minZoom = zoomForRadius(lat, MAX_ZONE_RADIUS_M, ringPx);
  const maxZoom = zoomForRadius(lat, MIN_ZONE_RADIUS_M, ringPx);
  const yellowPx = Math.min(
    Math.round(ringPx * 1.4),
    Math.max(ringPx + 6, Math.round((ringPx * (liveRadiusM + yellowM)) / Math.max(1, liveRadiusM))),
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden rounded-[16px] lg:rounded-none border border-line lg:border-0 bg-surface-1"
    >
      <RunsMap
        mapRef={mapRef}
        attributionPosition="top-right"
        initialViewState={{
          longitude: lon,
          latitude: lat,
          zoom: initialZoom,
        }}
        minZoom={minZoom}
        maxZoom={maxZoom}
        interactive={isHost}
        onMoveStart={handleMoveStart}
        onMove={handleMove}
        onMoveEnd={handleMoveEnd}
        onLoad={() => {
          initializedRef.current = true;
        }}
      />

      {/* Fixed centered play-zone + yellow-zone rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center z-10"
      >
        <div
          className="absolute rounded-full border-[1.5px] border-dashed border-caution/75"
          style={{ width: yellowPx * 2, height: yellowPx * 2 }}
        />
        <div
          className="absolute rounded-full border-2 border-text-hi/75"
          style={{
            width: ringPx * 2,
            height: ringPx * 2,
            boxShadow: "0 0 0 9999px rgb(14 17 23 / 0.45)",
          }}
        />
        <div className="w-2.5 h-2.5 rounded-full bg-brand border-2 border-bg" />
      </div>

      {/* Bottom overlays: radius readout + recenter */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex items-end justify-between">
        <div className="glass-card px-3 py-1.5 rounded-[8px] font-mono-num text-sm font-bold text-text-hi">
          {fmtMeters(liveRadiusM)}
        </div>

        {isHost && recenterTarget && (
          <button
            type="button"
            onClick={handleRecenter}
            aria-label="Recenter on my location"
            className="pointer-events-auto w-11 h-11 rounded-full glass-card flex items-center justify-center text-text-hi hover:bg-surface-2 active:scale-95 transition-transform cursor-pointer"
          >
            <GpsFix size={20} weight="bold" />
          </button>
        )}
      </div>
    </div>
  );
}
