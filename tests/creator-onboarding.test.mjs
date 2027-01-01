import { asCustomer } from "./helpers/customer-context.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
test("creator intake stores private D1 applications, encrypts payouts and makes zero provider calls", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const legacy = await load("lib/domain/creator-signup.ts");
  const domain = await load("lib/domain/creator-onboarding.ts", legacy);
  const crypto = await load("lib/server/crypto.ts");
  const envelope = await load("lib/server/channel-secret-envelope.ts", {
    ...crypto,
    env: {
      TNGO_SOCIAL_TOKEN_KEK_V1: Buffer.from(
        globalThis.crypto.getRandomValues(new Uint8Array(32)),
      ).toString("base64url"),
    },
  });
  const auth = await load("lib/server/brand-studio.ts", f.deps);
  const service = await load("lib/server/creator-onboarding-applications.ts", {
    ...f.deps,
    ...domain,
    ...crypto,
    ...envelope,
    ...auth,
  });
  const input = {
    ...domain.EMPTY_CREATOR_APPLICATION,
    displayName: "Local creator",
    handle: "local-creator",
    country: "South Africa",
    channelName: "Local channel",
    about: "Creator films",
    accountHolder: "Private holder",
    bankAccount: "private-bank-details",
    taxInformation: "private-tax-details",
    consentConfirmed: true,
  };
  const submit = (body = input, headers = {}, id = "trigger:user_creator", target = service) =>
    asCustomer("creator@fixture.test", id, () =>
      target.submitCreatorApplication(
        new Request("https://fixture.test/api/v1/creator-onboarding", {
          method: "POST",
          headers: {
            origin: "https://fixture.test",
            "content-type": "application/json",
            "idempotency-key": "creator-application-local-123",
            ...headers,
          },
          body: JSON.stringify(body),
        }),
      ),
    );
  assert.equal((await submit(input, {}, "")).status, 401);
  assert.equal((await submit(input, { origin: "https://attacker.test" })).status, 403);
  assert.equal((await submit({ ...input, role: "owner" })).status, 400);
  const before = f.raw.prepare("SELECT count(*) n FROM channels").get().n;
  const originalFetch = globalThis.fetch;
  let externalCalls = 0;
  let result;
  globalThis.fetch = async () => {
    externalCalls++;
    throw Error("External providers are disabled in this check");
  };
  try {
    result = await submit();
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(externalCalls, 0);
  assert.equal(result.status, 201, await result.clone().text());
  const receipt = await result.json();
  assert.equal(receipt.status, "pending_review");
  assert.equal(receipt.studioPath, null);
  assert.ok(!JSON.stringify(receipt).includes("private-bank-details"));
  const row = f.raw
    .prepare("SELECT * FROM creator_onboarding_applications WHERE id=?")
    .get(receipt.reference);
  assert.ok(!JSON.stringify(row).includes("private-bank-details"));
  assert.ok(!JSON.stringify(row).includes("private-tax-details"));
  const payout = await envelope.openChannelSecret(
    {
      organizationId: "org_tngo",
      channelId: row.id,
      provider: "creator_onboarding",
      subjectId: row.account_user_id,
      purpose: "payout_details",
      version: 1,
    },
    JSON.parse(row.payout_envelope_json),
  );
  assert.equal(payout.bankAccount, input.bankAccount);
  assert.equal((await submit()).status, 200);
  assert.equal((await submit({ ...input, about: "Changed" })).status, 409);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_onboarding_applications").get().n, 1);
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM channels").get().n,
    before,
    "application never grants channel roles or publication",
  );
  const unconfigured = await load("lib/server/creator-onboarding-applications.ts", {
    ...f.deps,
    ...domain,
    ...crypto,
    ...auth,
    channelSecretEncryptionConfigured: () => false,
  });
  assert.equal(
    (await submit({ ...input, handle: "other-creator" }, {}, "trigger:user_other", unconfigured))
      .status,
    503,
  );
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM creator_onboarding_applications").get().n,
    1,
    "missing encryption cannot store payout data",
  );
});
