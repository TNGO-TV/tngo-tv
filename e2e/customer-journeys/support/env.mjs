import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { assertJourneyTarget } from "./target.mjs";

/**
 * Map test-site secrets onto the names Clerk's test helper reads.
 * Does not print values.
 * @param {NodeJS.ProcessEnv} [env]
 */
export function prepareJourneyEnv(env = process.env) {
  assertJourneyTarget(env.TNGO_JOURNEY_BASE_URL ?? "https://tngotv.com");
  if (!env.CLERK_PUBLISHABLE_KEY && env.TEST_CLERK_PUBLISHABLE_KEY) {
    env.CLERK_PUBLISHABLE_KEY = env.TEST_CLERK_PUBLISHABLE_KEY;
  }
  if (!env.CLERK_SECRET_KEY && env.TEST_CLERK_SECRET_KEY) {
    env.CLERK_SECRET_KEY = env.TEST_CLERK_SECRET_KEY;
  }
  if (!env.SOAK_OUTPUT_DIR) env.SOAK_OUTPUT_DIR = join(process.cwd(), "e2e/customer-journeys/.soak");
  mkdirSync(env.SOAK_OUTPUT_DIR, { recursive: true, mode: 0o700 });
  return env;
}
