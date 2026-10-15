import { defineConfig } from "@playwright/test";
import { prepareJourneyEnv } from "./support/env.mjs";
import { JOURNEY_ORIGIN } from "./support/target.mjs";

const env = prepareJourneyEnv();

export default defineConfig({
  testDir: ".",
  testMatch: "journeys.spec.mjs",
  globalSetup: "./support/global-setup.mjs",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [
    ["line"],
    ["json", { outputFile: env.SOAK_JSON_REPORT || `${env.SOAK_OUTPUT_DIR}/results.json` }],
  ],
  outputDir: `${env.SOAK_OUTPUT_DIR}/test-results`,
  use: {
    baseURL: JOURNEY_ORIGIN,
    screenshot: "only-on-failure",
    trace: "off",
    video: "off",
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
  },
});
