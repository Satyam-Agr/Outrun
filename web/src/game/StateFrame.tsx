import { useEffect, useRef, useState } from "react";
import type { Frame, Team } from "../store/derive";

const WIPE_COLORS: Record<Frame, string> = {
  detained: "var(--detained)",
  infected: "var(--hunter)",
  red: "var(--hazard)",
  exposed: "var(--hunter)",
  yellow: "var(--caution)",
  sampling: "var(--caution)",
  cold: "var(--cold)",
  spectator: "var(--spectator)",
  team: "var(--runner)",
};

export function StateFrame({
  frame,
  team,
  infectionProgress = 0,
}: {
  frame: Frame;
  team: Team;
  infectionProgress?: number;
}) {
  const prevFrameRef = useRef<Frame>(frame);
  const [wipeKey, setWipeKey] = useState(0);
  const [wipeColor, setWipeColor] = useState<string | null>(null);

  useEffect(() => {
    if (prevFrameRef.current !== frame) {
      prevFrameRef.current = frame;
      const color =
        frame === "team"
          ? team === "hunter"
            ? "var(--hunter)"
            : "var(--runner)"
          : WIPE_COLORS[frame];
      setWipeColor(color);
      setWipeKey((k) => k + 1);
      const id = setTimeout(() => setWipeColor(null), 450);
      return () => clearTimeout(id);
    }
  }, [frame, team]);

  const infectedStyle =
    frame === "infected"
      ? {
          boxShadow: `inset 0 0 0 ${3 + Math.round(infectionProgress * 4)}px color-mix(in srgb, var(--hunter) ${Math.round(infectionProgress * 100)}%, var(--detained)), inset 0 0 ${Math.round(infectionProgress * 42)}px rgb(255 95 69 / ${(infectionProgress * 0.45).toFixed(2)})`,
        }
      : undefined;

  return (
    <>
      <div
        className="state-frame"
        style={infectedStyle}
        aria-hidden="true"
      />
      {wipeColor && (
        <div
          key={wipeKey}
          className="state-wipe"
          style={{
            background: `linear-gradient(180deg, ${wipeColor} 0%, transparent 100%)`,
          }}
          aria-hidden="true"
        />
      )}
    </>
  );
}
