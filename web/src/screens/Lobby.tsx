import {
  ArrowLeft,
  Check,
  Copy,
  Crosshair,
  Crown,
  DotsThree,
  PersonSimpleRun,
  ShareNetwork,
  Warning,
} from "@phosphor-icons/react";
import { useState } from "react";
import { gameApi } from "../lib/api";
import type { CatchMode, PlayerRole, SessionConfigPatch } from "../lib/protocol";
import { fmtDurationSlider } from "../lib/time";
import { LobbyZonePicker } from "../map/LobbyZonePicker";
import { closeSessionSocket, sendZonePreview } from "../net/socket";
import { useRunsStore } from "../store/store";
import { Button } from "../ui/Button";
import { ConfirmDialog } from "../ui/Dialog";
import { Segmented } from "../ui/Segmented";
import { Sheet } from "../ui/Sheet";
import { SnapSlider } from "../ui/SnapSlider";

const HIDE_TIMES_SEC = [15, 30, 45, 60, 90, 120, 180, 240, 300, 420, 600] as const;
const MATCH_DURATIONS_SEC = [
  180, 300, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200,
] as const;
const INFECTED_TIMES_SEC = [15, 30, 45, 60, 90, 120, 180, 300, 600] as const;

export function LobbyScreen() {
  const player = useRunsStore((s) => s.player);
  const session = useRunsStore((s) => s.session);
  const myFix = useRunsStore((s) => s.myFix);
  const setSession = useRunsStore((s) => s.setSession);
  const setErrorBanner = useRunsStore((s) => s.setErrorBanner);
  const leaveToHome = useRunsStore((s) => s.leaveToHome);

  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"leave" | "disband" | null>(null);
  const [starting, setStarting] = useState(false);

  if (!player || !session) return null;

  const isHost = session.host_player_id === player.player_id;
  const me = session.players.find((p) => p.player_id === player.player_id);
  const myRole: PlayerRole = me?.role ?? "runner";

  const hunters = session.players.filter((p) => p.role === "hunter");
  const runners = session.players.filter((p) => p.role === "runner");
  const unbalanced = hunters.length === 0 || runners.length === 0;

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(session!.session_id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleShare() {
    const url = `${window.location.origin}/?code=${encodeURIComponent(session!.session_id)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "RUNS", url });
        return;
      } catch {
        // Fall back to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  }

  async function handleRoleChange(nextRole: PlayerRole) {
    if (!session || !player) return;
    const prevSession = session;
    // Optimistic update
    setSession({
      ...session,
      players: session.players.map((p) =>
        p.player_id === player.player_id ? { ...p, role: nextRole } : p,
      ),
    });
    try {
      const res = await gameApi.setRole(player.player_token, session.session_id, nextRole);
      setSession(res.session);
    } catch (err) {
      setSession(prevSession);
      setErrorBanner(err instanceof Error ? err.message : "Could not change role");
    }
  }

  async function handleConfigPatch(patch: SessionConfigPatch) {
    if (!session || !player || !isHost) return;
    try {
      const res = await gameApi.updateConfig(
        player.player_token,
        session.session_id,
        patch,
      );
      setSession(res.session);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not update config");
    }
  }

  async function handleStart() {
    if (!session || !player || !isHost) return;
    setStarting(true);
    try {
      const res = await gameApi.startSession(player.player_token, session.session_id);
      setSession(res.session);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not start match");
    } finally {
      setStarting(false);
    }
  }

  async function handleLeave() {
    if (!session || !player) return;
    try {
      await gameApi.leaveSession(player.player_token, session.session_id);
    } catch {
      // Proceed to home anyway
    }
    closeSessionSocket();
    leaveToHome();
  }

  async function handleDisband() {
    if (!session || !player || !isHost) return;
    try {
      await gameApi.endSession(player.player_token, session.session_id);
    } catch {
      // Proceed to home anyway
    }
    closeSessionSocket();
    leaveToHome();
  }

  const recenterTarget = myFix
    ? { lat: myFix.lat, lon: myFix.lon }
    : session.zone.center_lat != null && session.zone.center_lon != null
      ? { lat: session.zone.center_lat, lon: session.zone.center_lon }
      : null;

  return (
    <main className="min-h-dvh w-full bg-bg pt-safe flex flex-col lg:flex-row lg:h-dvh lg:overflow-hidden">
      {/* Desktop Left / Mobile Top: Header + Map */}
      <div className="flex flex-col lg:w-[60%] lg:h-full">
        {/* Top bar */}
        <header className="flex items-center justify-between px-4 py-3 lg:border-b lg:border-line">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Leave lobby"
              onClick={() => setConfirmAction(isHost ? "disband" : "leave")}
              className="w-11 h-11 rounded-full flex items-center justify-center text-text-mid hover:text-text-hi hover:bg-surface-1 cursor-pointer"
            >
              <ArrowLeft size={22} weight="bold" />
            </button>
            <span className="font-mono-num text-xl font-bold text-text-hi tracking-wider">
              {session.session_id}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              aria-label="Copy code"
              className="w-10 h-10 rounded-full flex items-center justify-center text-text-mid hover:text-text-hi hover:bg-surface-1 cursor-pointer"
            >
              {copied ? (
                <Check size={18} weight="bold" className="text-brand" />
              ) : (
                <Copy size={18} weight="bold" />
              )}
            </button>
            <button
              type="button"
              onClick={handleShare}
              aria-label="Share lobby link"
              className="w-10 h-10 rounded-full flex items-center justify-center text-text-mid hover:text-text-hi hover:bg-surface-1 cursor-pointer"
            >
              <ShareNetwork size={18} weight="bold" />
            </button>
          </div>

          <button
            type="button"
            aria-label="Lobby menu"
            onClick={() => setMenuOpen(true)}
            className="w-11 h-11 rounded-full flex items-center justify-center text-text-mid hover:text-text-hi hover:bg-surface-1 cursor-pointer"
          >
            <DotsThree size={24} weight="bold" />
          </button>
        </header>

        {/* Map frame */}
        <div className="px-4 lg:px-0 h-[44dvh] lg:h-auto lg:flex-1">
          <LobbyZonePicker
            zone={session.zone}
            isHost={isHost}
            recenterTarget={recenterTarget}
            onZonePreview={({ lat, lon, r }) => sendZonePreview(lat, lon, r)}
            onZoneCommit={(patch) => handleConfigPatch(patch)}
          />
        </div>
      </div>

      {/* Desktop Right / Mobile Bottom: Sheet + Sticky Footer */}
      <div className="flex-1 flex flex-col lg:w-[40%] lg:h-full lg:border-l lg:border-line bg-bg">
        <div className="flex-1 overflow-y-auto px-5 py-5 flex flex-col gap-6">
          {/* Role selector */}
          <Segmented<PlayerRole>
            ariaLabel="Your role"
            value={myRole}
            onChange={handleRoleChange}
            options={[
              {
                value: "hunter",
                label: "Hunter",
                icon: <Crosshair size={18} weight="fill" />,
                activeClass: "bg-hunter text-hunter-ink",
              },
              {
                value: "runner",
                label: "Runner",
                icon: <PersonSimpleRun size={18} weight="fill" />,
                activeClass: "bg-runner text-runner-ink",
              },
            ]}
          />

          {/* Two-column roster */}
          <section className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-sm font-bold text-hunter">
                <span>Hunters</span>
                <span className="font-mono-num">{hunters.length}</span>
              </div>
              <ul className="list-none p-0 m-0 flex flex-col gap-1.5">
                {hunters.map((p) => (
                  <li
                    key={p.player_id}
                    className="flex items-center gap-2 text-sm text-text-hi py-1"
                  >
                    {p.player_id === session.host_player_id ? (
                      <Crown size={14} weight="fill" className="text-brand shrink-0" />
                    ) : (
                      <span className="w-3.5 shrink-0" />
                    )}
                    <span className="truncate">{p.name}</span>
                    {p.player_id === player.player_id && (
                      <span
                        className="w-2 h-2 rounded-full bg-hunter shrink-0"
                        aria-label="You"
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-sm font-bold text-runner">
                <span>Runners</span>
                <span className="font-mono-num">{runners.length}</span>
              </div>
              <ul className="list-none p-0 m-0 flex flex-col gap-1.5">
                {runners.map((p) => (
                  <li
                    key={p.player_id}
                    className="flex items-center gap-2 text-sm text-text-hi py-1"
                  >
                    {p.player_id === session.host_player_id ? (
                      <Crown size={14} weight="fill" className="text-brand shrink-0" />
                    ) : (
                      <span className="w-3.5 shrink-0" />
                    )}
                    <span className="truncate">{p.name}</span>
                    {p.player_id === player.player_id && (
                      <span
                        className="w-2 h-2 rounded-full bg-runner shrink-0"
                        aria-label="You"
                      />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <hr className="border-0 border-t border-line m-0" />

          {/* Match Settings */}
          <section className="flex flex-col gap-5">
            {isHost ? (
              <div className="flex flex-col gap-2">
                <span className="text-sm text-text-mid">Mode</span>
                <Segmented<CatchMode>
                  ariaLabel="Catch mode"
                  value={session.catch_mode}
                  onChange={(cm) => handleConfigPatch({ catch_mode: cm })}
                  options={[
                    { value: "elimination", label: "Elimination" },
                    { value: "infection", label: "Infection" },
                  ]}
                />
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-sm text-text-mid">Mode</span>
                <span className="text-sm font-semibold text-text-hi">
                  {session.catch_mode === "infection" ? "Infection" : "Elimination"}
                </span>
              </div>
            )}

            <SnapSlider
              label="Hide time"
              values={HIDE_TIMES_SEC}
              value={session.hide_time_sec}
              format={fmtDurationSlider}
              disabled={!isHost}
              onCommit={(v) => handleConfigPatch({ hide_time_sec: v })}
            />

            <SnapSlider
              label="Match"
              values={MATCH_DURATIONS_SEC}
              value={session.duration_sec}
              format={(v) => `${Math.round(v / 60)} min`}
              disabled={!isHost}
              onCommit={(v) => handleConfigPatch({ duration_sec: v })}
            />

            {session.catch_mode === "infection" && (
              <SnapSlider
                label="Infected"
                values={INFECTED_TIMES_SEC}
                value={session.infection_detained_sec}
                format={fmtDurationSlider}
                disabled={!isHost}
                onCommit={(v) => handleConfigPatch({ infection_detained_sec: v })}
              />
            )}
          </section>
        </div>

        {/* Sticky footer */}
        <footer className="p-4 pb-[max(16px,env(safe-area-inset-bottom))] border-t border-line bg-bg">
          {isHost ? (
            <Button
              variant="brand"
              size="lg"
              fullWidth
              disabled={starting}
              onClick={handleStart}
              className="justify-between px-5"
            >
              <span className="flex items-center gap-2">
                {unbalanced && (
                  <Warning size={20} weight="fill" className="text-brand-ink" />
                )}
                <span>{starting ? "Starting" : "Start match"}</span>
              </span>
              <span className="font-mono-num text-sm font-bold opacity-85">
                {hunters.length}H · {runners.length}R
              </span>
            </Button>
          ) : (
            <div className="h-14 rounded-[10px] bg-surface-1 border border-line flex items-center justify-center gap-2 text-sm font-semibold text-text-mid">
              <span>Waiting for host</span>
              <span className="inline-flex gap-1" aria-hidden="true">
                <span className="w-1.5 h-1.5 rounded-full bg-text-mid animate-pulse" />
                <span
                  className="w-1.5 h-1.5 rounded-full bg-text-mid animate-pulse"
                  style={{ animationDelay: "200ms" }}
                />
                <span
                  className="w-1.5 h-1.5 rounded-full bg-text-mid animate-pulse"
                  style={{ animationDelay: "400ms" }}
                />
              </span>
            </div>
          )}
        </footer>
      </div>

      {/* Lobby Menu Sheet */}
      <Sheet open={menuOpen} title="Lobby" onClose={() => setMenuOpen(false)}>
        <div className="flex flex-col gap-3">
          {isHost && (
            <Button
              variant="hazard"
              fullWidth
              onClick={() => {
                setMenuOpen(false);
                setConfirmAction("disband");
              }}
            >
              Disband
            </Button>
          )}
          <Button
            variant="surface"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              setConfirmAction("leave");
            }}
          >
            Leave
          </Button>
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirmAction === "leave"}
        title="Leave lobby?"
        confirmLabel="Leave"
        onConfirm={() => {
          setConfirmAction(null);
          handleLeave();
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction === "disband"}
        title="Disband lobby?"
        confirmLabel="Disband"
        onConfirm={() => {
          setConfirmAction(null);
          handleDisband();
        }}
        onCancel={() => setConfirmAction(null)}
      />
    </main>
  );
}
