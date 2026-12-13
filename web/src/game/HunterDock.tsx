import { Crosshair, LockSimple } from "@phosphor-icons/react";
import { fmtClock } from "../lib/time";
import { Button } from "../ui/Button";

export function HunterDock({
  isHiding,
  hideEndsAtMs,
  nowMs,
  disabled,
  onOpenCatch,
}: {
  isHiding: boolean;
  hideEndsAtMs: number | null;
  nowMs: number;
  disabled?: boolean;
  onOpenCatch: () => void;
}) {
  if (isHiding) {
    const remSec = hideEndsAtMs
      ? Math.max(0, Math.ceil((hideEndsAtMs - nowMs) / 1000))
      : 0;
    return (
      <Button
        variant="surface"
        size="action"
        fullWidth
        disabled
        className="opacity-70"
      >
        <LockSimple size={22} weight="fill" />
        <span className="font-mono-num">{fmtClock(remSec)}</span>
      </Button>
    );
  }

  return (
    <Button
      variant="hunter"
      size="action"
      fullWidth
      disabled={disabled}
      onClick={onOpenCatch}
    >
      <Crosshair size={24} weight="fill" />
      <span>Catch</span>
    </Button>
  );
}
