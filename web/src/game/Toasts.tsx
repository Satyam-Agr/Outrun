import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import { getEventMeta, type EventAccent } from "../lib/events";
import type { ToastItem } from "../store/types";
import { EventGlyph } from "../ui/StateIcon";

const ACCENT_BORDER: Record<EventAccent, string> = {
  runner: "border-l-runner text-runner",
  hunter: "border-l-hunter text-hunter",
  caution: "border-l-caution text-caution",
  hazard: "border-l-hazard text-hazard",
  cold: "border-l-cold text-cold",
  spectator: "border-l-spectator text-spectator",
  detained: "border-l-detained text-detained",
};

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    const ms = toast.severity === "update" ? 4500 : 6500;
    const id = setTimeout(() => onDismiss(toast.id), ms);
    return () => clearTimeout(id);
  }, [toast.id, toast.severity, onDismiss]);

  const meta = getEventMeta(toast.eventType);
  const isCrucial = toast.severity === "crucial";

  return (
    <motion.button
      type="button"
      layout
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 60 }}
      transition={{ duration: 0.2 }}
      onClick={() => onDismiss(toast.id)}
      className={`w-full text-left px-3.5 py-2.5 rounded-[12px] flex items-start gap-2.5 cursor-pointer ${
        isCrucial
          ? `bg-surface-1 border border-line border-l-[3px] ${ACCENT_BORDER[meta.accent]}`
          : "glass-card text-text-mid"
      }`}
    >
      <EventGlyph
        icon={meta.icon}
        size={18}
        className={`mt-0.5 shrink-0 ${isCrucial ? "" : "text-text-mid"}`}
      />
      <div className="min-w-0 flex-1">
        <div
          className={`text-xs font-bold uppercase tracking-wide ${
            isCrucial ? "" : "text-text-mid"
          }`}
        >
          {meta.title}
        </div>
        <div
          className={`text-sm leading-snug ${
            isCrucial ? "text-text-hi" : "text-text-mid"
          }`}
        >
          {toast.message}
        </div>
      </div>
    </motion.button>
  );
}

export function Toasts({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      className="w-full max-w-[440px] mx-auto px-4 flex flex-col gap-2 pointer-events-auto"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}
