import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useRunsStore } from "../store/store";
import { BOARD_PRESETS } from "./fixtures";

export function StateBoardOverlay() {
  const [open, setOpen] = useState(true);
  const [activeId, setActiveId] = useState<string>("4-in-circle");

  useEffect(() => {
    const preset = BOARD_PRESETS.find((p) => p.id === activeId);
    if (preset) {
      useRunsStore.setState(preset.build());
    }
  }, [activeId]);

  const groups = ["Pre-game", "In-game", "End"] as const;

  return (
    <aside
      className={`fixed z-[60] rounded-[12px] bg-surface-1/95 border border-line overflow-hidden flex flex-col shadow-2xl ${
        open ? "bottom-4 left-4 w-[250px] max-h-[75dvh]" : "top-2 right-2 w-auto"
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="px-3 py-2 bg-surface-2 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-brand cursor-pointer"
      >
        <span>{open ? "State Board" : "Board"}</span>
        {open ? <CaretDown size={13} weight="bold" /> : <CaretUp size={13} weight="bold" />}
      </button>

      {open && (
        <div className="p-2.5 overflow-y-auto flex flex-col gap-3">
          {groups.map((g) => (
            <div key={g} className="flex flex-col gap-1">
              <span className="text-[11px] font-bold uppercase text-text-lo px-1">
                {g}
              </span>
              {BOARD_PRESETS.filter((p) => p.group === g).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActiveId(p.id)}
                  className={`text-left px-2.5 py-1.5 rounded-[6px] text-xs font-medium cursor-pointer ${
                    activeId === p.id
                      ? "bg-brand text-brand-ink font-bold"
                      : "text-text-mid hover:bg-surface-2 hover:text-text-hi"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
