import {
  Check,
  Gear,
  LockSimple,
  MapPin,
  MapPinSimpleArea,
  X,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { GpsProgress } from "../gps/GpsSource";
import { loadWebTracker } from "../gps/webTrackerSource";
import { gameApi } from "../lib/api";
import { connectSessionSocket } from "../net/socket";
import { useRunsStore } from "../store/store";
import { Button } from "../ui/Button";

export function GpsCheckScreen() {
  const player = useRunsStore((s) => s.player);
  const intent = useRunsStore((s) => s.intent);
  const setIntent = useRunsStore((s) => s.setIntent);
  const setSession = useRunsStore((s) => s.setSession);
  const setErrorBanner = useRunsStore((s) => s.setErrorBanner);

  const [progress, setProgress] = useState<GpsProgress>({
    phase: "prompting",
    attempt: 1,
  });
  const [runKey, setRunKey] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!player || !intent) return;
    let cancelled = false;
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    async function run() {
      // Check permission status upfront if supported
      try {
        if ("permissions" in navigator) {
          const perm = await navigator.permissions.query({
            name: "geolocation" as PermissionName,
          });
          if (!cancelled && perm.state === "denied") {
            setProgress({ phase: "denied", attempt: 1, error_code: 1 });
            return;
          }
        }
      } catch {
        // Ignore unsupported Permissions API
      }

      const tracker = await loadWebTracker();
      if (cancelled) return;

      try {
        await tracker.verifyTestFix(player!.player_token, ctrl.signal, (p) => {
          if (cancelled) return;
          setProgress(p);
          if (p.phase === "denied") {
            ctrl.abort();
          }
        });
        if (cancelled) return;

        setProgress((prev) => ({ ...prev, phase: "verified" }));
        await new Promise((r) => setTimeout(r, 600));
        if (cancelled) return;

        const res =
          intent!.mode === "create"
            ? await gameApi.createSession(player!.player_token)
            : await gameApi.joinSession(player!.player_token, intent!.sessionId!);
        if (cancelled) return;

        setSession(res.session);
        setIntent(null);
        connectSessionSocket(res.session.session_id, player!.player_token);
      } catch (err) {
        if (cancelled) return;
        if (ctrl.signal.aborted) return;
        const msg = err instanceof Error ? err.message : "Could not enter lobby";
        setErrorBanner(msg);
        setIntent(null);
      }
    }

    run();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [player, intent, runKey, setIntent, setSession, setErrorBanner]);

  function handleCancel() {
    abortRef.current?.abort();
    setIntent(null);
  }

  const isDenied = progress.phase === "denied";
  const isVerified = progress.phase === "verified";
  const isVerifying = progress.phase === "verifying";
  const isSweeping =
    progress.phase === "acquiring" ||
    progress.phase === "retry" ||
    progress.phase === "verifying";

  const headline = isDenied
    ? "Location blocked"
    : isVerified
      ? "Locked"
      : isVerifying
        ? "Locking"
        : progress.phase === "prompting"
          ? "Allow location"
          : "Finding you";

  return (
    <main className="min-h-dvh w-full bg-bg pt-safe pb-safe flex flex-col">
      <div className="w-full max-w-[440px] mx-auto px-5 py-5 flex-1 flex flex-col">
        <div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Cancel"
            className="w-12 h-12 rounded-full flex items-center justify-center text-text-mid hover:text-text-hi hover:bg-surface-1 cursor-pointer"
          >
            <X size={24} weight="bold" />
          </button>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-8 pb-12">
          {/* Radar visualization */}
          <div className="relative w-56 h-56 flex items-center justify-center">
            <div
              className={`absolute inset-0 rounded-full border transition-all duration-500 ${
                isVerified
                  ? "scale-0 opacity-0 border-brand"
                  : isDenied
                    ? "border-line/50"
                    : "border-line"
              }`}
            />
            <div
              className={`absolute inset-8 rounded-full border transition-all duration-500 ${
                isVerified
                  ? "scale-0 opacity-0 border-brand"
                  : isDenied
                    ? "border-line/50"
                    : "border-line"
              }`}
            />
            <div
              className={`absolute inset-16 rounded-full border transition-all duration-500 ${
                isVerified
                  ? "scale-0 opacity-0 border-brand"
                  : isDenied
                    ? "border-line/50"
                    : "border-line"
              }`}
            />

            {isSweeping && !isVerified && !isDenied && (
              <div
                aria-hidden="true"
                className={`absolute inset-0 rounded-full ${
                  isVerifying ? "animate-radar-sweep-fast" : "animate-radar-sweep"
                }`}
                style={{
                  background:
                    "conic-gradient(from 0deg, rgb(198 244 50 / 0.18) 0deg, rgb(198 244 50 / 0) 90deg, transparent 360deg)",
                }}
              />
            )}

            {/* Center glyph */}
            <div
              className={`relative z-10 rounded-full flex items-center justify-center transition-all duration-400 ${
                isVerified
                  ? "w-14 h-14 bg-brand text-brand-ink"
                  : isDenied
                    ? "w-14 h-14 bg-caution-soft text-caution"
                    : "w-14 h-14 bg-surface-1 border border-line text-brand"
              }`}
            >
              {isVerified ? (
                <Check size={28} weight="bold" />
              ) : isDenied ? (
                <MapPinSimpleArea size={28} weight="fill" />
              ) : (
                <MapPin size={28} weight="fill" />
              )}
            </div>
          </div>

          <div className="flex flex-col items-center gap-2 text-center">
            <h1 className="font-display text-3xl text-text-hi m-0">
              {headline}
            </h1>

            {isVerifying && progress.accuracy_m != null && (
              <span className="font-mono-num text-sm text-brand">
                ±{Math.round(progress.accuracy_m)} m
              </span>
            )}

            {!isDenied && !isVerified && progress.attempt > 1 && (
              <span className="font-mono-num text-xs text-text-mid">
                #{progress.attempt}
              </span>
            )}

            {!isDenied && !isVerified && progress.attempt >= 3 && (
              <p className="text-sm text-text-mid m-0 mt-1">
                Clear sky helps
              </p>
            )}
          </div>

          {isDenied && (
            <div className="w-full flex flex-col gap-3 mt-2">
              <div className="flex items-center gap-3 p-3.5 rounded-[12px] bg-surface-1 border border-line text-sm text-text-hi">
                <LockSimple size={18} weight="bold" className="text-caution shrink-0" />
                <span>Lock icon in address bar</span>
              </div>
              <div className="flex items-center gap-3 p-3.5 rounded-[12px] bg-surface-1 border border-line text-sm text-text-hi">
                <Gear size={18} weight="bold" className="text-caution shrink-0" />
                <span>Permissions</span>
              </div>
              <div className="flex items-center gap-3 p-3.5 rounded-[12px] bg-surface-1 border border-line text-sm text-text-hi">
                <MapPin size={18} weight="fill" className="text-brand shrink-0" />
                <span>Location: Allow</span>
              </div>
              <Button
                variant="brand"
                size="lg"
                fullWidth
                className="mt-2"
                onClick={() => {
                  setProgress({ phase: "prompting", attempt: 1 });
                  setRunKey((k) => k + 1);
                }}
              >
                Try again
              </Button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
