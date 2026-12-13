import { Binoculars, Users } from "@phosphor-icons/react";
import { Button } from "../ui/Button";

export function SpectatorDock({ onOpenRoster }: { onOpenRoster: () => void }) {
  return (
    <div className="w-full px-4 py-3 rounded-[16px] glass-card flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-spectator">
        <Binoculars size={22} weight="fill" />
        <span className="font-display text-base">Spectating</span>
      </div>
      <Button variant="surface" onClick={onOpenRoster}>
        <Users size={18} weight="bold" />
        <span>Roster</span>
      </Button>
    </div>
  );
}
