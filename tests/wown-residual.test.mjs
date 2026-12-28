import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("W32: promotion between selection and collection protects accepted attachments", async (t) => {
  const f = await d1Fixture(t);
  const service = await loadD1Module("lib/server/academy-instructor-applications.ts", f.deps);
  f.raw.exec(`INSERT INTO academy_application_uploads
    (id,lead_id,account_user_id,object_key,file_name,content_type,expires_at)
    VALUES('a','lead','trigger:fixture','obj','doc','application/pdf','2026-01-01')`);
  const db = {
    prepare(sql) {
      const statement = f.db.prepare(sql);
      if (!sql.includes("SELECT id, object_key")) return statement;
      return {
        bind: (...args) => ({
          async all() {
            const rows = await statement.bind(...args).all();
            f.raw.exec("UPDATE academy_application_uploads SET status='promoted' WHERE id='a'");
            return rows;
          },
        }),
      };
    },
  };
  const removed = [];
  const count = await service.collectAbandonedApplicationUploads(
    db,
    { delete: (key) => removed.push(key) },
    "2026-01-02",
  );
  assert.deepEqual(removed, []);
  assert.equal(count, 0);
  assert.equal(
    f.raw.prepare("SELECT status FROM academy_application_uploads WHERE id='a'").get().status,
    "promoted",
  );
});

test("W32: collection before promotion rolls back the lead and application", async (t) => {
  const f = await d1Fixture(t);
  const removed = [];
  const bucket = {
    delete: async (key) => removed.push(key),
    async put() {
      await service.collectAbandonedApplicationUploads(f.db, bucket, "2099-01-01");
    },
  };
  const service = await loadD1Module("lib/server/academy-instructor-applications.ts", {
    ...f.deps,
    parseInstructorApplication: () => ({
      name: "Fixture",
      email: "member@example.invalid",
      phone: "+12025550123",
    }),
    academyLeadRateLimit: async () => {},
    vaultExecutiveContact: async () => ({
      vaulted: true,
      termsVersion: "2026-12-20",
      consentedAt: "2026-01-01",
    }),
    env: { BUCKET: bucket },
    notifyAcademyLead: async () => assert.fail("unexpected notification"),
    sha256Hex: f.sha256Hex,
  });
  const file = new File(["%PDF-", new Uint8Array(1019)], "doc.pdf", { type: "application/pdf" });
  await assert.rejects(
    service.createInstructorApplication(
      { commsTermsAccepted: true, commsTermsVersion: "2026-12-20" },
      [file],
      "trigger:fixture",
    ),
    /NOT NULL constraint failed: academy_instructor_applications_d1.attachments_json/,
  );
  assert.equal(removed.length, 1);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM course_leads WHERE account_user_id='trigger:fixture'")
      .get().n,
    0,
  );
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM academy_instructor_applications_d1").get().n,
    0,
  );
});

test("W12: both exporters page 257 notifications without peer rows or new private columns", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .exec(`INSERT INTO social_profiles(id,account_user_id,name,bio,privacy,status,settings_json,interests_json,created_at,updated_at)
    VALUES('p','trigger:fixture','Member','','private','active','{}','[]','2026-01-01','2026-01-01'),
          ('q','trigger:peer','Peer','','private','active','{}','[]','2026-01-01','2026-01-01');
    ALTER TABLE social_notifications ADD COLUMN internal_note TEXT DEFAULT 'private-note'`);
  const insert = f.raw.prepare(
    "INSERT INTO social_notifications(id,profile_id,actor_id,kind,target_id,created_at) VALUES(?,?,?,'follow',?,'2026-01-01')",
  );
  for (let i = 0; i < 257; i++) insert.run("n" + i, "p", "q", "t" + i);
  insert.run("peer", "q", "p", "peer-only");
  const exporter = await loadD1Module("lib/server/account-export.ts", f.deps);
  const social = await exporter.exportSocialData(f.db, "p");
  const account = await exporter.exportAccountData(f.db, {
    accountUserId: "trigger:fixture",
    email: "",
  });
  assert.equal(new Set(social.social_notifications.map((row) => row.id)).size, 257);
  assert.deepEqual(account.social, social);
  assert.doesNotMatch(JSON.stringify(social), /private-note|peer-only|internal_note/);
});
test("W32: a put resolving after collection retains a retryable manifest", async (t) => {
  const f = await d1Fixture(t);
  const removed = [],
    bytes = new Set();
  const bucket = {
    delete: async (key) => {
      removed.push(key);
      bytes.delete(key);
    },
    head: async (key) => (bytes.has(key) ? {} : null),
    async put(key) {
      await service.collectAbandonedApplicationUploads(f.db, bucket, "2099-01-01");
      bytes.add(key);
    },
  };
  const service = await loadD1Module("lib/server/academy-instructor-applications.ts", {
    ...f.deps,
    parseInstructorApplication: () => ({
      name: "Fixture",
      email: "member@example.invalid",
      phone: "+12025550123",
    }),
    academyLeadRateLimit: async () => {},
    vaultExecutiveContact: async () => ({
      vaulted: true,
      termsVersion: "2026-12-20",
      consentedAt: "2026-01-01",
    }),
    env: { BUCKET: bucket },
    notifyAcademyLead: async () => assert.fail("unexpected notification"),
    sha256Hex: f.sha256Hex,
  });
  const file = new File(["%PDF-", new Uint8Array(1019)], "doc.pdf", { type: "application/pdf" });
  await assert.rejects(
    service.createInstructorApplication(
      { commsTermsAccepted: true, commsTermsVersion: "2026-12-20" },
      [file],
      "trigger:fixture",
    ),
    /NOT NULL constraint failed: academy_instructor_applications_d1.attachments_json/,
  );
  assert.equal(bytes.size, 1);
  const row = f.raw.prepare("SELECT status,object_key FROM academy_application_uploads").get();
  assert.equal(row?.status, "abandoned");
  assert.ok(bytes.has(row.object_key));
  await service.collectAbandonedApplicationUploads(
    f.db,
    {
      ...bucket,
      delete: async () => {
        throw Error("offline");
      },
    },
    "2099-01-02",
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_application_uploads").get().n, 1);
  assert.equal(await service.collectAbandonedApplicationUploads(f.db, bucket, "2099-01-03"), 1);
  assert.equal(bytes.size, 0);
  assert.equal(await service.collectAbandonedApplicationUploads(f.db, bucket, "2099-01-04"), 0);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM course_leads WHERE account_user_id='trigger:fixture'")
      .get().n,
    0,
  );
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM academy_instructor_applications_d1").get().n,
    0,
  );
});

test("W32: lost batch response never abandons a promoted object", async (t) => {
  const f = await d1Fixture(t);
  const removed = [],
    bytes = new Set();
  const bucket = {
    delete: async (key) => {
      removed.push(key);
      bytes.delete(key);
    },
    head: async (key) => (bytes.has(key) ? {} : null),
    async put(key) {
      bytes.add(key);
    },
  };
  const service = await loadD1Module("lib/server/academy-instructor-applications.ts", {
    ...f.deps,
    getD1: () => ({
      ...f.db,
      batch: async (stmts) => {
        await f.db.batch(stmts);
        throw Error("lost reply");
      },
    }),
    parseInstructorApplication: () => ({
      name: "Fixture",
      email: "member@example.invalid",
      phone: "+12025550123",
    }),
    academyLeadRateLimit: async () => {},
    vaultExecutiveContact: async () => ({
      vaulted: true,
      termsVersion: "2026-12-20",
      consentedAt: "2026-01-01",
    }),
    env: { BUCKET: bucket },
    notifyAcademyLead: async () => assert.fail("unexpected notification"),
    sha256Hex: f.sha256Hex,
  });
  const file = new File(["%PDF-", new Uint8Array(1019)], "doc.pdf", { type: "application/pdf" });
  await assert.rejects(
    service.createInstructorApplication(
      { commsTermsAccepted: true, commsTermsVersion: "2026-12-20" },
      [file],
      "trigger:fixture",
    ),
    /lost reply/,
  );
  assert.equal(await service.collectAbandonedApplicationUploads(f.db, bucket, "2099-01-01"), 0);
  const row = f.raw.prepare("SELECT status,object_key FROM academy_application_uploads").get();
  assert.equal(row.status, "promoted");
  assert.ok(bytes.has(row.object_key));
  assert.deepEqual(removed, []);
});

test("W32: an application without files never requires the upload manifest", async (t) => {
  const f = await d1Fixture(t);
  const db = {
    ...f.db,
    prepare(sql) {
      if (/academy_application_uploads/i.test(sql))
        throw Error("no such table: academy_application_uploads");
      return f.db.prepare(sql);
    },
  };
  const notices = [];
  const service = await loadD1Module("lib/server/academy-instructor-applications.ts", {
    ...f.deps,
    getD1: () => db,
    parseInstructorApplication: () => ({
      name: "Fixture",
      email: "member@example.invalid",
      phone: "+12025550123",
    }),
    academyLeadRateLimit: async () => {},
    vaultExecutiveContact: async () => ({
      vaulted: true,
      termsVersion: "2026-12-20",
      consentedAt: "2026-01-01",
    }),
    env: { BUCKET: { put: async () => assert.fail("unexpected storage write") } },
    notifyAcademyLead: async (id) => notices.push(id),
    sha256Hex: f.sha256Hex,
  });
  const input = { commsTermsAccepted: true, commsTermsVersion: "2026-12-20" };
  const submitted = await service.createInstructorApplication(input, [], "trigger:fixture");
  assert.equal(submitted.status, "submitted");
  assert.deepEqual(notices, [submitted.leadId]);
  assert.equal(
    f.raw
      .prepare("SELECT attachments_json FROM academy_instructor_applications_d1 WHERE lead_id=?")
      .get(submitted.leadId).attachments_json,
    "[]",
  );
  const file = new File(["%PDF-", new Uint8Array(1019)], "doc.pdf", { type: "application/pdf" });
  await assert.rejects(
    service.createInstructorApplication(input, [file], "trigger:fixture"),
    /no such table: academy_application_uploads/,
  );
  assert.deepEqual(notices, [submitted.leadId]);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM course_leads WHERE account_user_id='trigger:fixture'")
      .get().n,
    1,
  );
});
