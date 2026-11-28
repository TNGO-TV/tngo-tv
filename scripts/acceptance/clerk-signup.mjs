import assert from "node:assert/strict";
if (!process.env.TNGO_CLERK_TESTING_MODULE)
  throw new Error("Set TNGO_CLERK_TESTING_MODULE to the isolated official testing helper");
import { pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
const [envFile, stateDirectory, origin = "http://127.0.0.1:5174"] = process.argv.slice(2);
if (
  !envFile ||
  !stateDirectory ||
  !["127.0.0.1", "localhost"].includes(new URL(origin).hostname) ||
  !process.env.TNGO_PLAYWRIGHT_MODULE
)
  throw new Error(
    "Provide a fresh dev env file, private state directory, loopback origin and TNGO_PLAYWRIGHT_MODULE",
  );
process.loadEnvFile(envFile);
if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_"))
  throw new Error("Development keys required");
const { chromium } = await import(pathToFileURL(resolve(process.env.TNGO_PLAYWRIGHT_MODULE)).href);
import { createClerkClient } from "@clerk/backend";
import { writeFile } from "node:fs/promises";
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
const email = `tngo-signup-${Date.now()}+clerk_test@example.com`;
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
console.warn = () => {};
const page = await browser.newPage();
let result;
let stage = "form";
const network = [];
const errors = [];
page.on("pageerror", (e) =>
  errors.push(e.message.replace(/https?:\/\/[^ ]+/g, "[url]").slice(0, 180)),
);
page.on("response", async (r) => {
  const u = new URL(r.url());
  if (
    u.hostname.endsWith("clerk.accounts.dev") &&
    u.pathname.includes("sign_ups") &&
    r.request().method() === "POST"
  ) {
    try {
      const j = await r.json();
      network.push({
        path: u.pathname,
        status: r.status(),
        codes: j.errors?.map((x) => x.code),
        signupStatus: j.response?.status,
        missing: j.response?.missing_fields,
        unverified: j.response?.unverified_fields,
      });
    } catch {}
  }
});
const { setupClerkTestingToken } = await import(
  pathToFileURL(resolve(process.env.TNGO_CLERK_TESTING_MODULE)).href
);
const testing = await clerk.testingTokens.createTestingToken();
process.env.CLERK_TESTING_TOKEN = testing.token;
await setupClerkTestingToken({
  page,
  options: { frontendApiUrl: "unique-gopher-2486.clerk.accounts.dev" },
});
try {
  await page.goto(`${origin}/sign-up`);
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(`Tngo!${crypto.randomUUID()}aA9`);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  stage = "verification";
  await page.locator('input[autocomplete="one-time-code"]').fill("424242");
  await page.waitForURL("**/account", { timeout: 30000 });
  await page.waitForFunction(() => Boolean(window.Clerk?.user));
  result = await page.evaluate(async () => {
    const r = await fetch("/api/account/access");
    return {
      signup: r.status,
      type: (await r.json()).accountType,
      verified: window.Clerk.user.primaryEmailAddress.verification.status,
    };
  });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL("**/sign-in");
  result.signOut = (await page.request.get(`${origin}/api/account/access`)).status();
  assert.deepEqual(result, { signup: 200, type: "Viewer", verified: "verified", signOut: 401 });
  console.log(JSON.stringify(result));
} catch (e) {
  result = {
    failed: true,
    stage,
    network,
    errors,
    message: String(e.message).split("\n")[0],
    screen: (await page.locator("main").innerText()).slice(-800),
  };
  console.log(JSON.stringify(result));
  process.exitCode = 1;
} finally {
  await browser.close();
  const list = await clerk.users.getUserList({ emailAddress: [email] });
  for (const user of list.data) await clerk.users.deleteUser(user.id);
  await writeFile(
    join(stateDirectory, "signup-results.json"),
    JSON.stringify({ ...result, temporarySignupUsersRemoved: list.data.length }),
    { mode: 0o600 },
  );
}
