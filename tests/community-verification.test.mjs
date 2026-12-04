import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const name of ["0040_community_member_profiles", "0041_community_verification"])
    raw.exec(await readFile(`drizzle/${name}.sql`, "utf8"));
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return { meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } };
    }
  }
  let tail = Promise.resolve();
  const db = {
    prepare: (sql) => new Statement(sql),
    batch(statements) {
      const task = tail.then(async () => {
        raw.exec("BEGIN IMMEDIATE");
        try {
          const results = [];
          for (const statement of statements) results.push(await statement.run());
          raw.exec("COMMIT");
          return results;
        } catch (error) {
          raw.exec("ROLLBACK");
          throw error;
        }
      });
      tail = task.catch(() => {});
      return task;
    },
  };

  const domain = await load("lib/domain/community-verification.ts");
  const { verificationQueue } = await load("lib/server/studio-verification-queue.ts", {
    ...domain,
    getD1: () => ({
      ...db,
      batch: (statements) => Promise.all(statements.map((statement) => statement.all())),
    }),
  });
  const service = await load("lib/server/community-verification.ts", {
    ...(await load("lib/server/community-verification-state.ts")),
    getD1: () => db,
    ...domain,
  });
  raw
    .prepare("INSERT INTO community_member_profiles VALUES (?,'Member','', '[]',1,?,?)")
    .run("member", "2026-01-01", "2026-01-01");
  const approval = (version = 1) => ({
    version,
    decision: "approved",
    method: "assisted_identity_review",
    evidenceReference: "review_opaque_123",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    confirmedCheck: true,
  });
  return { raw, verificationQueue, service, domain, approval };
}
test("profile required; strict request CAS prevents concurrent duplicate records and audits", async () => {
  const f = await fixture();
  try {
    assert.equal((await f.service.getCommunityVerification("member")).status, "not_requested");
    for (const invalid of [null, [], 1, "text", {}, { version: 0, verified: true }])
      await assert.rejects(
        f.service.requestCommunityVerification("member", invalid),
        (e) => e.code === "VERIFICATION_INVALID",
      );
    await assert.rejects(
      f.service.requestCommunityVerification("other", { version: 0 }),
      (e) => e.code === "VERIFICATION_PROFILE_REQUIRED",
    );
    const outcomes = await Promise.allSettled([
      f.service.requestCommunityVerification("member", { version: 0 }),
      f.service.requestCommunityVerification("member", { version: 0 }),
    ]);
    assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM community_verifications").get().n, 1);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM community_verification_audit").get().n, 1);
    await assert.rejects(
      f.service.requestCommunityVerification("member", { version: 1 }),
      (e) => e.code === "VERIFICATION_CONFLICT",
    );
  } finally {
    f.raw.close();
  }
});
test("approval requires explicit check and opaque evidence; members never see evidence or reviewer", async () => {
  const f = await fixture();
  try {
    await f.service.requestCommunityVerification("member", { version: 0 });
    for (const change of [
      { confirmedCheck: false },
      { method: "email" },
      { evidenceReference: "https://identity.test/secret" },
      { evidenceReference: "user@example.test" },
      { expiresAt: "invalid" },
      { expiresAt: new Date(Date.now() - 1000).toISOString() },
      { verified: true },
    ])
      await assert.rejects(
        f.service.reviewCommunityVerification("member", "owner", { ...f.approval(), ...change }),
      );
    await assert.rejects(
      f.service.reviewCommunityVerification("member", "member", f.approval()),
      (e) => e.code === "VERIFICATION_SELF_REVIEW",
    );
    const result = await f.service.reviewCommunityVerification("member", "owner", f.approval());
    assert.equal(result.verified, true);
    assert.equal(result.method, "assisted_identity_review");
    assert.equal(result.version, 2);
    for (const object of [
      result,
      await f.service.getCommunityVerification("member"),
      await f.verificationQueue("approved", 0),
    ]) {
      assert.equal(JSON.stringify(object).includes("review_opaque_123"), false);
      assert.equal(JSON.stringify(object).includes("reviewerAccountId"), false);
    }
    const audit = f.raw.prepare("SELECT * FROM community_verification_audit WHERE version=2").get();
    assert.equal(audit.actor_account_id, "owner");
    assert.equal(audit.evidence_reference, "review_opaque_123");
  } finally {
    f.raw.close();
  }
});
test("concurrent review has exactly one winner and audit; rejection can be requested again", async () => {
  const f = await fixture();
  try {
    await f.service.requestCommunityVerification("member", { version: 0 });
    const results = await Promise.allSettled([
      f.service.reviewCommunityVerification("member", "owner", {
        version: 1,
        decision: "rejected",
      }),
      f.service.reviewCommunityVerification("member", "other_owner", f.approval()),
    ]);
    assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
    assert.equal((await f.service.getCommunityVerification("member")).status, "rejected");
    assert.equal(f.raw.prepare("SELECT count(*) n FROM community_verification_audit").get().n, 2);
    assert.equal(
      (await f.service.requestCommunityVerification("member", { version: 2 })).version,
      3,
    );
    await assert.rejects(
      f.service.reviewCommunityVerification("member", "owner", f.approval(1)),
      (e) => e.code === "VERIFICATION_CONFLICT",
    );
  } finally {
    f.raw.close();
  }
});
test("expiry fails closed; revocation removes verified status immediately and stale requests cannot undo it", async () => {
  const f = await fixture();
  try {
    await f.service.requestCommunityVerification("member", { version: 0 });
    const approved = await f.service.reviewCommunityVerification("member", "owner", f.approval());
    const realNow = Date.now;
    try {
      Date.now = () => Date.parse(approved.expiresAt);
      const expired = await f.service.getCommunityVerification("member");
      assert.equal(expired.status, "expired");
      assert.equal(expired.verified, false);
    } finally {
      Date.now = realNow;
    }
    const revoked = await f.service.reviewCommunityVerification("member", "owner", {
      version: 2,
      decision: "revoked",
    });
    assert.equal(revoked.verified, false);
    assert.equal(revoked.status, "revoked");
    await assert.rejects(
      f.service.requestCommunityVerification("member", { version: 2 }),
      (e) => e.code === "VERIFICATION_CONFLICT",
    );
    const pending = await f.service.requestCommunityVerification("member", { version: 3 });
    assert.equal(pending.method, null);
    assert.equal(pending.expiresAt, null);
  } finally {
    f.raw.close();
  }
});
test("audit failure rolls back decision and version", async () => {
  const f = await fixture();
  try {
    await f.service.requestCommunityVerification("member", { version: 0 });
    f.raw.exec(
      "CREATE TRIGGER fail_audit BEFORE INSERT ON community_verification_audit BEGIN SELECT RAISE(ABORT,'fixture audit unavailable'); END",
    );
    await assert.rejects(
      f.service.reviewCommunityVerification("member", "owner", f.approval()),
      /fixture audit unavailable/,
    );
    const record = await f.service.getCommunityVerification("member");
    assert.equal(record.version, 1);
    assert.equal(record.status, "pending");
  } finally {
    f.raw.close();
  }
});

test("review pagination reaches approved members beyond 100 pending requests and permits revocation", async () => {
  const f = await fixture();
  try {
    await f.service.requestCommunityVerification("member", { version: 0 });
    await f.service.reviewCommunityVerification("member", "owner", f.approval());
    for (let i = 0; i < 105; i++) {
      const account = "pending_" + String(i).padStart(3, "0");
      f.raw
        .prepare("INSERT INTO community_member_profiles VALUES (?,'Member','', '[]',1,?,?)")
        .run(account, "2026-01-01", "2026-01-01");
      await f.service.requestCommunityVerification(account, { version: 0 });
    }
    const rows = [];
    for (let offset = 0; offset < 106; offset += 25)
      rows.push(...(await f.verificationQueue("all", offset)).requests);
    assert.equal(rows.length, 106);
    assert.equal(new Set(rows.map((row) => row.accountUserId)).size, 106);
    const approved = (await f.verificationQueue("approved", 0)).requests;
    assert.equal(approved.length, 1);
    assert.equal(approved[0].accountUserId, "member");
    const revoked = await f.service.reviewCommunityVerification(
      approved[0].accountUserId,
      "owner",
      { version: approved[0].version, decision: "revoked" },
    );
    assert.equal(revoked.status, "revoked");
    assert.equal(revoked.verified, false);
    assert.deepEqual((await f.verificationQueue("all", 200)).requests, []);
    for (const invalid of [-1, 0.5, 1000001, "100", NaN])
      await assert.rejects(
        f.verificationQueue("all", invalid),
        (e) => e.code === "VERIFICATION_INVALID",
      );
  } finally {
    f.raw.close();
  }
});

test("migration is retryable and compatible with simple semicolon statement splitting", async () => {
  const raw = new DatabaseSync(":memory:");
  try {
    raw.exec(await readFile("drizzle/0040_community_member_profiles.sql", "utf8"));
    const sql = await readFile("drizzle/0041_community_verification.sql", "utf8");
    for (let retry = 0; retry < 2; retry++)
      for (const part of sql.split(";")) if (part.trim()) raw.exec(part);
    assert.equal(
      raw.prepare("SELECT count(*) n FROM sqlite_master WHERE type='trigger'").get().n,
      0,
    );
  } finally {
    raw.close();
  }
});
test("mutation failure rolls back its preceding audit append", async () => {
  const f = await fixture();
  try {
    await f.service.requestCommunityVerification("member", { version: 0 });
    f.raw.exec(
      "CREATE TRIGGER fail_mutation BEFORE UPDATE ON community_verifications BEGIN SELECT RAISE(ABORT,'fixture mutation unavailable'); END",
    );
    await assert.rejects(
      f.service.reviewCommunityVerification("member", "owner", f.approval()),
      /fixture mutation unavailable/,
    );
    assert.equal(f.raw.prepare("SELECT count(*) n FROM community_verification_audit").get().n, 1);
    assert.equal((await f.service.getCommunityVerification("member")).status, "pending");
  } finally {
    f.raw.close();
  }
});
