import {
  Path,
  SignOut,
  StopCircle,
  Users,
  Vibrate,
} from "@phosphor-icons/react";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";

export function MenuSheet({
  open,
  onClose,
  isHost,
  trails,
  haptics,
  onToggleTrails,
  onToggleHaptics,
  onOpenRoster,
  onRequestLeave,
  onRequestEnd,
}: {
  open: boolean;
  onClose: () => void;
  isHost: boolean;
  trails: boolean;
  haptics: boolean;
  onToggleTrails: () => void;
  onToggleHaptics: () => void;
  onOpenRoster: () => void;
  onRequestLeave: () => void;
  onRequestEnd: () => void;
}) {
  return (
    <Sheet open={open} title="Match" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenRoster();
          }}
          className="w-full min-h-12 px-4 rounded-[10px] bg-surface-2 border border-line text-text-hi text-sm font-semibold flex items-center justify-between hover:bg-surface-3 cursor-pointer"
        >
          <span className="flex items-center gap-3">
            <Users size={18} weight="bold" />
            Roster
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={trails}
          onClick={onToggleTrails}
          className="w-full min-h-12 px-4 rounded-[10px] bg-surface-2 border border-line text-text-hi text-sm font-semibold flex items-center justify-between hover:bg-surface-3 cursor-pointer"
        >
          <span className="flex items-center gap-3">
            <Path size={18} weight="bold" />
            Trails
          </span>
          <span className={`font-mono-num text-xs ${trails ? "text-brand" : "text-text-lo"}`}>
            {trails ? "On" : "Off"}
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={haptics}
          onClick={onToggleHaptics}
          className="w-full min-h-12 px-4 rounded-[10px] bg-surface-2 border border-line text-text-hi text-sm font-semibold flex items-center justify-between hover:bg-surface-3 cursor-pointer"
        >
          <span className="flex items-center gap-3">
            <Vibrate size={18} weight="bold" />
            Haptics
          </span>
          <span className={`font-mono-num text-xs ${haptics ? "text-brand" : "text-text-lo"}`}>
            {haptics ? "On" : "Off"}
          </span>
        </button>

        <hr className="border-0 border-t border-line my-1" />

        {isHost && (
          <Button
            variant="hazard"
            fullWidth
            onClick={() => {
              onClose();
              onRequestEnd();
            }}
          >
            <StopCircle size={18} weight="fill" />
            <span>End match</span>
          </Button>
        )}

        <Button
          variant="surface"
          fullWidth
          onClick={() => {
            onClose();
            onRequestLeave();
          }}
        >
          <SignOut size={18} weight="bold" />
          <span>Leave match</span>
        </Button>
      </div>
    </Sheet>
  );
}
