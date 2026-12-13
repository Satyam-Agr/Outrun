import {
  ArrowClockwise,
  CaretRight,
  DotsThree,
  PlusCircle,
  SignOut,
  TerminalWindow,
  Users,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { gameApi } from "../lib/api";
import type { OpenSessionSummary } from "../lib/protocol";
import { useRunsStore } from "../store/store";
import { Button } from "../ui/Button";
import { CodeBoxes } from "../ui/CodeBoxes";
import { Monogram } from "../ui/Monogram";
import { Sheet } from "../ui/Sheet";

export function HomeScreen() {
  const player = useRunsStore((s) => s.player);
  const setIntent = useRunsStore((s) => s.setIntent);
  const signOut = useRunsStore((s) => s.signOut);

  const [code, setCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get("code") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  });
  const [lobbies, setLobbies] = useState<OpenSessionSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const fetchLobbies = useCallback(async () => {
    setRefreshing(true);
    try {
      const { sessions } = await gameApi.listSessions();
      setLobbies(sessions.filter((s) => s.state === "WAITING_LOBBY"));
    } catch {
      // Silent retry on next poll
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchLobbies();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchLobbies();
      }
    }, 5000);
    return () => clearInterval(id);
  }, [fetchLobbies]);

  function handleJoin(targetCode: string) {
    const cleaned = targetCode.trim().toUpperCase();
    if (cleaned.length < 4) return;
    setIntent({ mode: "join", sessionId: cleaned });
  }

  return (
    <main className="min-h-dvh w-full bg-bg pt-safe pb-safe">
      <div className="w-full max-w-[440px] mx-auto px-5 py-5 flex flex-col gap-6">
        {/* Top bar */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Monogram name={player?.name ?? "?"} tone="brand" />
            <span className="font-display text-lg text-text-hi truncate">
              {player?.name}
            </span>
          </div>
          <button
            type="button"
            aria-label="Menu"
            onClick={() => setMenuOpen(true)}
            className="w-12 h-12 rounded-full flex items-center justify-center text-text-mid hover:text-text-hi hover:bg-surface-1 cursor-pointer"
          >
            <DotsThree size={24} weight="bold" />
          </button>
        </header>

        {/* Host a game tile */}
        <button
          type="button"
          onClick={() => setIntent({ mode: "create" })}
          className="w-full h-[88px] px-5 rounded-[16px] bg-brand text-brand-ink flex items-center justify-between active:scale-[0.98] transition-transform cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <PlusCircle size={28} weight="fill" />
            <span className="font-display text-2xl">Host a game</span>
          </div>
          <CaretRight size={22} weight="bold" />
        </button>

        {/* Join by code */}
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-base text-text-hi m-0">Join</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleJoin(code);
            }}
            className="flex flex-col gap-3"
          >
            <CodeBoxes
              value={code}
              onChange={setCode}
              onComplete={(full) => setCode(full)}
            />
            <Button
              type="submit"
              variant="surface"
              size="lg"
              fullWidth
              disabled={code.length < 4}
            >
              Join
            </Button>
          </form>
        </section>

        {/* Open lobbies */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base text-text-hi m-0">
              Open lobbies
            </h2>
            <button
              type="button"
              aria-label="Refresh lobbies"
              onClick={fetchLobbies}
              className="w-10 h-10 rounded-full flex items-center justify-center text-text-mid hover:text-text-hi hover:bg-surface-1 cursor-pointer"
            >
              <ArrowClockwise
                size={18}
                weight="bold"
                className={refreshing ? "animate-spin" : ""}
              />
            </button>
          </div>

          {lobbies.length === 0 ? (
            <p className="text-sm text-text-lo py-4 m-0">No open lobbies</p>
          ) : (
            <ul className="list-none p-0 m-0 flex flex-col gap-2">
              {lobbies.map((sess) => {
                const host = sess.players.find(
                  (p) => p.player_id === sess.host_player_id,
                );
                const modeLabel =
                  sess.catch_mode === "infection" ? "Infection" : "Elimination";
                return (
                  <li key={sess.session_id}>
                    <button
                      type="button"
                      onClick={() => handleJoin(sess.session_id)}
                      className="w-full min-h-14 px-4 py-3 rounded-[12px] bg-surface-1 border border-line hover:bg-surface-2 active:scale-[0.99] transition-transform flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono-num text-sm font-bold text-text-hi">
                          {sess.session_id}
                        </span>
                        <span className="text-sm text-text-mid truncate">
                          {host?.name ?? "Host"}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-sm text-text-mid">
                        <span className="inline-flex items-center gap-1 font-mono-num">
                          <Users size={15} weight="bold" />
                          {sess.players.length}
                        </span>
                        <span>{modeLabel}</span>
                        <CaretRight size={16} weight="bold" className="text-text-lo" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <Sheet open={menuOpen} title="Account" onClose={() => setMenuOpen(false)}>
        <div className="flex flex-col gap-2">
          <a
            href="/dashboard/"
            className="min-h-12 px-4 rounded-[10px] bg-surface-2 text-text-hi font-semibold text-sm flex items-center gap-3 no-underline hover:bg-surface-3"
          >
            <TerminalWindow size={20} weight="bold" />
            <span>Dev dashboard</span>
          </a>
          <Button
            variant="hazard"
            fullWidth
            onClick={() => {
              setMenuOpen(false);
              signOut();
            }}
          >
            <SignOut size={20} weight="bold" />
            <span>Sign out</span>
          </Button>
        </div>
      </Sheet>
    </main>
  );
}
