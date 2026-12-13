import {
  CircleDashed,
  Crosshair,
  DiceFive,
  Eye,
  Key,
  PersonSimpleRun,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { gameApi } from "../lib/api";
import { randomCallsign } from "../lib/callsigns";
import { RunsMap } from "../map/RunsMap";
import { useRunsStore } from "../store/store";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";

const HOW_TO_PLAY = [
  {
    icon: PersonSimpleRun,
    color: "text-runner",
    text: "Runners hide inside the zone",
  },
  {
    icon: CircleDashed,
    color: "text-runner",
    text: "Hunters see a 20 m circle",
  },
  {
    icon: Eye,
    color: "text-hunter",
    text: "Leave your circle and you're exposed",
  },
  {
    icon: Key,
    color: "text-brand",
    text: "Hunter enters your PIN to catch you",
  },
];

export function LandingScreen() {
  const setPlayer = useRunsStore((s) => s.setPlayer);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const mapRef = useRef<MapRef | null>(null);

  // Slow ambient map drift on landing background
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const map = mapRef.current?.getMap();
      if (map) {
        map.panBy([dt * 2, dt * 1.1], { animate: false });
      }
      rafId = requestAnimationFrame(tick);
    };
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!mq.matches) {
      rafId = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(rafId);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await gameApi.createPlayer(trimmed);
      setPlayer({
        player_id: created.player_id,
        player_token: created.player_token,
        name: created.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="relative min-h-dvh w-full overflow-hidden flex flex-col justify-between bg-bg">
      {/* Drifting live map background */}
      <div className="absolute inset-0 pointer-events-none opacity-80">
        <RunsMap
          mapRef={mapRef}
          initialViewState={{
            longitude: 85.8189,
            latitude: 20.3555,
            zoom: 15,
          }}
          interactive={false}
        />
        {/* Ambient decorative runner dots + flare ripple */}
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <span
            className="absolute w-3 h-3 rounded-full bg-runner"
            style={{ top: "24%", left: "26%", boxShadow: "0 0 14px var(--runner)" }}
          />
          <span
            className="absolute w-3 h-3 rounded-full bg-runner"
            style={{ top: "38%", left: "72%", boxShadow: "0 0 14px var(--runner)" }}
          />
          <span
            className="absolute w-3 h-3 rounded-full bg-runner"
            style={{ top: "62%", left: "18%", boxShadow: "0 0 14px var(--runner)" }}
          />
          <span
            className="absolute w-16 h-16 rounded-full border-2 border-hunter animate-pulse-halo"
            style={{ top: "30%", left: "58%" }}
          />
          <span
            className="absolute w-3.5 h-3.5 rounded-full bg-hunter"
            style={{ top: "calc(30% + 25px)", left: "calc(58% + 25px)" }}
          />
        </div>
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgb(22 26 34 / 0.35) 0%, rgb(22 26 34 / 0.72) 55%, var(--bg) 92%)",
          }}
        />
      </div>

      {/* Foreground */}
      <div className="relative z-10 w-full max-w-[440px] mx-auto px-6 pt-safe pb-safe flex-1 flex flex-col justify-between py-10">
        <div className="pt-12">
          <h1 className="font-display text-[76px] sm:text-[96px] leading-[0.88] text-text-hi m-0 tracking-[-0.03em]">
            RUNS
          </h1>
          <p className="text-xl text-text-mid mt-3 m-0 font-medium">
            Hide. Seek. Survive.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 pb-4">
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={32}
              required
              autoComplete="nickname"
              placeholder="Callsign"
              aria-label="Callsign"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="flex-1 h-14 px-4 rounded-[8px] bg-surface-2 text-text-hi placeholder:text-text-lo border border-line text-base font-medium focus:outline-none focus:border-brand"
            />
            <button
              type="button"
              onClick={() => setName(randomCallsign())}
              aria-label="Random callsign"
              className="w-14 h-14 rounded-[8px] bg-surface-2 border border-line text-text-hi flex items-center justify-center hover:bg-surface-3 active:scale-[0.97] transition-transform cursor-pointer shrink-0"
            >
              <DiceFive size={24} weight="bold" />
            </button>
          </div>

          {error && (
            <p role="alert" className="text-sm text-hazard m-0">
              {error}
            </p>
          )}

          <Button
            type="submit"
            variant="brand"
            size="lg"
            fullWidth
            disabled={submitting || !name.trim()}
          >
            {submitting ? "Starting" : "Play"}
          </Button>

          <button
            type="button"
            onClick={() => setHowOpen(true)}
            className="h-12 text-sm font-semibold text-text-mid hover:text-text-hi cursor-pointer"
          >
            How to play
          </button>
        </form>
      </div>

      <Sheet open={howOpen} title="How to play" onClose={() => setHowOpen(false)}>
        <div className="flex flex-col gap-3">
          {HOW_TO_PLAY.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.text}
                className="flex items-center gap-4 p-4 rounded-[12px] bg-surface-2 border border-line"
              >
                <Icon size={24} weight="fill" className={`shrink-0 ${item.color}`} />
                <span className="text-base font-medium text-text-hi">
                  {item.text}
                </span>
              </div>
            );
          })}
          <div className="flex items-center gap-4 p-4 rounded-[12px] bg-surface-2 border border-line">
            <Crosshair size={24} weight="fill" className="shrink-0 text-caution" />
            <span className="text-base font-medium text-text-hi">
              Stay inside the play zone
            </span>
          </div>
        </div>
      </Sheet>
    </main>
  );
}
