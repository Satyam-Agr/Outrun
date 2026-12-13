import {
  Binoculars,
  Biohazard,
  CircleDashed,
  CircleNotch,
  Crosshair,
  Crown,
  Eye,
  LockSimple,
  PersonSimpleRun,
  Snowflake,
  Warning,
  WarningOctagon,
  WifiHigh,
  WifiSlash,
  X,
} from "@phosphor-icons/react";
import type { EventMeta } from "../lib/events";

export function EventGlyph({
  icon,
  size = 18,
  className = "",
}: {
  icon: EventMeta["icon"];
  size?: number;
  className?: string;
}) {
  switch (icon) {
    case "hunter":
      return <Crosshair size={size} weight="fill" className={className} />;
    case "runner":
      return <PersonSimpleRun size={size} weight="fill" className={className} />;
    case "circle":
      return <CircleDashed size={size} weight="bold" className={className} />;
    case "exposed":
      return <Eye size={size} weight="fill" className={className} />;
    case "cold":
      return <Snowflake size={size} weight="fill" className={className} />;
    case "sampling":
      return <CircleNotch size={size} weight="bold" className={`animate-spin ${className}`} />;
    case "caught":
      return <X size={size} weight="bold" className={className} />;
    case "spectator":
      return <Binoculars size={size} weight="fill" className={className} />;
    case "infected":
      return <Biohazard size={size} weight="fill" className={className} />;
    case "hazard":
      return <WarningOctagon size={size} weight="fill" className={className} />;
    case "dc":
      return <WifiSlash size={size} weight="bold" className={className} />;
    case "back":
      return <WifiHigh size={size} weight="bold" className={className} />;
  }
}

export {
  Binoculars,
  Biohazard,
  CircleDashed,
  CircleNotch,
  Crosshair,
  Crown,
  Eye,
  LockSimple,
  PersonSimpleRun,
  Snowflake,
  Warning,
  WarningOctagon,
  WifiHigh,
  WifiSlash,
  X,
};
