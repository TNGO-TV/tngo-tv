import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clerk, setupClerkTestingToken } from "@clerk/testing/playwright";
import { requireSecrets } from "./secrets.mjs";
import { sessionCookies } from "./target.mjs";

/**
 * @param {{ goto: (url: string) => Promise<unknown> }} page
 * @param {string} email
 */
export async function signInAccount(page, email) {
  try {
    await setupClerkTestingToken({ page });
    await page.goto("/sign-in");
    await clerk.signIn({
      page,
      signInParams: { strategy: "email_code", identifier: email },
    });
  } catch {
    throw new Error("Sign-in failed for a test account. The account may be missing.");
  }
}

/**
 * @param {{ context: () => { addCookies: (cookies: unknown[]) => Promise<void> } }} page
 * @param {"a" | "b"} which
 */
export async function applySavedSession(page, which) {
  const directory = process.env.SOAK_OUTPUT_DIR;
  if (!directory) throw new Error("SOAK_OUTPUT_DIR is not set.");
  const state = JSON.parse(readFileSync(join(directory, `auth-${which}.json`), "utf8"));
  await page.context().addCookies(sessionCookies(state));
}

export function journeyAccounts() {
  const secrets = requireSecrets();
  return { a: secrets.accountA, b: secrets.accountB, stripeSecretKey: secrets.stripeSecretKey };
}
