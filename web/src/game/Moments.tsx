import { AnimatePresence, motion } from "motion/react";
import { useEffect } from "react";
import type { ActiveMoment, MomentKind } from "../store/types";

interface MomentSpec {
  bg: string;
  textClass: string;
  label: (name?: string) => string;
}

const MOMENTS: Record<MomentKind, MomentSpec> = {
  "runner-hide": {
    bg: "linear-gradient(180deg, rgb(52 224 161 / 0.25) 0%, rgb(22 26 34 / 0.92) 100%)",
    textClass: "text-runner",
    label: () => "Hide",
  },
  "hunter-wait": {
    bg: "linear-gradient(180deg, rgb(255 95 69 / 0.28) 0%, rgb(22 26 34 / 0.94) 100%)",
    textClass: "text-hunter",
    label: () => "Wait",
  },
  "seeking-hunter": {
    bg: "radial-gradient(circle at center, rgb(255 95 69 / 0.45) 0%, rgb(22 26 34 / 0.94) 70%)",
    textClass: "text-hunter",
    label: () => "Hunt",
  },
  "seeking-runner": {
    bg: "radial-gradient(circle at center, rgb(255 95 69 / 0.35) 0%, rgb(22 26 34 / 0.92) 70%)",
    textClass: "text-text-hi",
    label: () => "They're coming",
  },
  "circle-locked": {
    bg: "radial-gradient(circle at center, rgb(52 224 161 / 0.35) 0%, rgb(22 26 34 / 0.88) 65%)",
    textClass: "text-runner",
    label: () => "Locked",
  },
  "exposed-self": {
    bg: "radial-gradient(circle at center, rgb(255 95 69 / 0.5) 0%, rgb(22 26 34 / 0.92) 72%)",
    textClass: "text-hunter",
    label: () => "Exposed",
  },
  "catch-success": {
    bg: "radial-gradient(circle at center, rgb(255 95 69 / 0.45) 0%, rgb(22 26 34 / 0.92) 70%)",
    textClass: "text-hunter",
    label: (name) => (name ? `Caught ${name}` : "Caught"),
  },
  "caught-self": {
    bg: "linear-gradient(180deg, rgb(237 239 245 / 0.25) 0%, rgb(22 26 34 / 0.95) 100%)",
    textClass: "text-text-hi",
    label: (name) => (name ? `Caught by ${name}` : "Caught"),
  },
  "promoted-hunter": {
    bg: "radial-gradient(circle at center, rgb(255 95 69 / 0.55) 0%, rgb(22 26 34 / 0.94) 75%)",
    textClass: "text-hunter",
    label: () => "You're a hunter",
  },
  "spectator-unlocked": {
    bg: "radial-gradient(circle at center, rgb(183 156 255 / 0.35) 0%, rgb(22 26 34 / 0.92) 70%)",
    textClass: "text-spectator",
    label: () => "Spectating",
  },
};

export function Moments({
  moment,
  onDone,
}: {
  moment: ActiveMoment | null;
  onDone: (id: string) => void;
}) {
  useEffect(() => {
    if (!moment) return;
    const id = setTimeout(() => onDone(moment.id), 1200);
    return () => clearTimeout(id);
  }, [moment, onDone]);

  return (
    <AnimatePresence>
      {moment && (
        <motion.button
          key={moment.id}
          type="button"
          onClick={() => onDone(moment.id)}
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          style={{ background: MOMENTS[moment.kind].bg }}
          className="fixed inset-0 z-50 flex items-center justify-center px-6 cursor-pointer border-0"
        >
          <span
            className={`font-display text-5xl sm:text-6xl text-center leading-tight ${MOMENTS[moment.kind].textClass}`}
          >
            {MOMENTS[moment.kind].label(moment.name)}
          </span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
