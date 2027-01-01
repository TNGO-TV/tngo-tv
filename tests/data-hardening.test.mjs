import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { studiosFixture, load, insert } from "./helpers/studios-fixture.mjs";

test("ZIP64 download streams more than 10k owned rows and 20 MiB, with CRC verified independently", async () => {
  const f = await studiosFixture(),
    directory = await mkdtemp(join(tmpdir(), "tngo-export-"));
  try {
    f.raw.exec("CREATE TABLE export_test(account_user_id TEXT, body TEXT,secret_token TEXT)");
    const statement = f.raw.prepare("INSERT INTO export_test VALUES(?,?,?)");
    f.raw.exec("BEGIN");
    for (let i = 0; i < 10501; i++)
      statement.run("trigger:user_Export", `row-${i}:` + "x".repeat(2048), "private");
    statement.run("trigger:user_Other", "other-account", "private");
    f.raw.exec("COMMIT");
    const data = await load("lib/server/account-data.ts");
    const service = await load("lib/server/account-export.ts", {
      ...data,
      ownedAccountScopes: () => [
        { table: "export_test", where: "account_user_id=?", values: ["trigger:user_Export"] },
      ],
    });
    const { accountJsonZipStream } = await load("lib/domain/account-zip.ts");
    const stream = accountJsonZipStream(
      service.streamAccountJson(f.db, {
        accountUserId: "trigger:user_Export",
        email: "export@fixture.invalid",
      }),
    );
    const reader = stream.getReader(),
      chunks = [];
    let largest = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      largest = Math.max(largest, value.length);
      chunks.push(value);
    }
    const zip = Buffer.concat(chunks);
    assert.ok(zip.length > 20 * 1024 * 1024);
    assert.ok(largest < 4096);
    await writeFile(join(directory, "account.zip"), zip);
    execFileSync("python3", [
      "-c",
      "import zipfile,json,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; d=json.loads(z.read('tngo-account.json')); assert len(d['export_test'])==10501; assert d['export_test'][-1]['body'].startswith('row-10500:'); assert all('secret_token' not in r for r in d['export_test']); assert 'other-account' not in str(d)",
      join(directory, "account.zip"),
    ]);
  } finally {
    f.raw.close();
    await rm(directory, { recursive: true, force: true });
  }
});
test("stream failure produces an incomplete download, not a valid-looking truncated ZIP", async () => {
  const { accountJsonZipStream } = await load("lib/domain/account-zip.ts");
  async function* bad() {
    yield '{"account":';
    throw Error("private database details");
  }
  await assert.rejects(
    new Response(accountJsonZipStream(bad())).arrayBuffer(),
    /ACCOUNT_EXPORT_INCOMPLETE/,
  );
});
test("KEK rotation opens old envelopes, rewraps exact context, and rejects unavailable versions", async () => {
  const env = {
    TNGO_SOCIAL_TOKEN_KEK_V1: Buffer.alloc(32, 1).toString("base64url"),
    TNGO_SOCIAL_TOKEN_KEK_V2: Buffer.alloc(32, 2).toString("base64url"),
  };
  const crypto = await load("lib/server/crypto.ts");
  const encryption = await load("lib/server/channel-secret-envelope.ts", { env, ...crypto });
  const ctx = {
    organizationId: "org_tngo",
    channelId: "one",
    provider: "fixture",
    subjectId: "fixture",
    purpose: "offline-test",
    version: 1,
  };
  const first = await encryption.sealChannelSecret(ctx, { value: "synthetic" });
  env.TNGO_SOCIAL_TOKEN_KEK_VERSION = "2";
  assert.deepEqual(await encryption.openChannelSecret(ctx, first), { value: "synthetic" });
  const second = await encryption.rewrapChannelSecret(ctx, first);
  assert.equal(second.keyVersion, 2);
  delete env.TNGO_SOCIAL_TOKEN_KEK_V1;
  assert.deepEqual(await encryption.openChannelSecret(ctx, second), { value: "synthetic" });
  await assert.rejects(encryption.openChannelSecret(ctx, first), /KEY_UNAVAILABLE/);
  await assert.rejects(
    encryption.openChannelSecret({ ...ctx, channelId: "other" }, second),
    /CONTEXT_MISMATCH/,
  );
  await assert.rejects(
    encryption.openChannelSecret(ctx, { ...second, keyVersion: 0 }),
    /UNSUPPORTED/,
  );
});
test("catalogue ordering indexes avoid a temporary sort in both price directions", async () => {
  const f = await studiosFixture();
  try {
    for (const order of [
      "COALESCE(featured,0) DESC,id",
      "price_minor ASC,COALESCE(featured,0) DESC,id",
      "price_minor DESC,COALESCE(featured,0) DESC,id",
    ]) {
      const plan = f.raw
        .prepare(
          `EXPLAIN QUERY PLAN SELECT id FROM shop_products WHERE status='published' ORDER BY ${order} LIMIT 25`,
        )
        .all();
      assert.ok(plan.some((r) => /shop_catalogue_/.test(r.detail)));
      assert.ok(plan.every((r) => !/TEMP B-TREE/.test(r.detail)));
    }
  } finally {
    f.raw.close();
  }
});
test("due purge redacts shared instructor identity while preserving other learners and course terms", async () => {
  const f = await studiosFixture();
  try {
    insert(f.raw, "course_channels", { id: "course-channel", name: "Neutral", sequence: 99 });
    insert(f.raw, "courses", {
      id: "shared-course",
      organization_id: "org_tngo",
      channel_id: "course-channel",
      instructor_user_id: "trigger:user_Instructor",
      instructor_name: "Synthetic Instructor",
      slug: "neutral-course",
      title: "Neutral course",
      status: "published",
    });
    insert(f.raw, "enrolments", {
      id: "student-entitlement",
      account_user_id: "trigger:user_Learner",
      course_id: "shared-course",
      status: "active",
      source: "free",
    });
    insert(f.raw, "account_deletions", {
      account_user_id: "trigger:user_Instructor",
      email: "instructor@fixture.invalid",
      requested_at: "2000-01-01",
      purge_after: "2000-02-01",
      clerk_deleted_at: "2000-01-01",
    });
    const service = await load(
      "lib/server/account-redaction.ts",
      await load("lib/server/crypto.ts"),
    );
    const { accountTables } = await load("lib/server/account-data.ts");
    assert.deepEqual(
      await service.redactSharedAccountData(
        f.db,
        { accountUserId: "trigger:user_Instructor", email: "instructor@fixture.invalid" },
        await accountTables(f.db),
      ),
      [],
    );
    const row = f.raw.prepare("SELECT * FROM courses WHERE id=?").get("shared-course");
    assert.match(row.instructor_user_id, /^trigger:user_deleted_/);
    assert.equal(row.instructor_name, "Deleted instructor");
    assert.equal(row.status, "published");
    assert.equal(row.title, "Neutral course");
    assert.equal(
      f.raw.prepare("SELECT account_user_id FROM enrolments WHERE id=?").get("student-entitlement")
        .account_user_id,
      "trigger:user_Learner",
    );
  } finally {
    f.raw.close();
  }
});

test("billing keysets traverse tied timestamps beyond the old cap and refuse foreign cursors", async () => {
  const f = await studiosFixture();
  try {
    const service = await load("lib/server/native-billing.ts", {
      ...f.deps,
      ...(await load("lib/domain/commerce-policy.ts")),
    });
    const add = f.raw.prepare(
      "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor,created_at) VALUES(?,'advertising',?,'Neutral invoice',100,'2000-01-01')",
    );
    for (let i = 0; i < 225; i++)
      add.run("order-" + String(i).padStart(4, "0"), "trigger:user_Paged");
    add.run("foreign", "trigger:user_Other");
    let cursor = null;
    const ids = [];
    do {
      const rows = await service.billingOrders(f.db, "trigger:user_Paged", cursor);
      ids.push(...rows.map((r) => r.id));
      cursor = rows.nextCursor;
    } while (cursor);
    assert.equal(ids.length, 225);
    assert.equal(new Set(ids).size, 225);
    assert.ok(!ids.includes("foreign"));
    const first = await service.billingOrders(f.db, "trigger:user_Paged");
    await assert.rejects(
      service.billingOrders(f.db, "trigger:user_Other", first.nextCursor),
      /INVALID_CURSOR/,
    );
  } finally {
    f.raw.close();
  }
});
test("shared financial attribution cannot change before the due acknowledged deletion or alter payment terms", async () => {
  const f = await studiosFixture();
  try {
    f.raw.exec(
      "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor) VALUES('privacy-order','advertising','trigger:user_Redact','Neutral invoice',100)",
    );
    const subject = "trigger:user_deleted_" + "a".repeat(64),
      email = subject + "@deleted.invalid";
    assert.throws(
      () => f.raw.prepare("UPDATE billing_orders SET account_user_id=?").run(subject),
      /Immutable/,
    );
    insert(f.raw, "account_deletions", {
      account_user_id: "trigger:user_Redact",
      email: "redact@fixture.invalid",
      requested_at: "2000-01-01",
      purge_after: "2000-02-01",
      clerk_deleted_at: "2000-01-01",
      redaction_user_id: subject,
      redaction_email: email,
    });
    assert.throws(
      () =>
        f.raw.prepare("UPDATE billing_orders SET account_user_id=?,amount_minor=1").run(subject),
      /Immutable/,
    );
    f.raw.prepare("UPDATE billing_orders SET account_user_id=?").run(subject);
    assert.equal(f.raw.prepare("SELECT amount_minor FROM billing_orders").get().amount_minor, 100);
    assert.throws(
      () => f.raw.exec("UPDATE billing_orders SET account_user_id='trigger:user_Other'"),
      /Immutable/,
    );
  } finally {
    f.raw.close();
  }
});
test("video JSON-LD escapes HTML separators and script terminators", async () => {
  const safe = await load("lib/domain/safe-json-ld.ts");
  const video = await load("lib/domain/video-structured-data.ts", safe);
  const text = video.jsonLdText({ value: "<>&\u2028\u2029</script>" });
  assert.doesNotMatch(text, /[<>&\u2028\u2029]/);
  assert.equal(JSON.parse(text).value, "<>&\u2028\u2029</script>");
});

test("shared membership and immutable creator attribution redact only the departing editor", async (t) => {
  const { fixture } = await import("./support/creator-submission-fixture.mjs");
  const f = await fixture(t);
  await f.media("neutral-film");
  const item = await f.save(await f.create("neutral-film"));
  const user = { accountUserId: "account_brand_editor", email: "brand_editor@fixture.test" };
  const deletion = await load("lib/server/account-deletion.ts", {
    ...f.deps,
    ...(await load("lib/server/account-data.ts")),
    ...(await load("lib/server/crypto.ts")),
  });
  await deletion.requestAccountDeletion(f.db, user, async (accountUserId) => ({
    accountUserId,
    vaultPurged: true,
    issuerDeleted: true,
    sessionsRevoked: true,
  }));
  f.raw
    .prepare("UPDATE account_deletions SET purge_after='2000-01-01' WHERE account_user_id=?")
    .run(user.accountUserId);
  const before = f.raw
    .prepare(
      "SELECT title,synopsis,content_sha256 FROM creator_submission_revisions WHERE submission_id=? ORDER BY revision",
    )
    .all(item.id);
  const redaction = await load(
    "lib/server/account-redaction.ts",
    await load("lib/server/crypto.ts"),
  );
  const { accountTables } = await load("lib/server/account-data.ts");
  await redaction.redactSharedAccountData(f.db, user, await accountTables(f.db));
  const membership = f.raw
    .prepare(
      "SELECT user_email,account_user_id,status FROM channel_memberships WHERE id='member_brand_editor'",
    )
    .get();
  assert.equal(membership.status, "revoked");
  assert.match(membership.user_email, /@deleted.invalid$/);
  assert.match(membership.account_user_id, /^trigger:user_deleted_/);
  assert.equal(
    f.raw.prepare("SELECT status FROM channel_memberships WHERE id='member_brand_viewer'").get()
      .status,
    "active",
  );
  assert.deepEqual(
    f.raw
      .prepare(
        "SELECT title,synopsis,content_sha256 FROM creator_submission_revisions WHERE submission_id=? ORDER BY revision",
      )
      .all(item.id),
    before,
  );
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM creator_submission_revisions WHERE created_by=?")
      .get(user.email).n,
    0,
  );
  assert.throws(
    () =>
      f.raw
        .prepare("UPDATE creator_submission_revisions SET title=? WHERE submission_id=?")
        .run("Changed", item.id),
    /immutable/,
  );
});

test("hot News, comment, submission and caption keyset orders use their migrated indexes", async () => {
  const f = await studiosFixture();
  try {
    for (const [sql, index] of [
      [
        "SELECT slug FROM published_news ORDER BY published_at DESC,slug LIMIT 21",
        "news_public_cursor_order",
      ],
      [
        "SELECT id FROM social_comments WHERE flare_id='fixture' ORDER BY created_at,id LIMIT 101",
        "comments_flare_cursor_order",
      ],
      [
        "SELECT id FROM creator_submissions WHERE organization_id='org_tngo' AND channel_id='fixture' ORDER BY updated_at DESC,id DESC LIMIT 201",
        "creator_submissions_cursor_order",
      ],
      [
        "SELECT id FROM official_channel_media WHERE organization_id='org_tngo' AND channel_id='fixture' AND media_kind='video' AND inclusion_status<>'excluded' ORDER BY created_at DESC,id DESC LIMIT 201",
        "studio_caption_media_cursor_order",
      ],
    ]) {
      const plan = f.raw
        .prepare("EXPLAIN QUERY PLAN " + sql)
        .all()
        .map((r) => r.detail)
        .join("\n");
      assert.ok(plan.includes(index));
      assert.ok(!plan.includes("TEMP B-TREE"));
    }
  } finally {
    f.raw.close();
  }
});

test("mixed invoice sources retain distinct continuation keys when native IDs collide", async () => {
  const f = await studiosFixture();
  try {
    f.raw.exec(
      "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor,beneficiary_account_user_id,status) VALUES('same-native-id','advertising','trigger:user_Paged','Neutral invoice',100,'trigger:user_Paged','paid')",
    );
    insert(f.raw, "billing_settlements", {
      id: "same-native-id",
      order_id: "same-native-id",
      account_user_id: "trigger:user_Paged",
      amount_minor: 50,
    });
    const service = await load("lib/server/billing/invoices.ts", {
      ...(await load("lib/domain/page-cursor.ts")),
      ...(await load("lib/domain/commerce-policy.ts")),
      json: (value) => Response.json(value),
    });
    const response = await service.invoices({
      db: f.db,
      user: { accountUserId: "trigger:user_Paged" },
      request: new Request("http://localhost/api/billing/invoices"),
    });
    const { rows } = await response.json();
    assert.equal(rows.length, 2);
    assert.deepEqual(
      new Set(rows.map((r) => r.page_key)),
      new Set(["order:same-native-id", "settlement:same-native-id"]),
    );
  } finally {
    f.raw.close();
  }
});
