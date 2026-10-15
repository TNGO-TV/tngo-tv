import { chromium } from "playwright";
import { clerkSetup } from "@clerk/testing/playwright";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { prepareJourneyEnv } from "./env.mjs";
import { blockProduction } from "./production-block.mjs";
import { requireSecrets } from "./secrets.mjs";
import { signInAccount } from "./session.mjs";
import { JOURNEY_ORIGIN, sessionCookies } from "./target.mjs";

export default async function globalSetup() {
  const env = prepareJourneyEnv();
  const secrets = requireSecrets(env);
  await clerkSetup();
  const browser = await chromium.launch({ headless: true });
  try {
    for (const which of /** @type {const} */ (["a", "b"])) {
      const context = await browser.newContext({ baseURL: JOURNEY_ORIGIN });
      const page = await context.newPage();
      await blockProduction(page);
      await signInAccount(page, which === "a" ? secrets.accountA : secrets.accountB);
      const state = await context.storageState();
      sessionCookies(state);
      writeFileSync(join(env.SOAK_OUTPUT_DIR, `auth-${which}.json`), JSON.stringify(state), { mode: 0o600 });
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
