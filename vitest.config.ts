import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineWorkersConfig } from "@cloudflare/vitest-pool-workers/config";

const migrationSql = [
  readFileSync(resolve(process.cwd(), "migrations/0001_init.sql"), "utf8"),
  readFileSync(resolve(process.cwd(), "migrations/0002_game_sessions.sql"), "utf8"),
  readFileSync(resolve(process.cwd(), "migrations/0003_zone_boundaries.sql"), "utf8"),
  readFileSync(resolve(process.cwd(), "migrations/0004_hide_and_seek.sql"), "utf8"),
  readFileSync(resolve(process.cwd(), "migrations/0005_detained_spectator.sql"), "utf8"),
  readFileSync(resolve(process.cwd(), "migrations/0006_infection_detained.sql"), "utf8"),
].join("\n");

export default defineWorkersConfig({
  test: {
    include: ["test/**/*.test.ts"],
    poolOptions: {
      workers: {
        singleWorker: true,
        isolatedStorage: false,
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            DEVICE_TIMEOUT_MS: "2000",
            DC_HEADCOUNT_GRACE_MS: "1200",
            RED_ZONE_TIMEOUT_MS: "1500",
            DETAINED_DURATION_MS: "1200",
            INFECTION_DETAINED_MS: "1200",
            HUNTER_PULSE_MS: "1200",
            SAMPLING_DURATION_MS: "600",
            COLD_COOLDOWN_MS: "900",
            COMPROMISED_MIN_SEC: "1",
            TEST_INIT_SQL: migrationSql,
          },
        },
      },
    },
  },
});
