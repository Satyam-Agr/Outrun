import { fmtClock } from "../lib/time";
import { useRunsStore } from "../store/store";
import { Button } from "../ui/Button";
import { Monogram } from "../ui/Monogram";

export function ResultsScreen() {
  const player = useRunsStore((s) => s.player);
  const outcome = useRunsStore((s) => s.outcome);
  const eventLog = useRunsStore((s) => s.eventLog);
  const leaveToHome = useRunsStore((s) => s.leaveToHome);

  if (!outcome || outcome.kind !== "match") return null;

  const winner = outcome.winner ?? "none";
  const headline =
    winner === "hunters"
      ? "Hunters win"
      : winner === "runners"
        ? "Runners win"
        : "No winner";

  const gradient =
    winner === "hunters"
      ? "linear-gradient(180deg, rgb(255 95 69 / 0.35) 0%, var(--bg) 100%)"
      : winner === "runners"
        ? "linear-gradient(180deg, rgb(52 224 161 / 0.3) 0%, var(--bg) 100%)"
        : "linear-gradient(180deg, rgb(139 146 163 / 0.25) 0%, var(--bg) 100%)";

  const titleColor =
    winner === "hunters"
      ? "text-hunter"
      : winner === "runners"
        ? "text-runner"
        : "text-text-hi";

  const players = outcome.finalSnapshot?.players ?? [];
  const catchCounts = new Map<string, number>();
  const caughtBy = new Map<string, { actorName: string; elapsedSec: number; mode: string }>();
  const dqSet = new Set<string>();
  const leftSet = new Set<string>();

  for (const ev of eventLog) {
    if (ev.kind === "catch") {
      if (ev.actorId) {
        catchCounts.set(ev.actorId, (catchCounts.get(ev.actorId) ?? 0) + 1);
      }
      caughtBy.set(ev.targetId, {
        actorName: ev.actorName ?? "Hunter",
        elapsedSec: ev.elapsedSec,
        mode: ev.catchMode ?? "elimination",
      });
    } else if (ev.kind === "disqualified") {
      dqSet.add(ev.targetId);
    } else if (ev.kind === "left") {
      leftSet.add(ev.targetId);
    }
  }

  function describeOutcome(playerId: string, role: string, status: string): string {
    const caught = caughtBy.get(playerId);
    if (caught) {
      return caught.mode === "infection" ? "Infected" : "Caught";
    }
    if (dqSet.has(playerId) || status === "disqualified") return "Disq.";
    if (leftSet.has(playerId) || status === "left") return "Left";
    if (role === "hunter") {
      const c = catchCounts.get(playerId) ?? 0;
      return c === 1 ? "1 catch" : `${c} catches`;
    }
    return "Survived";
  }

  const myCatch = player ? caughtBy.get(player.player_id) : undefined;
  const myEntry = player
    ? players.find((p) => p.player_id === player.player_id)
    : undefined;
  const personalLine = myCatch
    ? `Caught by ${myCatch.actorName} · ${fmtClock(myCatch.elapsedSec)}`
    : myEntry
      ? describeOutcome(myEntry.player_id, myEntry.role, myEntry.status)
      : null;

  return (
    <main className="min-h-dvh w-full bg-bg flex flex-col">
      {/* Winner header */}
      <header
        style={{ background: gradient }}
        className="w-full pt-safe px-6 pt-14 pb-8"
      >
        <div className="w-full max-w-[440px] mx-auto">
          <h1 className={`font-display text-[52px] sm:text-[64px] leading-[0.95] m-0 ${titleColor}`}>
            {headline}
          </h1>
          {outcome.reason && (
            <p className="text-base text-text-mid mt-3 m-0">{outcome.reason}</p>
          )}
        </div>
      </header>

      {/* Roster summary */}
      <section className="flex-1 w-full max-w-[440px] mx-auto px-6 py-5 flex flex-col gap-5">
        {personalLine && (
          <div className="p-4 rounded-[12px] bg-surface-1 border border-line flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-text-mid">You</span>
            <span className="font-mono-num text-sm font-semibold text-text-hi">
              {personalLine}
            </span>
          </div>
        )}

        <ul className="list-none p-0 m-0 flex flex-col divide-y divide-line">
          {players.map((p) => {
            const label = describeOutcome(p.player_id, p.role, p.status);
            return (
              <li
                key={p.player_id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Monogram
                    name={p.name}
                    tone={p.role === "hunter" ? "hunter" : "runner"}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-text-hi truncate">
                      {p.name}
                    </div>
                    <div className="text-xs text-text-lo capitalize">
                      {p.role}
                    </div>
                  </div>
                </div>
                <span className="font-mono-num text-sm text-text-mid shrink-0">
                  {label}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <footer className="w-full max-w-[440px] mx-auto px-6 py-5 pb-[max(20px,env(safe-area-inset-bottom))]">
        <Button variant="brand" size="lg" fullWidth onClick={leaveToHome}>
          Home
        </Button>
      </footer>
    </main>
  );
}
