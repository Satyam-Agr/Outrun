import {
  handleDisconnect,
  handleLocationPush,
  handleTestGps,
  jsonResponse,
} from "../game-service";
import type { Env } from "../types";

/**
 * Temporary Browser-to-APK HTTP namespace (`/tracker/api/*`).
 *
 * All browser-originated GPS requests that will later be replaced by the
 * native mobile APK live strictly here. Deleting `src/tracker/`, `public/tracker/`,
 * `test/tracker.test.ts`, and the single mount check in `src/index.ts` cleanly
 * removes every trace with zero dead code.
 */
export async function handleTrackerApi(
  request: Request,
  env: Env,
  pathname: string,
): Promise<Response> {
  if (pathname === "/tracker/api/gps/test" && request.method === "POST") {
    return handleTestGps(request, env);
  }

  if (pathname === "/tracker/api/location" && request.method === "POST") {
    return handleLocationPush(request, env);
  }

  if (pathname === "/tracker/api/disconnect" && request.method === "POST") {
    return handleDisconnect(request, env);
  }

  return jsonResponse({ error: "Tracker endpoint not found" }, 404);
}
