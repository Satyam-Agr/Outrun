import { Eye, EyeSlash } from "@phosphor-icons/react";
import { useState } from "react";

export function RunnerDock({ pin }: { pin: string | null | undefined }) {
  const [revealed, setRevealed] = useState(false);

  if (!pin) return null;

  return (
    <button
      type="button"
      onPointerDown={() => setRevealed(true)}
      onPointerUp={() => setRevealed(false)}
      onPointerLeave={() => setRevealed(false)}
      onPointerCancel={() => setRevealed(false)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") setRevealed(true);
      }}
      onKeyUp={() => setRevealed(false)}
      aria-label={revealed ? `Your PIN is ${pin}` : "Hold to reveal your PIN"}
      className="w-full min-h-[76px] px-5 py-3 rounded-[16px] glass-card flex items-center justify-between select-none touch-none cursor-pointer active:bg-surface-2 transition-colors"
    >
      <div className="flex flex-col items-start gap-0.5">
        <span className="text-xs font-semibold text-text-mid">Your PIN</span>
        <span className="text-xs text-text-lo">
          {revealed ? "Release to hide" : "Hold to reveal"}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <span
          className={`font-mono-num font-bold tracking-[0.2em] ${
            revealed ? "text-[36px] leading-none text-runner" : "text-2xl text-text-hi"
          }`}
        >
          {revealed ? pin : "••••"}
        </span>
        {revealed ? (
          <Eye size={20} weight="fill" className="text-runner" />
        ) : (
          <EyeSlash size={20} weight="bold" className="text-text-mid" />
        )}
      </div>
    </button>
  );
}
