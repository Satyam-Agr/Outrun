export const DEFAULT_MAP_ZOOM = 17;

/**
 * Screen-space radius (in CSS pixels) of the central deadzone circle.
 * While the map is in default follow mode, GPS jitter inside this circle
 * will not move the camera. Once the player's pin leaves the circle, the
 * map shifts just enough to keep the pin inside it.
 */
export const FOLLOW_DEADZONE_RADIUS_PX = 40;

export function isEnvFlagEnabled(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}

/**
 * Controlled by `VITE_SHOW_CENTER_CIRCLE_BORDER` in `.env`.
 * When false, the center-circle border component is completely omitted from the DOM.
 */
export const SHOW_CENTER_CIRCLE_BORDER = isEnvFlagEnabled(
  import.meta.env.VITE_SHOW_CENTER_CIRCLE_BORDER,
);

export interface ScreenPoint {
  x: number;
  y: number;
}

/**
 * Given the player's projected screen point and the map viewport's center point,
 * returns the new viewport center in screen pixels if the player has moved outside
 * the deadzone circle, or `null` if the player is still inside the circle.
 */
export function computeDeadzoneTargetScreenCenter(
  playerPx: ScreenPoint,
  viewportCenterPx: ScreenPoint,
  radiusPx: number = FOLLOW_DEADZONE_RADIUS_PX,
): ScreenPoint | null {
  const dx = playerPx.x - viewportCenterPx.x;
  const dy = playerPx.y - viewportCenterPx.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= radiusPx || dist === 0) {
    return null;
  }

  const excess = dist - radiusPx;
  return {
    x: viewportCenterPx.x + (dx / dist) * excess,
    y: viewportCenterPx.y + (dy / dist) * excess,
  };
}
