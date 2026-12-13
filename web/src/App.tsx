import { useEffect, useRef, useState } from "react";
import { StateBoardOverlay } from "./dev/StateBoard";
import type { GameGpsController } from "./gps/GpsSource";
import { loadWebTracker } from "./gps/webTrackerSource";
import { gameApi } from "./lib/api";
import { triggerHaptic } from "./lib/haptics";
import type { StoredPlayer } from "./lib/protocol";
import { closeSessionSocket, connectSessionSocket } from "./net/socket";
import { GameScreen } from "./screens/Game";
import { GpsCheckScreen } from "./screens/GpsCheck";
import { HomeScreen } from "./screens/Home";
import { LandingScreen } from "./screens/Landing";
import { LobbyScreen } from "./screens/Lobby";
import { ResultsScreen } from "./screens/Results";
import { TerminalScreen } from "./screens/Terminal";
import {
  deriveScreen,
  deriveVisual,
  getMyMember,
  type Personal,
  type Zone,
} from "./store/derive";
import { STORAGE_PLAYER_KEY, useRunsStore } from "./store/store";

function isStateBoardRoute(): boolean {
  return import.meta.env.DEV && window.location.hash.startsWith("#/board");
}

export function App() {
  const state = useRunsStore();
  const [boardMode, setBoardMode] = useState(isStateBoardRoute);
  const gpsRef = useRef<GameGpsController | null>(null);
  const prevPersonalRef = useRef<Personal | null>(null);
  const prevZoneRef = useRef<Zone>("play");
  const prevMomentIdRef = useRef<string | null>(null);

  const screen = deriveScreen(state);
  const visual = deriveVisual(state);
  const me = getMyMember(state);

  // Hash listener for dev State Board
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const onHash = () => setBoardMode(isStateBoardRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Boot: restore player + active session from sessionStorage
  useEffect(() => {
    if (boardMode) return;
    const raw = sessionStorage.getItem(STORAGE_PLAYER_KEY);
    if (!raw) return;
    let parsed: StoredPlayer;
    try {
      parsed = JSON.parse(raw) as StoredPlayer;
      if (!parsed.player_token || !parsed.player_id) return;
    } catch {
      sessionStorage.removeItem(STORAGE_PLAYER_KEY);
      return;
    }

    let cancelled = false;
    gameApi
      .getMe(parsed.player_token)
      .then((res) => {
        if (cancelled) return;
        const store = useRunsStore.getState();
        store.setPlayer({
          player_id: res.player.player_id,
          player_token: parsed.player_token,
          name: res.player.name,
        });
        if (res.session && res.session.state !== "ENDED") {
          store.setSession(res.session);
          connectSessionSocket(res.session.session_id, parsed.player_token);
        }
      })
      .catch(() => {
        if (!cancelled) {
          sessionStorage.removeItem(STORAGE_PLAYER_KEY);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [boardMode]);

  // Write derived state attributes onto <body>
  useEffect(() => {
    const b = document.body;
    b.dataset.screen = screen;
    b.dataset.team = visual.team;
    b.dataset.personal = visual.personal;
    b.dataset.zone = visual.zone;
    b.dataset.frame = visual.frame;
    b.dataset.phase = visual.phase;
    b.dataset.conn = visual.conn;
  }, [
    screen,
    visual.team,
    visual.personal,
    visual.zone,
    visual.frame,
    visual.phase,
    visual.conn,
  ]);

  // Director: close socket + stop GPS when entering outcome screens
  useEffect(() => {
    if (boardMode) return;
    if (state.outcome) {
      closeSessionSocket();
      if (gpsRef.current) {
        gpsRef.current.stop({ notifyServer: false });
        gpsRef.current = null;
      }
    }
  }, [state.outcome, boardMode]);

  // Director: start/stop continuous in-game GPS polling
  const shouldPollGps =
    !boardMode &&
    Boolean(state.player) &&
    state.session?.state === "IN_GAME" &&
    me?.status !== "detained" &&
    me?.status !== "spectator";

  useEffect(() => {
    if (!shouldPollGps || !state.player) {
      if (gpsRef.current) {
        gpsRef.current.stop({ notifyServer: false });
        gpsRef.current = null;
        useRunsStore.getState().setGpsStatus("off");
      }
      return;
    }
    if (gpsRef.current?.isRunning()) return;

    let cancelled = false;
    const token = state.player.player_token;

    loadWebTracker().then((tracker) => {
      if (cancelled) return;
      const ctrl = tracker.createGameSender(token, {
        onFix(fix) {
          useRunsStore.getState().setGpsFix({
            lat: fix.lat,
            lon: fix.lon,
            accuracy_m: fix.accuracy_m,
          });
        },
        onSent(res) {
          useRunsStore.getState().setGpsSent(res);
        },
        onIntervalChange(ms) {
          useRunsStore.getState().setGpsInterval(ms);
        },
        onError() {
          useRunsStore.getState().setGpsStatus("retry");
        },
        onDisconnected(reason) {
          closeSessionSocket();
          useRunsStore.getState().setOutcome({
            kind: "removed",
            reason,
            finalSnapshot: useRunsStore.getState().session,
          });
        },
      });
      gpsRef.current = ctrl;
      ctrl.start();
    });

    return () => {
      cancelled = true;
    };
  }, [shouldPollGps, state.player]);

  // Sync server-commanded GPS polling interval (1000ms during SAMPLING, 2000ms normal)
  useEffect(() => {
    if (gpsRef.current && gpsRef.current.isRunning()) {
      gpsRef.current.setIntervalMs(state.conn.gpsIntervalMs);
    }
  }, [state.conn.gpsIntervalMs]);

  // Director: Haptics on state & moment transitions
  useEffect(() => {
    if (boardMode || screen !== "game") return;
    const hapticsOn = state.prefs.haptics;

    if (prevPersonalRef.current !== visual.personal) {
      if (visual.personal === "exposed") triggerHaptic("exposed", hapticsOn);
      else if (visual.personal === "in-circle") triggerHaptic("circleLocked", hapticsOn);
      prevPersonalRef.current = visual.personal;
    }

    if (prevZoneRef.current !== visual.zone) {
      if (visual.zone === "yellow") triggerHaptic("yellowZone", hapticsOn);
      else if (visual.zone === "red") triggerHaptic("redZone", hapticsOn);
      prevZoneRef.current = visual.zone;
    }

    if (state.moment && state.moment.id !== prevMomentIdRef.current) {
      prevMomentIdRef.current = state.moment.id;
      if (state.moment.kind === "seeking-hunter" || state.moment.kind === "seeking-runner") {
        triggerHaptic("seeking", hapticsOn);
      } else if (state.moment.kind === "caught-self") {
        triggerHaptic("caughtSelf", hapticsOn);
      } else if (state.moment.kind === "catch-success") {
        triggerHaptic("catchSuccess", hapticsOn);
      } else if (
        state.moment.kind === "promoted-hunter" ||
        state.moment.kind === "spectator-unlocked"
      ) {
        triggerHaptic("promoted", hapticsOn);
      }
    }
  }, [boardMode, screen, visual.personal, visual.zone, state.moment, state.prefs.haptics]);

  // Repeating haptics: 1s sampling tick, 5s red-zone warning
  useEffect(() => {
    if (boardMode || screen !== "game" || !state.prefs.haptics) return;
    if (visual.personal === "sampling") {
      const id = setInterval(() => triggerHaptic("samplingTick", true), 1000);
      return () => clearInterval(id);
    }
    if (visual.zone === "red") {
      const id = setInterval(() => triggerHaptic("redZone", true), 5000);
      return () => clearInterval(id);
    }
  }, [boardMode, screen, visual.personal, visual.zone, state.prefs.haptics]);

  // Auto-dismiss transient error banner
  useEffect(() => {
    if (!state.errorBanner) return;
    const id = setTimeout(() => useRunsStore.getState().setErrorBanner(null), 5000);
    return () => clearTimeout(id);
  }, [state.errorBanner]);

  return (
    <>
      {state.errorBanner && (
        <div
          role="alert"
          className="fixed top-4 inset-x-4 max-w-[440px] mx-auto z-[70] px-4 py-3 rounded-[12px] bg-hazard text-hazard-ink text-sm font-semibold text-center"
        >
          {state.errorBanner}
        </div>
      )}

      {screen === "landing" && <LandingScreen />}
      {screen === "home" && <HomeScreen />}
      {screen === "gps-check" && <GpsCheckScreen />}
      {screen === "lobby" && <LobbyScreen />}
      {screen === "game" && <GameScreen />}
      {screen === "results" && <ResultsScreen />}
      {screen === "terminal" && <TerminalScreen />}

      {boardMode && <StateBoardOverlay />}
    </>
  );
}
