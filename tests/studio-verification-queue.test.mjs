import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("verification pages count statuses and return oldest requests first across page boundaries", async (t) => {
  const { raw, db } = await d1Fixture(t);
  const { CommunityVerificationError } = await loadD1Module("lib/domain/community-verification.ts");
  const { verificationQueue } = await loadD1Module("lib/server/studio-verification-queue.ts", {
    getD1: () => ({
      ...db,
      batch: (statements) => Promise.all(statements.map((statement) => statement.all())),
    }),
    CommunityVerificationError,
  });
  const profile = raw.prepare(
    "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES(?, 'Member',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
  );
  const pending = raw.prepare(
    "INSERT INTO community_verifications(account_user_id,status,version,requested_at) VALUES(?,'pending',1,?)",
  );
  for (let i = 29; i >= 0; i--) {
    const id = String(i).padStart(2, "0");
    profile.run(id);
    pending.run(id, i < 10 ? "2026-02-01" : "2026-01-01");
  }
  profile.run("expired");
  raw
    .prepare(
      "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES('expired','approved',1,'2020-01-01','2020-01-02','reviewer','assisted_identity_review','case_0001','2020-02-01')",
    )
    .run();
  const first = await verificationQueue("pending", 0),
    last = await verificationQueue("pending", 25);
  assert.equal(first.requests.length, 25);
  assert.equal(first.requests[0].accountUserId, "10");
  assert.deepEqual(
    last.requests.map((item) => item.accountUserId),
    ["05", "06", "07", "08", "09"],
  );
  assert.equal(first.counts.all, 31);
  assert.equal(first.total, 30);
  assert.equal(first.counts.expired, 1);
  assert.equal((await verificationQueue("expired", 0)).requests[0].status, "expired");
  assert.deepEqual((await verificationQueue("revoked", 0)).requests, []);
  await assert.rejects(() => verificationQueue("unknown", 0), CommunityVerificationError);
  await assert.rejects(() => verificationQueue("pending", -1), CommunityVerificationError);
});
