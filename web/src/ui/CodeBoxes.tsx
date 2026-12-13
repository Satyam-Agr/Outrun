import { useRef } from "react";

export interface CodeBoxesProps {
  value: string;
  length?: number;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
}

export function CodeBoxes({
  value,
  length = 6,
  onChange,
  onComplete,
}: CodeBoxesProps) {
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const clean = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, length);

  function updateAt(index: number, raw: string) {
    const pasted = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!pasted) {
      const chars = clean.split("");
      chars[index] = "";
      onChange(chars.join(""));
      return;
    }

    if (pasted.length > 1) {
      const merged = (clean.slice(0, index) + pasted).slice(0, length);
      onChange(merged);
      const focusIdx = Math.min(length - 1, merged.length);
      inputsRef.current[focusIdx]?.focus();
      if (merged.length === length) onComplete?.(merged);
      return;
    }

    const chars = Array.from({ length }, (_, i) => clean[i] ?? "");
    chars[index] = pasted[0];
    const next = chars.join("").trimEnd();
    onChange(next);

    if (index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
    if (next.length === length) {
      onComplete?.(next);
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      if (clean[index]) {
        const chars = Array.from({ length }, (_, i) => clean[i] ?? "");
        chars[index] = "";
        onChange(chars.join(""));
      } else if (index > 0) {
        inputsRef.current[index - 1]?.focus();
        const chars = Array.from({ length }, (_, i) => clean[i] ?? "");
        chars[index - 1] = "";
        onChange(chars.join(""));
      }
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  return (
    <div className="grid grid-cols-6 gap-2 flex-1">
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            inputsRef.current[i] = el;
          }}
          type="text"
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={length}
          aria-label={`Code character ${i + 1}`}
          value={clean[i] ?? ""}
          onChange={(e) => updateAt(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
          className="h-13 w-full text-center font-mono-num text-lg font-bold uppercase bg-surface-2 text-text-hi border border-line rounded-[8px] focus:outline-none focus:border-brand"
        />
      ))}
    </div>
  );
}
