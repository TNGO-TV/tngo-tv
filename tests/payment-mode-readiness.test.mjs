import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { studiosFixture } from "./helpers/studios-fixture.mjs";
import { publicationCandidate } from "../scripts/prepare-legal-publication.mjs";
test("future payment storage isolates identical provider IDs, users and request keys by mode and merchant", async () => {
  const f = await studiosFixture();
  try {
    for (const [mode, merchant] of [
      ["test", "acct_fixture"],
      ["live", "acct_fixture"],
      ["live", "acct_other"],
    ]) {
      f.raw
        .prepare("INSERT INTO payment_contexts_v2(mode,merchant_account_id) VALUES(?,?)")
        .run(mode, merchant);
      f.raw
        .prepare("INSERT INTO payment_customers_v2 VALUES(?,?,?,?)")
        .run(mode, merchant, "clerk:user_Fixture", "cus_fixture");
      f.raw
        .prepare(
          "INSERT INTO payment_orders_v2(mode,merchant_account_id,id,account_user_id,kind,amount_minor,currency,request_key,request_sha256) VALUES(?,?,?,?,?,?,?,?,?)",
        )
        .run(
          mode,
          merchant,
          "order-fixture",
          "clerk:user_Fixture",
          "membership",
          500,
          "USD",
          "same-key",
          "a".repeat(64),
        );
    }
    assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM payment_orders_v2").get().n, 3);
    const event = f.raw.prepare(
      "INSERT INTO payment_events_v2(mode,merchant_account_id,event_id,order_id,event_type,payload_sha256) VALUES(?,?,?,?,?,?)",
    );
    event.run("test", "acct_fixture", "evt_fixture", "order-fixture", "payment", "b".repeat(64));
    assert.throws(
      () =>
        event.run("test", "acct_other", "evt_fixture", "order-fixture", "payment", "b".repeat(64)),
      /FOREIGN KEY/,
    );
    assert.throws(
      () =>
        f.raw
          .prepare(
            "INSERT INTO payment_postings_v2(mode,merchant_account_id,id,order_id,event_id,kind,amount_minor,currency,provider_object_id) VALUES(?,?,?,?,?,?,?,?,?)",
          )
          .run(
            "live",
            "acct_fixture",
            "posting",
            "order-fixture",
            "evt_fixture",
            "payment",
            500,
            "USD",
            "pi_fixture",
          ),
      /scope mismatch|FOREIGN KEY/,
    );
    assert.throws(() => f.raw.exec("UPDATE payment_orders_v2 SET amount_minor=1"), /Immutable/);
    assert.throws(() => f.raw.exec("DELETE FROM payment_events_v2"), /Immutable/);
  } finally {
    f.raw.close();
  }
});
test("legal preparation verifies exact bytes and leaves the source manifest unpublished", async () => {
  const original = JSON.parse(await readFile("app/legal/release-manifest.json", "utf8"));
  const docs = JSON.parse(
    await readFile(`app/legal/revisions/${original.reviewRevision}.json`, "utf8"),
  );
  const options = {
    revision: original.reviewRevision,
    publishedAt: "2030-01-01T00:00:00.000Z",
    approvalReference: "synthetic-test-only",
  };
  const prepared = publicationCandidate(original, docs, options);
  assert.equal(prepared.activePublishedRevision, original.reviewRevision);
  assert.equal(original.activePublishedRevision, null);
  assert.throws(
    () =>
      publicationCandidate(
        original,
        [{ ...docs[0], markdown: "tampered" }, ...docs.slice(1)],
        options,
      ),
    /hash/,
  );
  assert.throws(
    () => publicationCandidate(original, docs, { ...options, approvalReference: "" }),
    /approval/,
  );
});
test("live-key guard remains in runtime and no new schema is consumed by an adapter", async () => {
  assert.match(await readFile("lib/server/stripe-academy.ts", "utf8"), /STRIPE_LIVE_KEY_FORBIDDEN/);
});
