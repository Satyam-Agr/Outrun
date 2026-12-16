import {
  Binoculars,
  CircleDashed,
  CircleNotch,
  Eye,
  LockSimple,
  Snowflake,
  WifiSlash,
} from "@phosphor-icons/react";
import type { SessionPlayerView } from "../lib/protocol";
import { Monogram } from "../ui/Monogram";
import { Sheet } from "../ui/Sheet";

function PlayerStateGlyph({ player }: { player: SessionPlayerView }) {
  if (player.status === "disconnected") {
    return <WifiSlash size={16} weight="bold" className="text-detained" />;
  }
  if (player.status === "detained") {
    return <LockSimple size={16} weight="fill" className="text-detained" />;
  }
  if (player.status === "spectator") {
    return <Binoculars size={16} weight="fill" className="text-spectator" />;
  }
  if (player.role === "runner") {
    if (player.runner_vis_state === "COMPROMISED") {
      return <Eye size={16} weight="fill" className="text-hunter" />;
    }
    if (player.runner_vis_state === "COLD") {
      return <Snowflake size={16} weight="fill" className="text-cold" />;
    }
    if (player.runner_vis_state === "SAMPLING") {
      return <CircleNotch size={16} weight="bold" className="text-caution animate-spin" />;
    }
    if (player.runner_vis_state === "IN_CIRCLE") {
      return <CircleDashed size={16} weight="bold" className="text-runner" />;
    }
  }
  return null;
}

export function RosterSheet({
  open,
  onClose,
  players,
  myId,
  onFocusPlayer,
}: {
  open: boolean;
  onClose: () => void;
  players: SessionPlayerView[];
  myId: string | null;
  onFocusPlayer: (player: SessionPlayerView) => void;
}) {
  const hunters = players.filter(
    (p) => p.role === "hunter" && (p.status === "active" || p.status === "disconnected"),
  );
  const runners = players.filter(
    (p) => p.role === "runner" && (p.status === "active" || p.status === "disconnected"),
  );
  const out = players.filter(
    (p) => p.status === "detained" || p.status === "spectator" || p.status === "disqualified",
  );

  function renderGroup(
    title: string,
    colorClass: string,
    list: SessionPlayerView[],
    tone: "hunter" | "runner" | "detained",
  ) {
    if (list.length === 0) return null;
    return (
      <section className="flex flex-col gap-2">
        <div className={`flex items-center justify-between text-xs font-bold uppercase tracking-wider ${colorClass}`}>
          <span>{title}</span>
          <span className="font-mono-num">{list.length}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          {list.map((p) => {
            const hasLoc =
              (p.lat != null && p.lon != null) ||
              (p.caught_lat != null && p.caught_lon != null) ||
              (p.circle_lat != null && p.circle_lon != null) ||
              (p.last_known_lat != null && p.last_known_lon != null);
            return (
              <button
                key={p.player_id}
                type="button"
                disabled={!hasLoc}
                onClick={() => {
                  onFocusPlayer(p);
                  onClose();
                }}
                className="w-full min-h-12 px-3 py-2 rounded-[10px] bg-surface-2 border border-line flex items-center justify-between gap-3 text-left hover:bg-surface-3 disabled:opacity-65 cursor-pointer disabled:cursor-default"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Monogram
                    name={p.name}
                    tone={p.status === "spectator" ? "spectator" : tone}
                    size="sm"
                  />
                  <span className="text-sm font-semibold text-text-hi truncate">
                    {p.name}
                    {p.player_id === myId ? " (you)" : ""}
                  </span>
                </div>
                <PlayerStateGlyph player={p} />
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <Sheet open={open} title="Roster" onClose={onClose}>
      <div className="flex flex-col gap-5">
        {renderGroup("Hunters", "text-hunter", hunters, "hunter")}
        {renderGroup("Runners", "text-runner", runners, "runner")}
        {renderGroup("Out", "text-detained", out, "detained")}
      </div>
    </Sheet>
  );
}
