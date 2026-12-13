import { useState, useEffect } from "react";

export interface SnapSliderProps {
  label: string;
  values: readonly number[];
  value: number;
  format: (v: number) => string;
  onCommit: (v: number) => void;
  disabled?: boolean;
}

function closestIndex(values: readonly number[], target: number): number {
  let best = 0;
  let bestDiff = Math.abs(values[0] - target);
  for (let i = 1; i < values.length; i++) {
    const diff = Math.abs(values[i] - target);
    if (diff < bestDiff) {
      best = i;
      bestDiff = diff;
    }
  }
  return best;
}

export function SnapSlider({
  label,
  values,
  value,
  format,
  onCommit,
  disabled = false,
}: SnapSliderProps) {
  const [draftIndex, setDraftIndex] = useState(() => closestIndex(values, value));

  useEffect(() => {
    setDraftIndex(closestIndex(values, value));
  }, [value, values]);

  const currentVal = values[draftIndex] ?? value;

  function commit(idx: number) {
    const next = values[idx];
    if (next !== undefined && next !== value) {
      onCommit(next);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm text-text-mid">{label}</span>
        <span className="font-mono-num text-sm font-semibold text-text-hi">
          {format(currentVal)}
        </span>
      </div>
      {!disabled && (
        <input
          type="range"
          aria-label={label}
          min={0}
          max={values.length - 1}
          step={1}
          value={draftIndex}
          onChange={(e) => setDraftIndex(Number(e.target.value))}
          onPointerUp={() => commit(draftIndex)}
          onKeyUp={() => commit(draftIndex)}
          onBlur={() => commit(draftIndex)}
          className="w-full h-2 accent-brand bg-surface-2 rounded-full cursor-pointer"
        />
      )}
    </div>
  );
}
