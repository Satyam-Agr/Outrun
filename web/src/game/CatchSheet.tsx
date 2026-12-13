import { CaretLeft, Eye } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { ApiError, gameApi } from "../lib/api";
import type { SessionPlayerView } from "../lib/protocol";
import { Keypad } from "../ui/Keypad";
import { Monogram } from "../ui/Monogram";
import { Sheet } from "../ui/Sheet";

export function CatchSheet({
  open,
  onClose,
  runners,
  sessionId,
  playerToken,
}: {
  open: boolean;
  onClose: () => void;
  runners: SessionPlayerView[];
  sessionId: string;
  playerToken: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  // Reset when closed
  useEffect(() => {
    if (!open) {
      setSelectedId(null);
      setPin("");
      setError(null);
      setSubmitting(false);
    }
  }, [open]);

  // Sort exposed runners first
  const sortedRunners = [...runners].sort((a, b) => {
    const ae = a.runner_vis_state === "COMPROMISED" ? 0 : 1;
    const be = b.runner_vis_state === "COMPROMISED" ? 0 : 1;
    if (ae !== be) return ae - be;
    return a.name.localeCompare(b.name);
  });

  const target = sortedRunners.find((r) => r.player_id === selectedId) ?? null;

  async function submitPin(nextPin: string) {
    if (!target || nextPin.length !== 4 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await gameApi.catchPlayer(playerToken, sessionId, target.player_id, nextPin);
      onClose();
    } catch (err) {
      setPin("");
      setShakeKey((k) => k + 1);
      if (err instanceof ApiError && (err.status === 403 || err.status === 409)) {
        setError("Can't catch now");
      } else {
        setError("Wrong PIN");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleDigit(d: string) {
    if (submitting || pin.length >= 4) return;
    setError(null);
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      void submitPin(next);
    }
  }

  return (
    <Sheet open={open} title={target ? target.name : "Catch"} onClose={onClose}>
      {!target ? (
        <div className="flex flex-col gap-2">
          {sortedRunners.length === 0 ? (
            <p className="text-sm text-text-lo py-4 text-center m-0">
              No active runners
            </p>
          ) : (
            sortedRunners.map((r) => {
              const isExposed = r.runner_vis_state === "COMPROMISED";
              return (
                <button
                  key={r.player_id}
                  type="button"
                  onClick={() => setSelectedId(r.player_id)}
                  className="w-full min-h-14 px-4 py-3 rounded-[12px] bg-surface-2 border border-line hover:bg-surface-3 active:scale-[0.99] transition-transform flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Monogram name={r.name} tone="runner" size="sm" />
                    <span className="font-semibold text-base text-text-hi truncate">
                      {r.name}
                    </span>
                  </div>
                  {isExposed && (
                    <span className="flex items-center gap-1.5 text-xs font-bold text-hunter shrink-0">
                      <Eye size={16} weight="fill" />
                      Exposed
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setPin("");
              setError(null);
            }}
            className="self-start flex items-center gap-1 text-sm font-semibold text-text-mid hover:text-text-hi cursor-pointer"
          >
            <CaretLeft size={16} weight="bold" />
            <span>Change runner</span>
          </button>

          {/* 4 mono PIN boxes */}
          <div
            key={shakeKey}
            className={`grid grid-cols-4 gap-3 ${shakeKey > 0 && error ? "animate-pin-shake" : ""}`}
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`h-16 rounded-[12px] bg-surface-2 border flex items-center justify-center font-mono-num text-3xl font-bold ${
                  error
                    ? "border-hazard text-hazard"
                    : pin.length === idx
                      ? "border-hunter text-text-hi"
                      : "border-line text-text-hi"
                }`}
              >
                {pin[idx] ?? ""}
              </div>
            ))}
          </div>

          <div className="min-h-5 text-center">
            {error && (
              <span role="alert" className="text-sm font-semibold text-hazard">
                {error}
              </span>
            )}
          </div>

          <Keypad
            disabled={submitting}
            onDigit={handleDigit}
            onBackspace={() => setPin((p) => p.slice(0, -1))}
            onClear={() => {
              setPin("");
              setError(null);
            }}
          />
        </div>
      )}
    </Sheet>
  );
}
