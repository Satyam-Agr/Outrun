import { getInitials } from "../map/pinModels";

export type MonogramTone = "neutral" | "brand" | "hunter" | "runner" | "spectator" | "detained";

const TONE_MAP: Record<MonogramTone, string> = {
  neutral: "bg-surface-2 text-text-hi border border-line",
  brand: "bg-brand text-brand-ink",
  hunter: "bg-hunter text-hunter-ink",
  runner: "bg-runner text-runner-ink",
  spectator: "bg-spectator text-spectator-ink",
  detained: "bg-detained-soft text-detained border border-detained/40",
};

export function Monogram({
  name,
  tone = "neutral",
  size = "md",
}: {
  name: string;
  tone?: MonogramTone;
  size?: "sm" | "md";
}) {
  const initial = getInitials(name);
  const dims = size === "sm" ? "w-7 h-7 text-[11px]" : "w-9 h-9 text-xs";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center rounded-full font-display shrink-0 ${dims} ${TONE_MAP[tone]}`}
    >
      {initial}
    </span>
  );
}
