import { Prohibit, Snowflake, WifiSlash, X } from "@phosphor-icons/react";
import type { MouseEvent, ReactNode } from "react";
import type { PlayerRole, SessionPlayerView } from "../lib/protocol";

export type ViewerMapRole = "hunter" | "runner" | "spectator" | "detained";
export type LivePinModelVariant =
  | "hunter-on-hunter"
  | "runner-on-hunter"
  | "runner-on-runner";

/**
 * Extracts up to 2 uppercase initials from a player's callsign.
 * Examples: "Quiet Fox" -> "QF", "Neon-Moth" -> "NM", "Rex" -> "R", "" -> "?"
 */
export function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const parts = trimmed.split(/[\s\-_]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return (parts[0][0] ?? "?").toUpperCase();
}

/**
 * Pure visibility predicate for live player pins in `PlayerMarkers`.
 * Enforces that Hunters NEVER see a Runner pin unless the Runner's trail is HOT (`COMPROMISED`),
 * and Runners NEVER see live Hunter pins (Hunters appear on Runner screens only via `HunterPulse`).
 */
export function shouldShowPlayerPin(
  player: Pick<SessionPlayerView, "role" | "status" | "runner_vis_state">,
  viewerRole: ViewerMapRole,
  hasCoords: boolean,
): boolean {
  if (!hasCoords || viewerRole === "detained") return false;
  if (
    player.status === "detained" ||
    player.status === "spectator" ||
    player.status === "disqualified"
  ) {
    return false;
  }

  if (viewerRole === "hunter") {
    if (player.role === "hunter") return true;
    return player.runner_vis_state === "COMPROMISED";
  }

  if (viewerRole === "runner") {
    return player.role === "runner";
  }

  // Spectator sees full live board
  return true;
}

export function selectLivePinModel(
  playerRole: PlayerRole,
  viewerRole: Exclude<ViewerMapRole, "detained">,
  isCompromised: boolean,
): LivePinModelVariant {
  if (playerRole === "hunter") {
    return "hunter-on-hunter";
  }
  if (viewerRole === "hunter") {
    return "runner-on-hunter";
  }
  if (viewerRole === "spectator" && isCompromised) {
    return "runner-on-hunter";
  }
  return "runner-on-runner";
}

export type CalloutAccent = "hunter" | "runner" | "cold" | "detained" | "hazard";

const CALLOUT_ACCENT_CLASSES: Record<CalloutAccent, string> = {
  hunter: "border-hunter/60 text-text-hi",
  runner: "border-runner/60 text-text-hi",
  cold: "border-cold/60 text-text-hi",
  detained: "border-detained/60 text-text-hi",
  hazard: "border-hazard/60 text-text-hi",
};

const CALLOUT_SUBTITLE_CLASSES: Record<CalloutAccent, string> = {
  hunter: "text-hunter",
  runner: "text-runner",
  cold: "text-cold",
  detained: "text-detained",
  hazard: "text-hazard",
};

export function PinCallout({
  name,
  subtitle,
  accent = "runner",
}: {
  name: string;
  subtitle?: string;
  accent?: CalloutAccent;
}) {
  return (
    <div
      role="status"
      data-testid="pin-name-callout"
      className={`pointer-events-none absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-40 px-2.5 py-1 rounded-[8px] bg-surface-1/95 border shadow-lg whitespace-nowrap flex items-center gap-1.5 ${CALLOUT_ACCENT_CLASSES[accent]}`}
    >
      <span className="text-xs font-bold leading-tight">{name}</span>
      {subtitle && (
        <span
          className={`text-[10px] font-semibold uppercase tracking-wider ${CALLOUT_SUBTITLE_CLASSES[accent]}`}
        >
          · {subtitle}
        </span>
      )}
    </div>
  );
}

interface InteractivePinShellProps {
  ariaLabel: string;
  selected: boolean;
  onToggle: () => void;
  name: string;
  subtitle?: string;
  accent: CalloutAccent;
  style?: React.CSSProperties;
  children: ReactNode;
}

export function InteractivePinShell({
  ariaLabel,
  selected,
  onToggle,
  name,
  subtitle,
  accent,
  style,
  children,
}: InteractivePinShellProps) {
  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    onToggle();
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-expanded={selected}
      onClick={handleClick}
      style={style}
      className="pointer-events-auto relative flex flex-col items-center justify-center bg-transparent border-0 p-0 cursor-pointer select-none transition-transform duration-150 ease-out hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-text-hi"
    >
      {selected && <PinCallout name={name} subtitle={subtitle} accent={accent} />}
      {children}
    </button>
  );
}

/**
 * Model 1: Allied Hunter Pin (Hunter as seen on Hunter / Spectator screen)
 * Circular tactical seeker medallion with 4 cardinal crosshair ticks.
 */
export function AlliedHunterPinVisual({
  initials,
  isSelf,
  isDisconnected,
  gpsRetrying,
}: {
  initials: string;
  isSelf: boolean;
  isDisconnected: boolean;
  gpsRetrying?: boolean;
}) {
  return (
    <div
      data-pin-model="hunter-on-hunter"
      className="relative w-10 h-10 flex items-center justify-center"
    >
      {isSelf && !isDisconnected && (
        <span
          className="absolute w-11 h-11 rounded-full animate-breathe"
          style={{ backgroundColor: "var(--hunter)" }}
        />
      )}
      {/* 4 cardinal seeker crosshair ticks */}
      <span
        className={`absolute top-0 w-0.5 h-1.5 rounded-full ${
          isDisconnected ? "bg-detained/50" : "bg-hunter"
        }`}
      />
      <span
        className={`absolute bottom-0 w-0.5 h-1.5 rounded-full ${
          isDisconnected ? "bg-detained/50" : "bg-hunter"
        }`}
      />
      <span
        className={`absolute left-0 h-0.5 w-1.5 rounded-full ${
          isDisconnected ? "bg-detained/50" : "bg-hunter"
        }`}
      />
      <span
        className={`absolute right-0 h-0.5 w-1.5 rounded-full ${
          isDisconnected ? "bg-detained/50" : "bg-hunter"
        }`}
      />

      <span
        className={`relative w-7 h-7 rounded-full flex items-center justify-center font-hud text-[11px] font-extrabold leading-none shadow-md ${
          isDisconnected
            ? "bg-surface-2 text-detained border border-dashed border-detained opacity-75"
            : gpsRetrying
              ? "bg-surface-1 text-hunter border-2 border-hunter"
              : isSelf
                ? "bg-hunter text-hunter-ink border-2 border-text-hi"
                : "bg-hunter text-hunter-ink border-2 border-bg"
        }`}
      >
        {initials}
      </span>

      {isDisconnected && (
        <WifiSlash
          size={12}
          weight="bold"
          className="absolute -top-0.5 -right-0.5 text-detained bg-bg rounded-full p-0.5"
        />
      )}
    </div>
  );
}

/**
 * Model 2: Hot-Trail Target Runner Pin (COMPROMISED Runner as seen on Hunter / Spectator screen)
 * Emerald runner core locked inside 4 crimson target-reticle corner brackets + pulsing hot halo.
 */
export function HotTargetRunnerPinVisual({
  initials,
  isDisconnected,
}: {
  initials: string;
  isDisconnected: boolean;
}) {
  return (
    <div
      data-pin-model="runner-on-hunter"
      className="relative w-11 h-11 flex items-center justify-center"
    >
      {!isDisconnected && (
        <span
          className="absolute w-10 h-10 rounded-[10px] border-2 border-hunter animate-pulse-halo"
          style={{ backgroundColor: "rgb(255 95 69 / 0.18)" }}
        />
      )}
      {/* 4 corner target-lock brackets */}
      <span className="absolute top-1 left-1 w-2 h-2 border-t-2 border-l-2 border-hunter" />
      <span className="absolute top-1 right-1 w-2 h-2 border-t-2 border-r-2 border-hunter" />
      <span className="absolute bottom-1 left-1 w-2 h-2 border-b-2 border-l-2 border-hunter" />
      <span className="absolute bottom-1 right-1 w-2 h-2 border-b-2 border-r-2 border-hunter" />

      <span
        className={`relative w-6.5 h-6.5 rounded-[6px] flex items-center justify-center font-hud text-[11px] font-extrabold leading-none shadow-md ${
          isDisconnected
            ? "bg-surface-2 text-detained border border-dashed border-detained opacity-75"
            : "bg-runner text-runner-ink border border-bg"
        }`}
      >
        {initials}
      </span>

      {isDisconnected && (
        <WifiSlash
          size={12}
          weight="bold"
          className="absolute -top-0.5 -right-0.5 text-detained bg-bg rounded-full p-0.5"
        />
      )}
    </div>
  );
}

/**
 * Model 3: Friendly Runner Pin (Runner as seen on Runner / Spectator screen)
 * Tactical teardrop map-pin silhouette in emerald (--runner) with upright initials.
 */
export function FriendlyRunnerPinVisual({
  initials,
  isSelf,
  isDisconnected,
  gpsRetrying,
}: {
  initials: string;
  isSelf: boolean;
  isDisconnected: boolean;
  gpsRetrying?: boolean;
}) {
  const fill = isDisconnected
    ? "#272D39"
    : gpsRetrying
      ? "#1E232D"
      : "#34E0A1";
  const stroke = isDisconnected
    ? "#8B92A3"
    : isSelf
      ? "#EDEFF5"
      : "#161A22";

  return (
    <div
      data-pin-model="runner-on-runner"
      className="relative w-9 h-10 flex items-center justify-center"
    >
      {isSelf && !isDisconnected && (
        <span
          className="absolute -top-0.5 w-10 h-10 rounded-full animate-breathe"
          style={{ backgroundColor: "var(--runner)" }}
        />
      )}
      <svg
        width="32"
        height="38"
        viewBox="0 0 32 38"
        className={`relative drop-shadow-md ${isDisconnected ? "opacity-75" : ""}`}
        aria-hidden="true"
      >
        <path
          d="M16 2C8.82 2 3 7.82 3 15c0 8.75 10.85 19.12 12.24 20.41a1.1 1.1 0 0 0 1.52 0C18.15 34.12 29 23.75 29 15 29 7.82 23.18 2 16 2Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.2"
          strokeDasharray={isDisconnected ? "3 2" : undefined}
        />
      </svg>
      <span
        className={`absolute top-[8px] font-hud text-[11px] font-extrabold leading-none ${
          isDisconnected
            ? "text-detained"
            : gpsRetrying
              ? "text-runner"
              : "text-runner-ink"
        }`}
      >
        {initials}
      </span>
      {isDisconnected && (
        <WifiSlash
          size={12}
          weight="bold"
          className="absolute -top-0.5 -right-0.5 text-detained bg-bg rounded-full p-0.5"
        />
      )}
    </div>
  );
}

/**
 * Model 4: Radar-Ping Hunter Pin (Hunter as seen on Runner screen via 15s `hunter_pulse`)
 * 45-degree rotated warning diamond with expanding radar wave and compact age tag.
 */
export function RadarHunterPinVisual({
  initials,
  ageSec,
}: {
  initials: string;
  ageSec: number;
}) {
  return (
    <div
      data-pin-model="hunter-on-runner"
      className="relative flex flex-col items-center"
    >
      <div className="relative w-9 h-9 flex items-center justify-center">
        <span className="absolute w-10 h-10 rounded-full border-2 border-hunter animate-pulse-halo" />
        <span className="relative w-6.5 h-6.5 rotate-45 rounded-[5px] bg-hunter border-2 border-bg shadow-md flex items-center justify-center">
          <span className="-rotate-45 font-hud text-[11px] font-extrabold leading-none text-hunter-ink">
            {initials}
          </span>
        </span>
      </div>
      <span
        className="-mt-0.5 px-1 rounded bg-bg/85 font-mono-num text-[10px] font-semibold text-hunter leading-tight"
      >
        {ageSec}s
      </span>
    </div>
  );
}

/**
 * Cold Trail Marker Visual (40s frozen last-known Runner location for Hunters / Spectators)
 */
export function ColdRunnerPinVisual({
  initials,
  circumference,
  dashOffset,
  radius,
}: {
  initials: string;
  circumference: number;
  dashOffset: number;
  radius: number;
}) {
  return (
    <div
      data-pin-model="cold-runner"
      className="relative w-9 h-9 flex items-center justify-center"
    >
      <svg
        className="absolute inset-0 -rotate-90"
        width="36"
        height="36"
        viewBox="0 0 36 36"
        aria-hidden="true"
      >
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="rgb(22 26 34 / 0.9)"
          stroke="rgb(140 203 255 / 0.28)"
          strokeWidth="2.5"
        />
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          stroke="#8CCBFF"
          strokeWidth="2.5"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span className="relative z-10 font-hud text-[11px] font-extrabold leading-none text-cold">
        {initials}
      </span>
      <span className="absolute -top-1 -right-1 z-20 w-4 h-4 rounded-full bg-surface-1 border border-cold/50 flex items-center justify-center">
        <Snowflake size={10} weight="fill" className="text-cold" />
      </span>
    </div>
  );
}

/**
 * Caught & Disqualified Marker Visual (Eliminated players on board)
 */
export function DownedPinVisual({
  initials,
  kind,
}: {
  initials: string;
  kind: "caught" | "disqualified";
}) {
  const isDq = kind === "disqualified";
  return (
    <div
      data-pin-model={isDq ? "downed-disqualified" : "downed-caught"}
      className={`relative w-7.5 h-7.5 rounded-full flex items-center justify-center font-hud text-[11px] font-extrabold leading-none shadow-md ${
        isDq
          ? "bg-surface-1/95 text-hazard border border-hazard/70"
          : "bg-surface-1/95 text-detained border border-detained/65"
      }`}
    >
      <span>{initials}</span>
      <span
        className={`absolute -top-1 -right-1 w-4 h-4 rounded-full bg-bg border flex items-center justify-center ${
          isDq ? "border-hazard/70 text-hazard" : "border-detained/70 text-detained"
        }`}
      >
        {isDq ? (
          <Prohibit size={10} weight="bold" />
        ) : (
          <X size={10} weight="bold" />
        )}
      </span>
    </div>
  );
}
