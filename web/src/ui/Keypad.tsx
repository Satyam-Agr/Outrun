import { Backspace } from "@phosphor-icons/react";

export interface KeypadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  disabled?: boolean;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "B"] as const;

export function Keypad({
  onDigit,
  onBackspace,
  onClear,
  disabled = false,
}: KeypadProps) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {KEYS.map((k) => {
        if (k === "C") {
          return (
            <button
              key={k}
              type="button"
              disabled={disabled}
              onClick={onClear}
              className="h-14 rounded-[10px] bg-surface-2 text-text-mid font-semibold text-sm hover:bg-surface-3 active:scale-[0.97] transition-transform cursor-pointer disabled:opacity-40"
            >
              Clear
            </button>
          );
        }
        if (k === "B") {
          return (
            <button
              key={k}
              type="button"
              aria-label="Backspace"
              disabled={disabled}
              onClick={onBackspace}
              className="h-14 rounded-[10px] bg-surface-2 text-text-hi flex items-center justify-center hover:bg-surface-3 active:scale-[0.97] transition-transform cursor-pointer disabled:opacity-40"
            >
              <Backspace size={22} weight="bold" />
            </button>
          );
        }
        return (
          <button
            key={k}
            type="button"
            disabled={disabled}
            onClick={() => onDigit(k)}
            className="h-14 rounded-[10px] bg-surface-2 text-text-hi font-mono-num text-2xl font-bold hover:bg-surface-3 active:scale-[0.97] transition-transform cursor-pointer disabled:opacity-40"
          >
            {k}
          </button>
        );
      })}
    </div>
  );
}
