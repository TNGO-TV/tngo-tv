import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { isolationProblems } from "../e2e/customer-journeys/support/isolation.mjs";
import { redact, summarizeSoak } from "../e2e/customer-journeys/support/report.mjs";
import { inspectSecrets, REQUIRED_SECRETS } from "../e2e/customer-journeys/support/secrets.mjs";
import { checkoutResponseProblem, readStripeTestProof, stripeChargeProblems, stripeKeyProblem } from "../e2e/customer-journeys/support/stripe-guard.mjs";
import { assertJourneyTarget, JOURNEY_ORIGIN, sessionCookies } from "../e2e/customer-journeys/support/target.mjs";
import { undersizeFilmArgs } from "../e2e/customer-journeys/support/undersize-film.mjs";

const workflow = readFileSync(new URL("../.github/workflows/soak-journeys.yml", import.meta.url), "utf8");

test("customer journeys refuse every site except the test site", () => {
  assert.equal(assertJourneyTarget("https://tngotv.com/academy"), JOURNEY_ORIGIN);
  assert.equal(assertJourneyTarget("https://tngotv.com"), JOURNEY_ORIGIN);
  for (const target of [
    "https://tngo.tv",
    "https://tngo.tv/watch",
    "https://www.tngo.tv",
    "https://studio.tngo.tv",
    "http://tngotv.com",
    "https://tngotv.com.evil.test",
    "https://user:pass@tngotv.com",
    "not a url",
  ]) {
    assert.throws(() => assertJourneyTarget(target), /tngotv\.com|not a URL/);
  }
});

test("saved sessions cannot carry a production cookie", () => {
  assert.equal(sessionCookies({ cookies: [{ domain: "tngotv.com" }, { domain: ".clerk.tngotv.com" }] }).length, 2);
  assert.throws(() => sessionCookies({ cookies: [] }), /empty/);
  assert.throws(() => sessionCookies({ cookies: [{ domain: ".tngo.tv" }] }), /production/);
  assert.throws(() => sessionCookies({ cookies: [{ domain: "www.tngo.tv" }] }), /production/);
});

test("soak secrets are named, checked, and never echoed", () => {
  assert.deepEqual(REQUIRED_SECRETS, [
    "TEST_CLERK_PUBLISHABLE_KEY",
    "TEST_CLERK_SECRET_KEY",
    "TEST_STRIPE_SECRET_KEY",
    "TNGO_JOURNEY_ACCOUNT_A_EMAIL",
    "TNGO_JOURNEY_ACCOUNT_B_EMAIL",
  ]);
  const missing = inspectSecrets({});
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missing, REQUIRED_SECRETS);
  const present = inspectSecrets({
    TEST_CLERK_PUBLISHABLE_KEY: "pk_test_unit",
    TEST_CLERK_SECRET_KEY: "sk_test_unit",
    TEST_STRIPE_SECRET_KEY: "sk_test_unit",
    TNGO_JOURNEY_ACCOUNT_A_EMAIL: "a@example.com",
    TNGO_JOURNEY_ACCOUNT_B_EMAIL: "b@example.com",
  });
  assert.equal(present.ok, true);
  assert.deepEqual(inspectSecrets({
    TEST_CLERK_PUBLISHABLE_KEY: "pk_live_unit",
    TEST_CLERK_SECRET_KEY: "sk_live_unit",
    TEST_STRIPE_SECRET_KEY: "sk_live_unit",
    TNGO_JOURNEY_ACCOUNT_A_EMAIL: "a@example.com",
    TNGO_JOURNEY_ACCOUNT_B_EMAIL: "a@example.com",
  }).rejected, [
    "TEST_CLERK_PUBLISHABLE_KEY",
    "TEST_CLERK_SECRET_KEY",
    "TEST_STRIPE_SECRET_KEY",
    "TNGO_JOURNEY_ACCOUNTS_MUST_DIFFER",
  ]);
  const source = readFileSync(new URL("../e2e/customer-journeys/support/secrets.mjs", import.meta.url), "utf8");
  assert.equal(source.includes("console.log(env"), false);
  assert.equal(source.includes("SOAK_SECRETS_PRESENT"), true);
});

test("stripe guard refuses live keys and live charges before any payment call", async () => {
  assert.equal(stripeKeyProblem("sk_test_unit"), null);
  assert.equal(stripeKeyProblem("rk_test_unit"), null);
  assert.equal(stripeKeyProblem("sk_live_unit"), "live-key");
  assert.equal(stripeKeyProblem(""), "missing");
  assert.deepEqual(stripeChargeProblems([{ livemode: false, paid: true }]), []);
  assert.deepEqual(stripeChargeProblems([{ livemode: true, paid: true }]), ["live charge seen"]);
  assert.equal(checkoutResponseProblem({
    checkout: { mode: "test", url: "https://checkout.stripe.com/c/pay/cs_test_unit" },
    redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_unit",
  }), null);
  assert.equal(checkoutResponseProblem({ checkout: { mode: "live" }, redirectUrl: "https://checkout.stripe.com/c/pay/cs_live_unit" }), "checkout mode is not test");
  assert.match(checkoutResponseProblem({ checkout: { mode: "test" }, redirectUrl: "https://tngo.tv/pay" }), /not Stripe/);
  let called = false;
  await assert.rejects(readStripeTestProof("sk_live_unit", async () => {
    called = true;
    return new Response("{}");
  }), /live-key/);
  assert.equal(called, false);
  const proof = await readStripeTestProof("sk_test_unit", async () => Response.json({ data: [{ id: "ch_test_unit", livemode: false, paid: false }] }));
  assert.equal(proof.livemode, false);
  assert.equal(proof.latestChargeId, "ch_test_unit");
  await assert.rejects(
    readStripeTestProof("sk_test_unit", async () => Response.json({ data: [{ id: "ch_live_unit", livemode: true, paid: true }] })),
    /live or non-test/,
  );
});

test("one account snapshot cannot contain the other account", () => {
  const left = {
    email: "a@example.com",
    userId: "user_a",
    orderIds: ["order_a"],
    pageText: "Signed in as a@example.com",
    billingMode: "test",
    billingStatus: 200,
    crossOrderStatuses: [{ status: 404 }],
  };
  const right = {
    email: "b@example.com",
    userId: "user_b",
    orderIds: ["order_b"],
    pageText: "Signed in as b@example.com",
    billingMode: "test",
    billingStatus: 200,
    crossOrderStatuses: [{ status: 404 }],
  };
  assert.deepEqual(isolationProblems(left, right), []);
  assert.ok(isolationProblems(left, { ...right, pageText: "Signed in as a@example.com" }).includes("account B page shows account A email"));
  assert.ok(isolationProblems(left, { ...right, orderIds: ["order_a"] }).includes("both accounts list the same order"));
  assert.ok(isolationProblems(left, { ...right, billingMode: "live" }).includes("account B billing is not test mode"));
  assert.ok(isolationProblems(left, { ...right, crossOrderStatuses: [{ status: 200 }] }).includes("account B read an order that belongs to account A"));
});

test("soak summary reports pass rate, slowest steps and redacted failures", () => {
  const summary = summarizeSoak([{
    suites: [{
      title: "journeys.spec.mjs",
      specs: [
        { title: "age gate", tests: [{ results: [{ status: "passed", duration: 10, steps: [{ title: "Confirm age", duration: 40 }] }] }] },
        { title: "play a film on desktop", tests: [{ results: [{ status: "passed", duration: 20, steps: [{ title: "Play film", duration: 90 }] }] }] },
        { title: "sign in", tests: [{ results: [{ status: "failed", duration: 30, error: { message: "Sign-in failed for a@example.com sk_test_unitsecret" } }] }] },
      ],
    }],
  }]);
  assert.equal(summary.passed, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.finished, 3);
  assert.ok(Math.abs(summary.passRate - (2 / 3)) < 1e-12);
  assert.equal(summary.slowestSteps[0].title.includes("Play film"), true);
  assert.equal(summary.slowestSteps[0].duration, 90);
  assert.equal(summary.failures[0].message.includes("a@example.com"), false);
  assert.equal(summary.failures[0].message.includes("sk_test_unitsecret"), false);
  assert.equal(summary.failures[0].message.includes("[redacted-email]"), true);
  assert.equal(summary.failures[0].message.includes("[redacted]"), true);
  assert.equal(redact("pk_live_abcdefghijklmnopqrstuvwxyz"), "[redacted]");
  const empty = summarizeSoak([{}]);
  assert.equal(empty.finished, 0);
  assert.equal(empty.passRate, null);
});

test("the undersize studio probe is a 320 by 240 file and not an upload", () => {
  const args = undersizeFilmArgs("/tmp/undersize-320x240.mp4");
  assert.equal(args.includes("color=c=black:s=320x240:d=1"), true);
  assert.equal(args.at(-1), "/tmp/undersize-320x240.mp4");
});

test("the soak workflow repeats the test site 1000 times and stays off production", () => {
  assert.match(workflow, /contains\(github\.event\.head_commit\.message, '\[soak-test\]'\)/);
  assert.match(workflow, /--repeat-each=1000/);
  assert.match(workflow, /--shard=\$\{\{ matrix\.shard \}\}\/10/);
  assert.match(workflow, /--workers=4/);
  assert.match(workflow, /TNGO_JOURNEY_BASE_URL: https:\/\/tngotv\.com/);
  assert.equal(workflow.includes("workflow_dispatch"), false);
  assert.equal(workflow.includes("tngo.tv"), false);
  assert.equal(workflow.includes("boston"), false);
  assert.equal(workflow.includes("[release-tngo]"), false);
  assert.match(workflow, /node e2e\/customer-journeys\/support\/secrets\.mjs/);
  assert.match(workflow, /node e2e\/customer-journeys\/support\/report\.mjs/);
  const directory = mkdtempSync(join(tmpdir(), "tngo-soak-report-"));
  const reportPath = join(directory, "results-1.json");
  writeFileSync(reportPath, JSON.stringify({ suites: [{ specs: [{ title: "age gate", tests: [{ results: [{ status: "passed", duration: 5, steps: [{ title: "Confirm age", duration: 5 }] }] }] }] }] }));
  const loaded = summarizeSoak(JSON.parse(readFileSync(reportPath, "utf8")).suites ? [JSON.parse(readFileSync(reportPath, "utf8"))] : []);
  assert.equal(loaded.passed, 1);
  assert.equal(loaded.passRate, 1);
});
