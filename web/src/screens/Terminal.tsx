import { WarningOctagon } from "@phosphor-icons/react";
import { useRunsStore } from "../store/store";
import { Button } from "../ui/Button";

export function TerminalScreen() {
  const outcome = useRunsStore((s) => s.outcome);
  const leaveToHome = useRunsStore((s) => s.leaveToHome);

  if (!outcome || outcome.kind === "match") return null;

  const isDq = outcome.kind === "disqualified";
  const headline = isDq
    ? "Disqualified"
    : outcome.kind === "closed"
      ? "Lobby closed"
      : "Removed from match";
  const detail = isDq
    ? "Out of zone for 30 s"
    : outcome.reason || "";

  return (
    <main className="min-h-dvh w-full bg-bg flex flex-col justify-between">
      {isDq ? (
        <div className="stripe-hazard pt-safe h-24 w-full flex items-center justify-center">
          <div className="bg-bg/90 p-3 rounded-full text-hazard">
            <WarningOctagon size={32} weight="fill" />
          </div>
        </div>
      ) : (
        <div className="pt-safe h-16 w-full bg-surface-1 border-b border-line" />
      )}

      <div className="w-full max-w-[440px] mx-auto px-6 flex flex-col items-center text-center gap-3">
        <h1
          className={`font-display text-4xl m-0 ${
            isDq ? "text-hazard" : "text-text-hi"
          }`}
        >
          {headline}
        </h1>
        {detail && <p className="text-base text-text-mid m-0">{detail}</p>}
      </div>

      <footer className="w-full max-w-[440px] mx-auto px-6 py-6 pb-[max(24px,env(safe-area-inset-bottom))]">
        <Button variant="surface" size="lg" fullWidth onClick={leaveToHome}>
          Home
        </Button>
      </footer>
    </main>
  );
}
