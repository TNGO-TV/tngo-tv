import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

/** Names only. Values are never printed. */
export const REQUIRED_SECRETS = [
  "TEST_CLERK_PUBLISHABLE_KEY",
  "TEST_CLERK_SECRET_KEY",
  "TEST_STRIPE_SECRET_KEY",
  "TNGO_JOURNEY_ACCOUNT_A_EMAIL",
  "TNGO_JOURNEY_ACCOUNT_B_EMAIL",
];

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @param {NodeJS.ProcessEnv} env
 */
export function inspectSecrets(env) {
  const missing = [];
  const rejected = [];
  const publishable = env.TEST_CLERK_PUBLISHABLE_KEY?.trim() ?? "";
  const clerkSecret = env.TEST_CLERK_SECRET_KEY?.trim() ?? "";
  const stripe = env.TEST_STRIPE_SECRET_KEY?.trim() ?? "";
  const accountA = env.TNGO_JOURNEY_ACCOUNT_A_EMAIL?.trim() ?? "";
  const accountB = env.TNGO_JOURNEY_ACCOUNT_B_EMAIL?.trim() ?? "";

  if (!publishable) missing.push("TEST_CLERK_PUBLISHABLE_KEY");
  else if (!publishable.startsWith("pk_test_")) rejected.push("TEST_CLERK_PUBLISHABLE_KEY");
  if (!clerkSecret) missing.push("TEST_CLERK_SECRET_KEY");
  else if (!clerkSecret.startsWith("sk_test_")) rejected.push("TEST_CLERK_SECRET_KEY");
  if (!stripe) missing.push("TEST_STRIPE_SECRET_KEY");
  else if (!/^(sk|rk)_test_/.test(stripe)) rejected.push("TEST_STRIPE_SECRET_KEY");
  if (!accountA) missing.push("TNGO_JOURNEY_ACCOUNT_A_EMAIL");
  else if (!emailPattern.test(accountA)) rejected.push("TNGO_JOURNEY_ACCOUNT_A_EMAIL");
  if (!accountB) missing.push("TNGO_JOURNEY_ACCOUNT_B_EMAIL");
  else if (!emailPattern.test(accountB)) rejected.push("TNGO_JOURNEY_ACCOUNT_B_EMAIL");
  if (accountA && accountB && accountA.toLowerCase() === accountB.toLowerCase()) {
    rejected.push("TNGO_JOURNEY_ACCOUNTS_MUST_DIFFER");
  }

  return {
    ok: missing.length === 0 && rejected.length === 0,
    missing,
    rejected,
  };
}

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function requireSecrets(env = process.env) {
  const result = inspectSecrets(env);
  if (!result.ok) {
    const error = new Error(
      `SOAK_STOPPED missing=${result.missing.join(",") || "-"} rejected=${result.rejected.join(",") || "-"}`,
    );
    error.code = "SOAK_STOPPED";
    throw error;
  }
  return {
    clerkPublishableKey: env.TEST_CLERK_PUBLISHABLE_KEY.trim(),
    clerkSecretKey: env.TEST_CLERK_SECRET_KEY.trim(),
    stripeSecretKey: env.TEST_STRIPE_SECRET_KEY.trim(),
    accountA: env.TNGO_JOURNEY_ACCOUNT_A_EMAIL.trim(),
    accountB: env.TNGO_JOURNEY_ACCOUNT_B_EMAIL.trim(),
  };
}

function isDirectRun() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(resolve(entry)).href;
}

if (isDirectRun()) {
  try {
    requireSecrets();
    console.log("SOAK_SECRETS_PRESENT");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "SOAK_STOPPED");
    process.exit(2);
  }
}
