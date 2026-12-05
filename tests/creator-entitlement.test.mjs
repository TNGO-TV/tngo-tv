// Task 10: Creator channels are a paid service. Submitting films for review and
// releasing them publicly require a verified, paid USD 100 subscription period.
import assert from "node:assert/strict";
import test from "node:test";
import { fixture } from "./support/creator-submission-fixture.mjs";
import { payCreatorChannel } from "./support/creator-paid-subscription-fixture.mjs";
import { verifiedFilmReleaseFixture } from "./helpers/verified-film-release-fixture.mjs";
import { insert } from "./helpers/studios-fixture.mjs";

const now = () => Math.floor(Date.now() / 1000);
const rows = (raw) =>
  JSON.stringify([
    raw
      .prepare("SELECT id,status,version,submitted_revision FROM creator_submissions ORDER BY id")
      .all(),
    raw.prepare("SELECT count(*) n FROM creator_submission_events").get(),
    raw
      .prepare(
        "SELECT count(*) n FROM channel_audit_events WHERE action='creator_submission.submit'",
      )
      .get(),
  ]);

async function readyDraft(t, paid, subscription) {
  const f = await fixture(t, { channelType: "creator", paid });
  if (subscription) payCreatorChannel(f.raw, f.channel.id, subscription);
  f.media();
  const item = await f.save(await f.create());
  return { f, item };
}

test("entitlement SQL accepts only a provider-active, paid, current, undisputed, not fully refunded period", async (t) => {
  const cases = [
    ["paid current period", {}, true],
    ["cancel at period end keeps the paid period", { cancelAtPeriodEnd: 1 }, true],
    ["partial refund keeps access", { refunded: 2500 }, true],
    ["unpaid open invoice", { invoiceStatus: "open" }, false],
    ["uncollectible invoice", { invoiceStatus: "uncollectible" }, false],
    ["provider past due", { status: "past_due" }, false],
    ["provider canceled", { status: "canceled" }, false],
    ["disputed payment", { disputed: 1 }, false],
    ["fully refunded", { refunded: 10000 }, false],
    ["period ended", { start: now() - 40 * 86400, end: now() - 10 * 86400 }, false],
    ["period not started", { start: now() + 86400, end: now() + 31 * 86400 }, false],
  ];
  for (const [name, options, expected] of cases)
    await t.test(name, async (t) => {
      const f = await fixture(t, { channelType: "creator", paid: false });
      payCreatorChannel(f.raw, f.channel.id, options);
      const entitlement = await f.deps.getCreatorEntitlement(f.db, f.channel.id);
      assert.equal(entitlement.active, expected);
      if (expected) assert.ok(entitlement.periodEnd > now());
      else assert.equal(entitlement.periodEnd, null);
    });
});

test("another channel's paid subscription does not entitle this Creator", async (t) => {
  const f = await fixture(t, { channelType: "creator", paid: false });
  insert(f.raw, "channels", {
    id: "second_creator",
    organization_id: "org_tngo",
    slug: "second-creator",
    name: "Second",
    channel_type: "creator",
    verification_status: "verified",
    publishing_status: "active",
  });
  payCreatorChannel(f.raw, "second_creator");
  assert.equal((await f.deps.getCreatorEntitlement(f.db, f.channel.id)).active, false);
  assert.equal((await f.deps.getCreatorEntitlement(f.db, "second_creator")).active, true);
});

for (const [name, subscription] of [
  ["no subscription", null],
  ["an unpaid invoice", { invoiceStatus: "open" }],
  ["an ended period", { start: now() - 40 * 86400, end: now() - 10 * 86400 }],
]) {
  test(`a Creator with ${name} keeps drafts but cannot submit for review`, async (t) => {
    const { f, item } = await readyDraft(t, false, subscription);
    const before = rows(f.raw);
    const result = await f.patch(item, "submit");
    assert.equal(result.response.status, 402, JSON.stringify(result.data));
    assert.equal(result.data.error, "CREATOR_SUBSCRIPTION_REQUIRED", JSON.stringify(result.data));
    assert.equal(rows(f.raw), before, "a refused submission writes nothing");
    const saved = await f.save(item, { title: "Still editable while unpaid" });
    assert.equal(saved.status, "draft");
  });
}

test("a paid Creator submits normally", async (t) => {
  const { f, item } = await readyDraft(t, true);
  const result = await f.patch(item, "submit");
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.item.status, "submitted");
});

test("a payment dispute landing between the check and the write blocks the submission atomically", async (t) => {
  const { f, item } = await readyDraft(t, true);
  const before = rows(f.raw);
  f.beforeBatch(() =>
    f.raw.exec("UPDATE creator_subscription_invoices SET disputed=1,version=version+1"),
  );
  const result = await f.patch(item, "submit");
  assert.equal(result.response.status, 409, JSON.stringify(result.data));
  assert.equal(rows(f.raw), before);
});

test("non-Creator channels are not subscription gated", async (t) => {
  const f = await fixture(t, { paid: false });
  f.media();
  const item = await f.save(await f.create());
  assert.equal((await f.patch(item, "submit")).response.status, 200);
});

test("release requires a paid current period and reports it in readiness", async (t) => {
  const f = await verifiedFilmReleaseFixture(t);
  const ready = await f.publication.getCreatorPublication(f.item.id);
  assert.equal(ready.subscriptionActive, true);
  f.raw.exec("UPDATE creator_subscription_invoices SET disputed=1,version=version+1");
  const lapsed = await f.publication.getCreatorPublication(f.item.id);
  assert.equal(lapsed.subscriptionActive, false);
  assert.equal(lapsed.ready, false);
  await assert.rejects(
    f.call("publish"),
    (e) => e.code === "CREATOR_SUBSCRIPTION_REQUIRED" && e.status === 402,
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n, 0);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM channel_audit_events WHERE action='creator_media.published'")
      .get().n,
    0,
  );
});

test("withdrawing an existing release stays possible after payment lapses", async (t) => {
  const f = await verifiedFilmReleaseFixture(t);
  await f.call("publish");
  f.raw.exec("UPDATE creator_subscription_invoices SET disputed=1,version=version+1");
  const withdrawn = await f.call("withdraw");
  assert.equal(withdrawn.status, "withdrawn");
});
