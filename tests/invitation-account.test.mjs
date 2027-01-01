import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load, studiosFixture, insert } from "./helpers/studios-fixture.mjs";
class BrandStudioInputError extends Error {}
async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE account_erasure_acknowledgements(account_user_id TEXT PRIMARY KEY,vault_purged_at TEXT,issuer_deleted_at TEXT,sessions_revoked_at TEXT,acknowledged_at TEXT);
 CREATE TABLE social_profiles(id TEXT PRIMARY KEY,account_user_id TEXT,name TEXT,bio TEXT,privacy TEXT,status TEXT,settings_json TEXT DEFAULT '{}',interests_json TEXT,updated_at TEXT);
 CREATE TABLE social_blocks(blocker_id TEXT,blocked_id TEXT);
 CREATE TABLE devices(user_email TEXT,status TEXT,updated_at TEXT,account_user_id TEXT);
 CREATE TABLE channel_memberships(account_user_id TEXT,status TEXT,revoked_by TEXT,revoked_at TEXT,revocation_reason TEXT,version INTEGER,updated_at TEXT,CHECK(status<>'revoked' OR (revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND revocation_reason IS NOT NULL)));
 CREATE TABLE organization_memberships(user_email TEXT,status TEXT,account_user_id TEXT);
 CREATE TABLE invitations(id TEXT,accepted_user_id TEXT,email TEXT,role TEXT,status TEXT,created_at TEXT,accepted_at TEXT);
 CREATE TABLE invitation_waitlist(email TEXT);
 CREATE TABLE invitation_delivery_queue(email TEXT);
 CREATE TABLE community_member_profiles(account_user_id TEXT);
 CREATE TABLE community_verifications(account_user_id TEXT);
 CREATE TABLE community_verification_audit(account_user_id TEXT);
 INSERT INTO social_profiles VALUES('profile-one','clerk:user_one','Member','Personal bio','public','active','{}','[]','now'),('profile-two','clerk:user_two','Other','Other bio','public','active','{}','[]','now');
 INSERT INTO devices VALUES('one@fixture.invalid','active','now','clerk:user_one'),('two@fixture.invalid','active','now','clerk:user_two');
 INSERT INTO channel_memberships VALUES('clerk:user_one','active',NULL,NULL,NULL,1,'now');
 INSERT INTO organization_memberships VALUES('one@fixture.invalid','active','clerk:user_one');`);
  raw.exec(await readFile(new URL("../drizzle/0103_member_accounts.sql", import.meta.url), "utf8"));
  raw.exec(
    await readFile(
      new URL("../drizzle/0105_account_profile_preferences.sql", import.meta.url),
      "utf8",
    ),
  );
  raw.exec(
    await readFile(
      new URL("../drizzle/0106_account_social_preferences.sql", import.meta.url),
      "utf8",
    ),
  );
  class S {
    constructor(sql, args = []) {
      Object.assign(this, { sql, args });
    }
    bind(...args) {
      return new S(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return raw.prepare(this.sql).run(...this.args);
    }
  }
  const db = {
    prepare: (sql) => new S(sql),
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const results = [];
        for (const s of statements) results.push({ meta: await s.run() });
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const accountData = await load("lib/server/account-data.ts");
  const crypto = await load("lib/server/crypto.ts"),
    deletion = await load("lib/server/account-deletion.ts", {
      ...crypto,
      ...accountData,
      eraseSocialChats: async () => {},
      eraseSocialAccount: async (userId) => {
        raw.prepare("DELETE FROM social_profiles WHERE account_user_id=?").run(userId);
      },
    }),
    preferences = await load("lib/server/account-preferences.ts", { BrandStudioInputError });
  return { raw, db, deletion, preferences };
}
const acknowledged = async (accountUserId) => ({
  accountUserId,
  vaultPurged: true,
  issuerDeleted: true,
  sessionsRevoked: true,
});
const user = { accountUserId: "clerk:user_one", email: "one@fixture.invalid" };
test("preferences synchronize privacy and notifications; unblock only affects own block", async () => {
  const f = await fixture();
  f.raw.exec(
    "INSERT INTO social_blocks VALUES('profile-one','profile-two'),('profile-two','profile-one');",
  );
  const notifications = { email: false, follow: false, reply: true, upload: true, course: true };
  await f.preferences.saveAccountPreferences(f.db, user.accountUserId, {
    privacy: "private",
    notifications,
  });
  assert.equal(
    (await f.preferences.readAccountPreferences(f.db, user.accountUserId)).privacy,
    "private",
  );
  assert.equal(
    f.raw.prepare("SELECT privacy FROM social_profiles WHERE id='profile-two'").get().privacy,
    "public",
  );
  await f.preferences.unblockAccount(f.db, user.accountUserId, "profile-two");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_blocks").get().n, 1);
  assert.equal(
    JSON.parse(
      f.raw.prepare("SELECT settings_json FROM social_profiles WHERE id='profile-one'").get()
        .settings_json,
    ).notifications.follow,
    false,
  );
  f.raw.close();
});
test("deletion disables access before Clerk acknowledgement and retries without resetting deadline", async () => {
  const f = await fixture();
  const first = await f.deletion.requestAccountDeletion(f.db, user, async () => {
    throw Error("unavailable");
  });
  assert.equal(first.pending, true);
  assert.equal(
    f.raw.prepare("SELECT status FROM social_profiles WHERE id='profile-one'").get().status,
    "deleted",
  );
  assert.equal(
    f.raw.prepare("SELECT status FROM devices WHERE user_email=?").get(user.email).status,
    "revoked",
  );
  assert.equal(f.raw.prepare("SELECT status FROM channel_memberships").get().status, "revoked");
  const deadline = f.raw.prepare("SELECT purge_after FROM account_deletions").get().purge_after;
  let deletedId;
  await f.deletion.requestAccountDeletion(f.db, user, async (id) => {
    deletedId = id;
    return acknowledged(id);
  });
  assert.equal(deletedId, user.accountUserId);
  assert.equal(
    f.raw.prepare("SELECT purge_after FROM account_deletions").get().purge_after,
    deadline,
  );
  assert.ok(f.raw.prepare("SELECT clerk_deleted_at FROM account_deletions").get().clerk_deleted_at);
  assert.equal(
    f.raw.prepare("SELECT status FROM social_profiles WHERE id='profile-two'").get().status,
    "active",
  );
  f.raw.close();
});
test("30-day private purge removes owned PII, preserves other accounts and never falsely marks full purge", async () => {
  const f = await fixture();
  await f.deletion.requestAccountDeletion(f.db, user, acknowledged);
  f.raw.prepare("INSERT INTO community_member_profiles VALUES(?)").run(user.accountUserId);
  assert.equal((await f.deletion.purgeAccountPrivateData(f.db, user.accountUserId)).purged, false);
  const result = await f.deletion.purgeAccountPrivateData(
    f.db,
    user.accountUserId,
    new Date(Date.now() + 31 * 86400000).toISOString(),
  );
  assert.equal(result.privateDataPurged, true);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM community_member_profiles").get().n, 0);
  assert.equal(f.raw.prepare("SELECT name FROM social_profiles").get().name, "Other");
  assert.equal(f.raw.prepare("SELECT purged_at FROM account_deletions").get().purged_at, null);
  assert.ok(result.pendingDomains.includes("channel_memberships"));
  f.raw.close();
});
test("JSON ZIP has valid local, central and end records and contains the expected account JSON", async () => {
  const { accountJsonZip } = await load("lib/domain/account-zip.ts");
  const zip = accountJsonZip({ account: { id: "one" } }),
    view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const length = view.getUint32(18, true),
    nameLength = view.getUint16(26, true);
  assert.deepEqual(
    JSON.parse(new TextDecoder().decode(zip.slice(30 + nameLength, 30 + nameLength + length))),
    { account: { id: "one" } },
  );
  assert.equal(view.getUint32(30 + nameLength + length, true), 0x02014b50);
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50);
});
test("ordinary invited member purge removes raw identity and completes after Clerk deletion plus thirty days", async () => {
  const f = await fixture();
  f.raw.exec("DELETE FROM channel_memberships;DELETE FROM organization_memberships;");
  await f.deletion.requestAccountDeletion(f.db, user, acknowledged);
  const result = await f.deletion.purgeAccountPrivateData(
    f.db,
    user.accountUserId,
    new Date(Date.now() + 31 * 86400000).toISOString(),
  );
  assert.equal(result.purged, true);
  const tombstone = f.raw.prepare("SELECT * FROM account_deletions").get();
  assert.equal(tombstone.email, "");
  assert.notEqual(tombstone.account_user_id, user.accountUserId);
  assert.match(tombstone.account_user_id, /^deleted_[a-f0-9]{64}$/);
  assert.ok(tombstone.purged_at);
  f.raw.close();
});
test("new Academy learner export and erasure cover related rows without exposing or deleting another learner", async () => {
  const f = await fixture();
  f.raw.exec(`
 DELETE FROM channel_memberships;DELETE FROM organization_memberships;
 CREATE TABLE courses(id TEXT PRIMARY KEY,instructor_user_id TEXT);
 CREATE TABLE enrolments(id TEXT PRIMARY KEY,account_user_id TEXT,course_id TEXT REFERENCES courses(id));
 CREATE TABLE lesson_progress(enrolment_id TEXT REFERENCES enrolments(id),percent INTEGER);
 CREATE TABLE quiz_attempts(id TEXT,enrolment_id TEXT REFERENCES enrolments(id),answers_json TEXT);
 CREATE TABLE certificates(id TEXT,enrolment_id TEXT REFERENCES enrolments(id));
 CREATE TABLE course_reviews(id TEXT,enrolment_id TEXT REFERENCES enrolments(id),body TEXT);
 CREATE TABLE lesson_annotations(account_user_id TEXT,body TEXT);
 CREATE TABLE lesson_resume(account_user_id TEXT,position_ms INTEGER);
 CREATE TABLE course_leads(account_user_id TEXT,email TEXT,message TEXT);
 INSERT INTO courses VALUES('course','clerk:user_instructor');
 INSERT INTO enrolments VALUES('one','clerk:user_one','course'),('two','clerk:user_two','course');
 INSERT INTO lesson_progress VALUES('one',100),('two',50);
 INSERT INTO quiz_attempts VALUES('attempt-one','one','[1]'),('attempt-two','two','[2]');
 INSERT INTO certificates VALUES('certificate-one','one'),('certificate-two','two');
 INSERT INTO course_reviews VALUES('review-one','one','My review'),('review-two','two','Other review');
 INSERT INTO lesson_annotations VALUES('clerk:user_one','My note'),('clerk:user_two','Other note');
 INSERT INTO lesson_resume VALUES('clerk:user_one',42),('clerk:user_two',84);
 INSERT INTO course_leads VALUES('clerk:user_one','one@fixture.invalid','My enquiry'),('clerk:user_two','two@fixture.invalid','Other enquiry');`);
  const accountData = await load("lib/server/account-data.ts"),
    exports = await load("lib/server/account-export.ts", {
      ...accountData,
      socialExport: async () => ({}),
    });
  const data = await exports.exportAccountData(f.db, user);
  assert.equal(data.enrolments.length, 1);
  assert.equal(data.lesson_progress.length, 1);
  assert.equal(data.quiz_attempts.length, 1);
  assert.equal(data.certificates.length, 1);
  assert.equal(data.course_reviews.length, 1);
  assert.ok(!JSON.stringify(data).includes("Other note"));
  await f.deletion.requestAccountDeletion(f.db, user, acknowledged);
  const result = await f.deletion.purgeAccountPrivateData(
    f.db,
    user.accountUserId,
    new Date(Date.now() + 31 * 86400000).toISOString(),
  );
  assert.equal(result.purged, true);
  for (const table of [
    "enrolments",
    "lesson_progress",
    "quiz_attempts",
    "certificates",
    "course_reviews",
    "lesson_annotations",
    "lesson_resume",
    "course_leads",
  ])
    assert.equal(f.raw.prepare(`SELECT count(*) n FROM ${table}`).get().n, 1, table);
  assert.equal(f.raw.prepare("SELECT body FROM lesson_annotations").get().body, "Other note");
  f.raw.close();
});
test("unknown domain JSON containing personal data prevents a false completed purge", async () => {
  const f = await fixture();
  f.raw.exec(
    'DELETE FROM channel_memberships;DELETE FROM organization_memberships;CREATE TABLE financial_evidence(payload_json TEXT);INSERT INTO financial_evidence VALUES(\'{"email":"one@fixture.invalid"}\');',
  );
  await f.deletion.requestAccountDeletion(f.db, user, acknowledged);
  const result = await f.deletion.purgeAccountPrivateData(
    f.db,
    user.accountUserId,
    new Date(Date.now() + 31 * 86400000).toISOString(),
  );
  assert.equal(result.purged, false);
  assert.ok(result.pendingDomains.includes("financial_evidence"));
  assert.equal(f.raw.prepare("SELECT purged_at FROM account_deletions").get().purged_at, null);
  f.raw.close();
});
test("purge batch does not accept a legacy 404 as vault and issuer acknowledgement", async () => {
  const f = await fixture();
  f.raw.exec("DELETE FROM channel_memberships;DELETE FROM organization_memberships;");
  await f.deletion.requestAccountDeletion(f.db, user, async () => {
    throw Error("temporarily unavailable");
  });
  let retried;
  const result = await f.deletion.runAccountPurgeBatch(
    f.db,
    async (id) => {
      retried = id;
      throw Object.assign(Error("already deleted"), { status: 404 });
    },
    new Date(Date.now() + 31 * 86400000).toISOString(),
  );
  assert.equal(retried, user.accountUserId);
  assert.equal(result.identityCompleted, 0);
  assert.equal(result.purged, 0);
  assert.equal(result.remaining, 1);
  const completed = await f.deletion.runAccountPurgeBatch(
    f.db,
    acknowledged,
    new Date(Date.now() + 31 * 86400000).toISOString(),
  );
  assert.equal(completed.identityCompleted, 1);
  assert.equal(completed.purged, 1);
  assert.equal(completed.remaining, 0);
  f.raw.close();
});
test("private account preference and notifications survive later Social onboarding", async () => {
  const f = await fixture(),
    notifications = { email: true, follow: false, reply: false, upload: true, course: true };
  await f.preferences.saveAccountPreferences(f.db, "clerk:user_later", {
    privacy: "private",
    notifications,
  });
  f.raw.exec(
    "INSERT INTO social_profiles VALUES('profile-later','clerk:user_later','Later member','','public','active','{}','[]','now');",
  );
  const profile = f.raw
    .prepare("SELECT privacy,settings_json FROM social_profiles WHERE id='profile-later'")
    .get();
  assert.equal(profile.privacy, "private");
  assert.equal(JSON.parse(profile.settings_json).notifications.follow, false);
  assert.equal(JSON.parse(profile.settings_json).notifications.reply, false);
  f.raw.close();
});
test("saving notifications preserves an existing followers-only profile without introducing a new privacy choice", async () => {
  const f = await fixture();
  f.raw.exec("UPDATE social_profiles SET privacy='followers' WHERE id='profile-one';");
  const notifications = { email: false, follow: true, reply: true, upload: true, course: true };
  await f.preferences.saveAccountPreferences(f.db, user.accountUserId, {
    privacy: "followers",
    notifications,
  });
  assert.equal(
    f.raw.prepare("SELECT privacy FROM social_profiles WHERE id='profile-one'").get().privacy,
    "followers",
  );
  await assert.rejects(
    f.preferences.saveAccountPreferences(f.db, "clerk:user_two", {
      privacy: "followers",
      notifications,
    }),
  );
  f.raw.close();
});
test("account erasure completes against every real base migration and preserves the platform owner", async () => {
  const f = await studiosFixture(),
    member = { accountUserId: "clerk:user_purgeverify", email: "purge-verify@fixture.invalid" },
    bucket = { delete: async () => {} };
  try {
    insert(f.raw, "social_profiles", {
      id: "purge-verify-profile",
      account_user_id: member.accountUserId,
      name: "Member",
      bio: "Private biography",
      status: "active",
      privacy: "public",
    });
    const crypto = await load("lib/server/crypto.ts"),
      accountData = await load("lib/server/account-data.ts"),
      chat = await load("lib/server/chat.ts", { getD1: () => f.db }),
      social = await load("lib/server/social-account-deletion.ts", {
        env: {},
        ...chat,
        getD1: () => f.db,
        getMediaBucket: () => bucket,
        muxSocial: async () => {
          throw Error("No external assets belong to this fixture");
        },
      }),
      deletion = await load("lib/server/account-deletion.ts", {
        ...crypto,
        ...accountData,
        ...social,
      });
    await deletion.requestAccountDeletion(f.db, member, acknowledged);
    const result = await deletion.purgeAccountPrivateData(
      f.db,
      member.accountUserId,
      new Date(Date.now() + 31 * 86400000).toISOString(),
    );
    assert.equal(result.purged, true, JSON.stringify(result));
    assert.equal(
      f.raw
        .prepare("SELECT 1 FROM social_profiles WHERE account_user_id=?")
        .get(member.accountUserId),
      undefined,
    );
    assert.equal(
      f.raw
        .prepare("SELECT status FROM organization_memberships WHERE user_email=?")
        .get(f.auth.actor).status,
      "active",
    );
  } finally {
    f.close();
  }
});
test("comment privacy and Social notification choices are preserved and updated through the same profile record", async () => {
  const f = await fixture();
  f.raw.exec(
    `UPDATE social_profiles SET settings_json='{"comments":"followers","notifications":{"follow":false,"comment":false,"hit":false,"flip":false}}' WHERE id='profile-one';`,
  );
  const initial = await f.preferences.readAccountPreferences(f.db, user.accountUserId);
  assert.equal(initial.comments, "followers");
  assert.equal(initial.notifications.follow, false);
  assert.equal(initial.notifications.comment, false);
  const notifications = { email: true, follow: false, reply: true, upload: true, course: true };
  await f.preferences.saveAccountPreferences(f.db, user.accountUserId, {
    privacy: "private",
    notifications,
  });
  let stored = JSON.parse(
    f.raw.prepare("SELECT settings_json FROM social_profiles WHERE id='profile-one'").get()
      .settings_json,
  );
  assert.equal(stored.comments, "followers");
  assert.equal(stored.notifications.hit, false);
  assert.equal(stored.notifications.flip, false);
  f.raw.exec("UPDATE social_profiles SET status='banned' WHERE id='profile-one';");
  await f.preferences.saveAccountPreferences(f.db, user.accountUserId, {
    privacy: "private",
    comments: "everyone",
    expectedRevision: (await f.preferences.readAccountPreferences(f.db, user.accountUserId))
      .revision,
    notifications: { ...notifications, comment: true, hit: true, flip: true },
  });
  stored = JSON.parse(
    f.raw.prepare("SELECT settings_json FROM social_profiles WHERE id='profile-one'").get()
      .settings_json,
  );
  assert.equal(stored.comments, "everyone");
  assert.equal(stored.notifications.comment, true);
  assert.equal(
    f.raw.prepare("SELECT status FROM social_profiles WHERE id='profile-one'").get().status,
    "banned",
  );
  f.raw.close();
});

test("account download excludes internal delivery actors and secrets while keeping own preferences", async () => {
  const f = await fixture();
  try {
    f.raw.exec(
      "ALTER TABLE invitation_delivery_queue ADD COLUMN actor TEXT; ALTER TABLE invitation_delivery_queue ADD COLUMN claim_id TEXT; INSERT INTO invitation_delivery_queue VALUES('one@fixture.invalid','owner@internal.invalid','private-claim'); INSERT INTO invitation_delivery_queue VALUES('two@fixture.invalid','other@internal.invalid','other-claim');",
    );
    const accountData = await load("lib/server/account-data.ts"),
      exports = await load("lib/server/account-export.ts", {
        ...accountData,
        socialExport: async () => ({}),
      });
    await f.preferences.saveAccountPreferences(f.db, user.accountUserId, {
      privacy: "private",
      notifications: { email: true, follow: false, reply: true, upload: true, course: true },
    });
    const data = await exports.exportAccountData(f.db, user);
    assert.equal(data.account.id, user.accountUserId);
    assert.equal(data.account_preferences[0].privacy, "private");
    // This fixture's queue has only contact/credential fields, so none is exportable.
    assert.equal(Object.hasOwn(data, "invitation_delivery_queue"), false);
    assert.ok(!JSON.stringify(data).includes(user.email));
    assert.ok(!JSON.stringify(data).includes("@internal.invalid"));
    assert.ok(!JSON.stringify(data).includes("private-claim"));
  } finally {
    f.raw.close();
  }
});
