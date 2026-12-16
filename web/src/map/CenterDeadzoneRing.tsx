import { FOLLOW_DEADZONE_RADIUS_PX } from "./camera";

export interface CenterDeadzoneRingProps {
  radiusPx?: number;
}

/**
 * Subtle debug/visual border identifying the screen-center GPS deadzone circle.
 * Mounted only when `VITE_SHOW_CENTER_CIRCLE_BORDER` is enabled.
 */
export function CenterDeadzoneRing({
  radiusPx = FOLLOW_DEADZONE_RADIUS_PX,
}: CenterDeadzoneRingProps) {
  const diameter = radiusPx * 2;
  return (
    <div
      aria-hidden="true"
      data-testid="center-deadzone-ring"
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
    >
      <div
        className="rounded-full border border-white/40"
        style={{ width: `${diameter}px`, height: `${diameter}px` }}
      />
    </div>
  );
}
