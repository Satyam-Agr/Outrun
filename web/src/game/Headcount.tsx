import { Crosshair, PersonSimpleRun } from "@phosphor-icons/react";

export function Headcount({
  hunters,
  runners,
  onClick,
}: {
  hunters: number;
  runners: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Roster: ${hunters} hunters, ${runners} runners`}
      className="glass-card h-11 px-3 rounded-[12px] flex items-center gap-3 hover:bg-surface-2 active:scale-95 transition-transform cursor-pointer"
    >
      <span className="flex items-center gap-1 text-hunter font-mono-num text-sm font-bold">
        <Crosshair size={15} weight="fill" />
        {hunters}
      </span>
      <span className="flex items-center gap-1 text-runner font-mono-num text-sm font-bold">
        <PersonSimpleRun size={15} weight="fill" />
        {runners}
      </span>
    </button>
  );
}
