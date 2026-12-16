import {
  ArrowsOutSimple,
  DotsThree,
  GpsFix,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { CatchSheet } from "../game/CatchSheet";
import { ClockCard } from "../game/ClockCard";
import { DetentionCard } from "../game/DetentionCard";
import { Headcount } from "../game/Headcount";
import { HidingOverlay } from "../game/HidingOverlay";
import { HunterDock } from "../game/HunterDock";
import { MenuSheet } from "../game/MenuSheet";
import { Moments } from "../game/Moments";
import { RosterSheet } from "../game/RosterSheet";
import { RunnerDock } from "../game/RunnerDock";
import { SpectatorDock } from "../game/SpectatorDock";
import { StateFrame } from "../game/StateFrame";
import { StateStrips } from "../game/StateStrips";
import { Toasts } from "../game/Toasts";
import { gameApi } from "../lib/api";
import { circleBounds } from "../lib/geo";
import type { SessionPlayerView } from "../lib/protocol";
import { useNow } from "../lib/time";
import { CaughtMarkers } from "../map/layers/CaughtMarkers";
import { ColdPins } from "../map/layers/ColdPins";
import { HunterPulse } from "../map/layers/HunterPulse";
import { PlayerMarkers } from "../map/layers/PlayerMarkers";
import { SearchCircles } from "../map/layers/SearchCircles";
import { Trails } from "../map/layers/Trails";
import { ZoneLayer } from "../map/layers/ZoneLayer";
import {
  computeDeadzoneTargetScreenCenter,
  DEFAULT_MAP_ZOOM,
  FOLLOW_DEADZONE_RADIUS_PX,
  SHOW_CENTER_CIRCLE_BORDER,
} from "../map/camera";
import { CenterDeadzoneRing } from "../map/CenterDeadzoneRing";
import { RunsMap } from "../map/RunsMap";
import { closeSessionSocket } from "../net/socket";
import { deriveStrips, deriveVisual, getMyMember } from "../store/derive";
import { useRunsStore } from "../store/store";
import { ConfirmDialog } from "../ui/Dialog";

export function GameScreen() {
  const nowMs = useNow(250);
  const state = useRunsStore();
  const { player, session, myFix, hunterPulse, trails, caughtMarkers, caughtByName, toasts, moment, conn, prefs } = state;

  const mapRef = useRef<MapRef | null>(null);
  const hasCenteredOnPlayerRef = useRef(false);
  const skipNextDeadzoneRef = useRef(false);
  const [followMe, setFollowMe] = useState(true);
  const [mapLoaded, setMapLoaded] = useState(false);

  const [catchOpen, setCatchOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"leave" | "end" | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedPinId) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSelectedPinId(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedPinId]);

  const visual = deriveVisual(state, nowMs);
  const strips = deriveStrips(state, visual, nowMs);
  const me = getMyMember(state);

  const isDetained = visual.personal === "detained" || visual.personal === "infected";
  const isSpectator = visual.personal === "spectator";
  const isHunterWaiting = visual.personal === "hunter-waiting";
  const isHost = Boolean(player && session && session.host_player_id === player.player_id);

  // Keep current player inside the central deadzone circle while in default follow mode
  useEffect(() => {
    if (!mapLoaded || !followMe || isDetained || isSpectator) return;
    const lat = myFix?.lat ?? me?.lat;
    const lon = myFix?.lon ?? me?.lon;
    const map = mapRef.current?.getMap();
    if (!map || lat == null || lon == null) return;

    if (!hasCenteredOnPlayerRef.current) {
      hasCenteredOnPlayerRef.current = true;
      map.easeTo({ center: [lon, lat], zoom: DEFAULT_MAP_ZOOM, duration: 350 });
      return;
    }

    if (skipNextDeadzoneRef.current) {
      skipNextDeadzoneRef.current = false;
      return;
    }

    const canvas = map.getCanvas();
    const viewportCenter = {
      x: canvas.clientWidth / 2,
      y: canvas.clientHeight / 2,
    };
    const playerPx = map.project([lon, lat]);
    const targetScreenCenter = computeDeadzoneTargetScreenCenter(
      playerPx,
      viewportCenter,
      FOLLOW_DEADZONE_RADIUS_PX,
    );
    if (targetScreenCenter) {
      const nextCenter = map.unproject([targetScreenCenter.x, targetScreenCenter.y]);
      map.easeTo({
        center: [nextCenter.lng, nextCenter.lat],
        zoom: DEFAULT_MAP_ZOOM,
        duration: 350,
      });
    }
  }, [mapLoaded, followMe, isDetained, isSpectator, myFix?.lat, myFix?.lon, me?.lat, me?.lon]);

  if (!player || !session) return null;

  const viewerRole: "hunter" | "runner" | "spectator" | "detained" = isDetained
    ? "detained"
    : isSpectator
      ? "spectator"
      : (me?.role ?? "runner");

  const activeRunners = session.players.filter(
    (p) =>
      p.role === "runner" &&
      (p.status === "active" || p.status === "disconnected"),
  );

  const infectionProgress =
    visual.personal === "infected" && me?.detained_until_ms
      ? Math.min(
          1,
          Math.max(
            0,
            1 - (me.detained_until_ms - nowMs) / ((session.infection_detained_sec || 60) * 1000),
          ),
        )
      : 0;

  function fitZone() {
    const map = mapRef.current?.getMap();
    const zLat = session?.zone.center_lat;
    const zLon = session?.zone.center_lon;
    if (!map || zLat == null || zLon == null) return;
    setFollowMe(false);
    map.fitBounds(circleBounds(zLat, zLon, session!.zone.radius_m || 300), {
      padding: { top: 120, bottom: 130, left: 32, right: 32 },
      duration: 400,
    });
  }

  function handleRecenter() {
    const lat = myFix?.lat ?? me?.lat;
    const lon = myFix?.lon ?? me?.lon;
    const map = mapRef.current?.getMap();
    if (map && lat != null && lon != null) {
      hasCenteredOnPlayerRef.current = true;
      skipNextDeadzoneRef.current = true;
      setFollowMe(true);
      map.easeTo({ center: [lon, lat], zoom: DEFAULT_MAP_ZOOM, duration: 350 });
    } else {
      fitZone();
    }
  }

  function focusPlayer(p: SessionPlayerView) {
    const map = mapRef.current?.getMap();
    if (!map) return;
    const lat = p.lat ?? p.caught_lat ?? p.circle_lat ?? p.last_known_lat;
    const lon = p.lon ?? p.caught_lon ?? p.circle_lon ?? p.last_known_lon;
    if (lat != null && lon != null) {
      setFollowMe(false);
      map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 16.5), duration: 400 });
    }
  }

  async function handleLeave() {
    try {
      await gameApi.leaveSession(player!.player_token, session!.session_id);
    } catch {
      // Leave locally regardless
    }
    closeSessionSocket();
    state.leaveToHome();
  }

  async function handleEndMatch() {
    try {
      await gameApi.endSession(player!.player_token, session!.session_id);
    } catch {
      // Leave locally if failed
    }
  }

  const myLat = myFix?.lat ?? me?.lat ?? null;
  const myLon = myFix?.lon ?? me?.lon ?? null;
  const initLat = (!isSpectator ? myLat : null) ?? session.zone.center_lat ?? 20.3555;
  const initLon = (!isSpectator ? myLon : null) ?? session.zone.center_lon ?? 85.8189;

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-bg">
      {/* Full-bleed MapLibre map */}
      <div className="absolute inset-0">
        <RunsMap
          mapRef={mapRef}
          initialViewState={{
            longitude: initLon,
            latitude: initLat,
            zoom: DEFAULT_MAP_ZOOM,
          }}
          onClick={() => {
            if (selectedPinId) setSelectedPinId(null);
          }}
          onMoveStart={(e) => {
            if (e.originalEvent) {
              setFollowMe(false);
            }
          }}
          onLoad={() => {
            setMapLoaded(true);
            if (isSpectator || (myLat == null || myLon == null)) {
              fitZone();
            } else {
              hasCenteredOnPlayerRef.current = true;
            }
          }}
        >
          <ZoneLayer zone={session.zone} viewerZone={visual.zone} />
          <Trails
            trails={trails}
            players={session.players}
            enabled={prefs.trails && !isDetained}
            viewerRole={viewerRole}
          />
          <SearchCircles
            players={session.players}
            myId={player.player_id}
            viewerRole={viewerRole}
            selectedPinId={selectedPinId}
            onSelectPin={setSelectedPinId}
          />
          <ColdPins
            players={session.players}
            nowMs={nowMs}
            visible={!isDetained && (viewerRole === "hunter" || viewerRole === "spectator")}
            selectedPinId={selectedPinId}
            onSelectPin={setSelectedPinId}
          />
          <CaughtMarkers
            markers={caughtMarkers}
            visible={!isDetained}
            selectedPinId={selectedPinId}
            onSelectPin={setSelectedPinId}
          />
          <HunterPulse
            pulse={hunterPulse}
            nowMs={nowMs}
            visible={!isDetained && viewerRole === "runner"}
            selectedPinId={selectedPinId}
            onSelectPin={setSelectedPinId}
          />
          <PlayerMarkers
            players={session.players}
            myId={player.player_id}
            myFix={myFix}
            gpsRetrying={conn.gps === "retry"}
            detained={isDetained}
            viewerRole={viewerRole}
            selectedPinId={selectedPinId}
            onSelectPin={setSelectedPinId}
          />
        </RunsMap>

        {SHOW_CENTER_CIRCLE_BORDER && followMe && !isDetained && !isSpectator && (
          <CenterDeadzoneRing radiusPx={FOLLOW_DEADZONE_RADIUS_PX} />
        )}
      </div>

      {/* Hunter HIDING huge countdown above blurred map */}
      {isHunterWaiting && (
        <HidingOverlay hideEndsAtMs={session.hide_ends_at_ms} nowMs={nowMs} />
      )}

      {/* Viewport State Frame + State Wipe */}
      <StateFrame
        frame={visual.frame}
        team={visual.team}
        infectionProgress={infectionProgress}
      />

      {/* HUD Layer */}
      <div className="game-hud-layer pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
        {/* Top stack: Strips + Clock/Headcount + Toasts */}
        <div className="flex flex-col gap-2.5">
          <div className="pointer-events-auto">
            <StateStrips strips={strips} />
          </div>

          <div className="w-full max-w-[520px] mx-auto px-4 flex items-center justify-between gap-2 pointer-events-auto">
            <ClockCard
              startedAt={session.started_at}
              durationSec={session.duration_sec}
              nowMs={nowMs}
              wsState={conn.ws}
              gpsState={conn.gps}
            />
            <Headcount
              hunters={session.headcount.hunters}
              runners={session.headcount.runners}
              onClick={() => setRosterOpen(true)}
            />
          </div>

          <Toasts toasts={toasts} onDismiss={state.dismissToast} />
        </div>

        {/* Center detention card when detained */}
        {isDetained && (
          <div className="px-4 pointer-events-auto">
            <DetentionCard
              catchMode={session.catch_mode}
              detainedUntilMs={me?.detained_until_ms ?? null}
              totalSec={
                session.catch_mode === "infection"
                  ? session.infection_detained_sec
                  : 60
              }
              caughtByName={caughtByName}
              nowMs={nowMs}
            />
          </div>
        )}

        {/* Right rail map controls + Bottom Dock */}
        <div className="w-full max-w-[520px] mx-auto px-4 pb-[max(16px,env(safe-area-inset-bottom))] flex flex-col gap-3">
          {/* Floating map action rail (right aligned) */}
          <div className="self-end flex flex-col gap-2 pointer-events-auto">
            <button
              type="button"
              aria-label="Match menu"
              onClick={() => setMenuOpen(true)}
              className="w-12 h-12 rounded-full glass-card flex items-center justify-center text-text-hi hover:bg-surface-2 active:scale-95 transition-transform cursor-pointer"
            >
              <DotsThree size={24} weight="bold" />
            </button>
            {!isDetained && (
              <>
                {!followMe && !isSpectator && (
                  <button
                    type="button"
                    aria-label="Recenter on me"
                    onClick={handleRecenter}
                    className="w-12 h-12 rounded-full glass-card flex items-center justify-center text-brand border-brand/60 hover:bg-surface-2 active:scale-95 transition-transform cursor-pointer"
                  >
                    <GpsFix size={20} weight="bold" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Fit play zone"
                  onClick={fitZone}
                  className="w-12 h-12 rounded-full glass-card flex items-center justify-center text-text-hi hover:bg-surface-2 active:scale-95 transition-transform cursor-pointer"
                >
                  <ArrowsOutSimple size={20} weight="bold" />
                </button>
              </>
            )}
          </div>

          {/* Role / State Dock */}
          <div className="pointer-events-auto">
            {isDetained ? null : isSpectator ? (
              <SpectatorDock onOpenRoster={() => setRosterOpen(true)} />
            ) : me?.role === "hunter" ? (
              <HunterDock
                isHiding={visual.phase === "hiding"}
                hideEndsAtMs={session.hide_ends_at_ms}
                nowMs={nowMs}
                disabled={visual.conn === "reconnecting"}
                onOpenCatch={() => setCatchOpen(true)}
              />
            ) : (
              <RunnerDock pin={me?.catch_pin} />
            )}
          </div>
        </div>
      </div>

      {/* Sheets & Confirmations */}
      <CatchSheet
        open={catchOpen}
        onClose={() => setCatchOpen(false)}
        runners={activeRunners}
        sessionId={session.session_id}
        playerToken={player.player_token}
      />

      <RosterSheet
        open={rosterOpen}
        onClose={() => setRosterOpen(false)}
        players={session.players}
        myId={player.player_id}
        onFocusPlayer={focusPlayer}
      />

      <MenuSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        isHost={isHost}
        trails={prefs.trails}
        haptics={prefs.haptics}
        onToggleTrails={state.toggleTrails}
        onToggleHaptics={state.toggleHaptics}
        onOpenRoster={() => setRosterOpen(true)}
        onRequestLeave={() => setConfirmAction("leave")}
        onRequestEnd={() => setConfirmAction("end")}
      />

      <ConfirmDialog
        open={confirmAction === "leave"}
        title="Leave match?"
        confirmLabel="Leave"
        onConfirm={() => {
          setConfirmAction(null);
          void handleLeave();
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction === "end"}
        title="End match for everyone?"
        confirmLabel="End match"
        onConfirm={() => {
          setConfirmAction(null);
          void handleEndMatch();
        }}
        onCancel={() => setConfirmAction(null)}
      />

      {/* Full-screen Moments */}
      <Moments moment={moment} onDone={state.clearMoment} />
    </main>
  );
}
