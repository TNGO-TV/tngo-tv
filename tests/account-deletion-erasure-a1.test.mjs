import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { insert } from "./helpers/studios-fixture.mjs";

const scopeModule = await loadD1Module("lib/domain/account-scope.ts");

function acknowledged(accountUserId, extra = {}) {
  return {
    accountUserId,
    vaultPurged: true,
    issuerDeleted: true,
    sessionsRevoked: true,
    vaultStatus: "purged",
    issuerStatus: "deleted",
    sessionsStatus: "issuer_revoked",
    ...extra,
  };
}

function pdfFile(name = "cert.pdf") {
  return new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...new Uint8Array(1019)])], name, {
    type: "application/pdf",
  });
}

const validApplication = {
  name: "Sam Range",
  email: "sam@example.invalid",
  phone: "+1 555 0100",
  country: "United States",
  channels: ["advanced-skills"],
  experience: "Twelve years running range safety days.",
  credentials: "Certified instructor",
  certificationLinks: "https://example.com/cert",
  sampleVideoUrl: "https://vimeo.com/123456789",
  socialLinks: "https://example.com/profile",
  agreed: "on",
  commsTermsAccepted: true,
  commsTermsVersion: "2026-12-20",
};

test("W22: durable deletion intent persists before Tank/vault calls without disabling local state on retryable failure", async (t) => {
  const f = await d1Fixture(t);
  const accountUserId = "trigger:w22-member";
  const user = { accountUserId, email: "", provider: "trigger" };
  const scope = await scopeModule.accountSubjectScope(accountUserId);
  insert(f.raw, "social_profiles", {
    id: "profile-w22",
    account_user_id: accountUserId,
    name: "W22 Member",
    bio: "Active bio",
    privacy: "public",
    status: "active",
  });
  insert(f.raw, "devices", {
    id: "device-w22",
    user_email: "",
    account_user_id: accountUserId,
    device_identifier: "dev-w22",
    token_hash: "h".repeat(64),
    status: "active",
  });

  let intentExistedDuringTankCall = false;
  let mode = "fail_503";
  let vaultCalls = 0;
  let forgotCalls = 0;
  const settings = {
    TRIGGER_ACCOUNT_API_URL: "https://tank.fixture.invalid",
    TRIGGER_ACCOUNT_API_APP_KEY: "fixture-app-key",
  };
  const route = await loadD1Module("app/api/account/delete/route.ts", {
    env: settings,
    getD1: () => f.db,
    getCustomerContext: () => ({ user }),
    triggerAccountAccessToken: async () => "fixture-bearer",
    forgetTriggerWebSession: async () => {
      forgotCalls++;
    },
    purgeExecutiveContact: async () => {
      vaultCalls++;
      return { purged: true };
    },
    eraseSocialChats: async () => {},
    logError: () => {},
    fetch: async () => {
      const existing = f.raw
        .prepare(
          "SELECT account_user_id, last_stage, clerk_deleted_at FROM account_deletions WHERE account_user_id=?",
        )
        .get(accountUserId);
      intentExistedDuringTankCall = Boolean(
        existing && existing.last_stage === "intent_pending" && existing.clerk_deleted_at === null,
      );
      if (mode === "fail_503") {
        return Response.json({ detail: { error: "TRIGGER_ISSUER_UNAVAILABLE" } }, { status: 503 });
      }
      return Response.json({
        deleted: true,
        userId: accountUserId,
        steps: { vault: "not_applicable", identity: "already_deleted", sessions: "revoked" },
      });
    },
  });

  const makeReq = () =>
    new Request("https://tngo.tv/api/account/delete", {
      method: "POST",
      headers: {
        origin: "https://tngo.tv",
        "x-tngo-account-scope": scope,
        "content-type": "application/json",
      },
      body: JSON.stringify({ confirm: "DELETE" }),
    });

  // 1. Retryable 503 fails safely: durable intent recorded BEFORE Tank call, local state stays active.
  const firstRes = await route.POST(makeReq());
  assert.equal(firstRes.status, 503);
  assert.equal(intentExistedDuringTankCall, true, "durable intent must exist before Tank call");
  const pendingRow = f.raw
    .prepare(
      "SELECT purge_after, clerk_deleted_at, purged_at, last_stage FROM account_deletions WHERE account_user_id=?",
    )
    .get(accountUserId);
  assert.ok(pendingRow?.purge_after);
  assert.equal(pendingRow.clerk_deleted_at, null);
  assert.equal(pendingRow.purged_at, null);
  assert.equal(pendingRow.last_stage, "intent_pending");
  assert.equal(
    f.raw.prepare("SELECT status FROM social_profiles WHERE id='profile-w22'").get().status,
    "active",
    "local profile must not be disabled on retryable Tank 503",
  );
  assert.equal(
    f.raw.prepare("SELECT status FROM devices WHERE id='device-w22'").get().status,
    "active",
    "local device must not be revoked on retryable Tank 503",
  );
  assert.equal(forgotCalls, 0);

  // 2. Retry with already_deleted succeeds idempotently and preserves original purge_after deadline.
  mode = "already_deleted";
  const secondRes = await route.POST(makeReq());
  assert.equal(secondRes.status, 200);
  const body = await secondRes.json();
  assert.equal(body.deleted, true);
  assert.equal(body.purgeAfter, pendingRow.purge_after);
  assert.equal(vaultCalls, 1);
  assert.equal(forgotCalls, 1);
  assert.equal(
    f.raw.prepare("SELECT status FROM social_profiles WHERE id='profile-w22'").get().status,
    "deleted",
  );
  assert.equal(
    f.raw.prepare("SELECT status FROM devices WHERE id='device-w22'").get().status,
    "revoked",
  );
});

test("W27: watch history, actions, time sessions, and search limits are exported and purged without affecting peers", async (t) => {
  const f = await d1Fixture(t);
  const cryptoMod = await loadD1Module("lib/server/crypto.ts");
  const accountData = await loadD1Module("lib/server/account-data.ts");
  const exporter = await loadD1Module("lib/server/account-export.ts", f.deps);
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    logError: () => {},
    eraseSocialAccount: async () => {},
    eraseSocialChats: async () => {},
  });

  const target = { accountUserId: "trigger:w27-target", email: "" };
  const peer = { accountUserId: "trigger:w27-peer", email: "" };
  const targetWatch = await cryptoMod.sha256Hex(`watch\n${target.accountUserId}`);
  const peerWatch = await cryptoMod.sha256Hex(`watch\n${peer.accountUserId}`);
  const targetSearch = await cryptoMod.sha256Hex(`search\n${target.accountUserId}`);
  const peerSearch = await cryptoMod.sha256Hex(`search\n${peer.accountUserId}`);

  // Seed film for FK in watch_film_actions.
  insert(f.raw, "channels", {
    id: "ch-w27",
    organization_id: "org_tngo",
    slug: "ch-w27",
    name: "Channel W27",
    channel_type: "manufacturer",
  });
  insert(f.raw, "official_channel_media", {
    id: "film-w27",
    organization_id: "org_tngo",
    channel_id: "ch-w27",
    source_provider: "fixture",
    source_file_id: "src-w27",
    source_path: "/src-w27.mp4",
    title: "Film W27",
    media_kind: "video",
  });

  const now = new Date().toISOString();
  for (const [wh, sh, label] of [
    [targetWatch, targetSearch, "target"],
    [peerWatch, peerSearch, "peer"],
  ]) {
    f.raw
      .prepare(
        "INSERT INTO watch_film_progress(viewer_hash,film_id,position_ms,duration_ms,occurred_at) VALUES(?,?,?,?,?)",
      )
      .run(wh, "film-w27", label === "target" ? 12000 : 24000, 60000, now);
    f.raw
      .prepare("INSERT INTO watch_progress_limits(viewer_hash,window,count) VALUES(?,?,?)")
      .run(wh, 100, 3);
    f.raw
      .prepare(
        "INSERT INTO watch_time_sessions(viewer_hash,session_id,film_id,started_at,last_beat_at,credited_ms) VALUES(?,?,?,?,?,?)",
      )
      .run(wh, `sess_${label}_1234567890`, "film-w27", now, now, 5000);
    f.raw
      .prepare(
        "INSERT INTO watch_film_actions(film_id,viewer_hash,reaction,bunker,flipped,updated_at) VALUES(?,?,?,?,?,?)",
      )
      .run("film-w27", wh, "hit", 1, 0, now);
    f.raw
      .prepare("INSERT INTO tngo_search_limits(viewer_hash,window,count) VALUES(?,?,?)")
      .run(sh, 100, 5);
  }

  // Export must include target rows and exclude peer rows.
  const exported = await exporter.exportAccountData(f.db, target);
  assert.equal(exported.watch_film_progress?.length, 1);
  assert.equal(exported.watch_film_progress[0].position_ms, 12000);
  assert.equal(exported.watch_time_sessions?.length, 1);
  assert.equal(exported.watch_film_actions?.length, 1);
  assert.equal(exported.watch_progress_limits?.length, 1);
  assert.equal(exported.tngo_search_limits?.length, 1);
  assert.ok(!JSON.stringify(exported).includes("sess_peer_1234567890"));

  // Purge target.
  await deletion.requestAccountDeletion(f.db, target, async (id) => acknowledged(id));
  f.raw
    .prepare(
      "UPDATE account_deletions SET purge_after='2000-01-01T00:00:00.000Z' WHERE account_user_id=?",
    )
    .run(target.accountUserId);
  const purged = await deletion.purgeAccountPrivateData(f.db, target.accountUserId);
  assert.equal(purged.purged, true, JSON.stringify(purged));

  for (const [table, targetKey, peerKey] of [
    ["watch_film_progress", targetWatch, peerWatch],
    ["watch_progress_limits", targetWatch, peerWatch],
    ["watch_time_sessions", targetWatch, peerWatch],
    ["watch_film_actions", targetWatch, peerWatch],
    ["tngo_search_limits", targetSearch, peerSearch],
  ]) {
    assert.equal(
      f.raw.prepare(`SELECT count(*) n FROM ${table} WHERE viewer_hash=?`).get(targetKey).n,
      0,
      `${table} target row must be erased`,
    );
    assert.equal(
      f.raw.prepare(`SELECT count(*) n FROM ${table} WHERE viewer_hash=?`).get(peerKey).n,
      1,
      `${table} peer row must survive`,
    );
  }

  // remainingAccountData detects a re-inserted hashed row.
  f.raw
    .prepare(
      "INSERT INTO watch_film_progress(viewer_hash,film_id,position_ms,duration_ms,occurred_at) VALUES(?,?,?,?,?)",
    )
    .run(targetWatch, "film-w27", 1000, 60000, now);
  const tables = await accountData.accountTables(f.db);
  assert.ok(
    (await accountData.remainingAccountData(f.db, tables, target)).includes("watch_film_progress"),
  );
});

test("W31 & W32: instructor applications stage uploads in D1 before R2 put, collect orphans, export safely, and purge R2 before FK delete", async (t) => {
  const f = await d1Fixture(t);
  const objects = new Map();
  let putShouldFail = false;
  let deleteShouldFail = false;
  let stagedBeforePut = false;
  const bucket = {
    put: async (key, bytes, options) => {
      const staged = f.raw
        .prepare("SELECT status FROM academy_application_uploads WHERE object_key=?")
        .get(key);
      stagedBeforePut = staged?.status === "staged";
      if (putShouldFail) throw new Error("R2 put outage");
      objects.set(key, { bytes, options });
    },
    delete: async (keys) => {
      if (deleteShouldFail) throw new Error("R2 delete outage");
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) objects.delete(k);
    },
  };

  const domain = await loadD1Module("lib/domain/academy-layout.ts");
  const applicationDomain = await loadD1Module(
    "lib/domain/academy-instructor-application.ts",
    domain,
  );
  const vault = await loadD1Module("lib/server/executive-contact-vault.ts");
  const leads = await loadD1Module("lib/server/academy-d1-leads.ts", {
    ...f.deps,
    academyLeadEmail: () => ({ send: async () => true }),
  });
  const service = await loadD1Module("lib/server/academy-instructor-applications.ts", {
    ...applicationDomain,
    ...vault,
    vaultExecutiveContact: async (_env, contact) => {
      const validated = vault.validateVaultContactInput(contact);
      return {
        vaulted: true,
        termsVersion: validated.termsVersion,
        consentedAt: validated.consentedAt,
      };
    },
    env: { BUCKET: bucket },
    getD1: () => f.db,
    notifyAcademyLead: leads.notifyAcademyLead,
    academyLeadRateLimit: leads.academyLeadRateLimit,
    sha256Hex: f.sha256Hex,
  });

  // 1. Happy path: staged before R2 put, promoted atomically with course_leads + application.
  const created = await service.createInstructorApplication(
    validApplication,
    [pdfFile("cert-a.pdf")],
    "trigger:w31-target",
  );
  const peerCreated = await service.createInstructorApplication(
    validApplication,
    [pdfFile("cert-b.pdf")],
    "trigger:w31-peer",
  );
  assert.equal(stagedBeforePut, true, "upload manifest row must be staged before BUCKET.put");
  const promoted = f.raw
    .prepare("SELECT status, object_key FROM academy_application_uploads WHERE lead_id=?")
    .get(created.id);
  assert.equal(promoted?.status, "promoted");
  assert.equal(objects.has(promoted.object_key), true);

  // 2. W32 orphan staging: failed upload marks abandoned & expired staged uploads are collected.
  putShouldFail = true;
  await assert.rejects(() =>
    service.createInstructorApplication(
      validApplication,
      [pdfFile("fail.pdf")],
      "trigger:w31-target",
    ),
  );
  putShouldFail = false;
  // Insert an expired staged orphan with an object in R2.
  const orphanKey = "academy/applications/lead_orphan/file-1";
  objects.set(orphanKey, { bytes: new Uint8Array([1, 2, 3]) });
  f.raw
    .prepare(
      "INSERT INTO academy_application_uploads(id,lead_id,account_user_id,object_key,file_name,content_type,status,expires_at) VALUES(?,?,?,?,?,?,'staged',?)",
    )
    .run(
      "up_orphan",
      "lead_orphan",
      "trigger:w31-other",
      orphanKey,
      "certification-1.pdf",
      "application/pdf",
      "2000-01-01T00:00:00.000Z",
    );

  const collected = await service.collectAbandonedApplicationUploads(f.db, bucket);
  assert.ok(collected >= 1);
  assert.equal(objects.has(orphanKey), false, "expired staged orphan must be removed from R2");
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM academy_application_uploads WHERE id='up_orphan'").get()
      .n,
    0,
  );
  assert.equal(objects.has(promoted.object_key), true, "promoted upload must never be collected");

  // 3. Export includes non-private application fields without claim_token_hash or raw R2 keys.
  const exporter = await loadD1Module("lib/server/account-export.ts", f.deps);
  const exported = await exporter.exportAccountData(f.db, {
    accountUserId: "trigger:w31-target",
    email: "",
  });
  assert.equal(exported.academy_instructor_applications_d1?.length, 1);
  assert.equal(exported.academy_instructor_applications_d1[0].lead_id, created.id);
  assert.equal("claim_token_hash" in exported.academy_instructor_applications_d1[0], false);
  assert.ok(!JSON.stringify(exported).includes(promoted.object_key));

  // 4. W31 purge: R2 outage fails safely preserving purge_after and rows.
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    logError: () => {},
    eraseSocialAccount: async () => {},
    eraseSocialChats: async () => {},
    getMediaBucket: () => bucket,
  });
  await deletion.requestAccountDeletion(
    f.db,
    { accountUserId: "trigger:w31-target", email: "" },
    async (id) => acknowledged(id),
  );
  const originalDeadline = "2000-01-01T00:00:00.000Z";
  f.raw
    .prepare("UPDATE account_deletions SET purge_after=? WHERE account_user_id=?")
    .run(originalDeadline, "trigger:w31-target");

  deleteShouldFail = true;
  await assert.rejects(() =>
    deletion.purgeAccountPrivateData(f.db, "trigger:w31-target", new Date().toISOString(), {
      bucket,
    }),
  );
  assert.equal(
    f.raw
      .prepare("SELECT purge_after FROM account_deletions WHERE account_user_id=?")
      .get("trigger:w31-target").purge_after,
    originalDeadline,
  );
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM academy_instructor_applications_d1 WHERE lead_id=?")
      .get(created.id).n,
    1,
  );

  // 5. Retry after R2 recovers: deletes R2 object, deletes application BEFORE course_leads, peer survives.
  deleteShouldFail = false;
  const purged = await deletion.purgeAccountPrivateData(
    f.db,
    "trigger:w31-target",
    new Date().toISOString(),
    { bucket },
  );
  assert.equal(purged.purged, true, JSON.stringify(purged));
  assert.equal(objects.has(promoted.object_key), false);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM academy_instructor_applications_d1 WHERE lead_id=?")
      .get(created.id).n,
    0,
  );
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM course_leads WHERE id=?").get(created.id).n,
    0,
  );
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM academy_instructor_applications_d1 WHERE lead_id=?")
      .get(peerCreated.id).n,
    1,
    "peer instructor application must survive",
  );
});

test("W01: acknowledged due purges run even without TRIGGER_ACCOUNT_ADMIN and report safe missing-binding + oldest-age diagnostics", async (t) => {
  const f = await d1Fixture(t);
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    logError: () => {},
    eraseSocialAccount: async () => {},
    eraseSocialChats: async () => {},
  });

  // One acknowledged & due account, one unacknowledged pending account.
  await deletion.requestAccountDeletion(
    f.db,
    { accountUserId: "trigger:w01-due", email: "" },
    async (id) => acknowledged(id),
  );
  f.raw
    .prepare(
      "UPDATE account_deletions SET requested_at='2025-01-01T00:00:00.000Z', purge_after='2025-02-01T00:00:00.000Z' WHERE account_user_id=?",
    )
    .run("trigger:w01-due");

  f.raw
    .prepare(
      "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after,last_stage) VALUES('trigger:w01-unack','','2025-03-01T00:00:00.000Z','2025-04-01T00:00:00.000Z','intent_pending')",
    )
    .run();

  const route = await loadD1Module("app/api/studio/invitations/purge/route.ts", {
    ...f.deps,
    env: {}, // No TRIGGER_ACCOUNT_ADMIN!
    getD1: () => f.db,
    requireStudioOwner: async () => ({ response: null }),
    runAccountPurgeBatch: deletion.runAccountPurgeBatch,
  });

  const res = await route.POST(
    new Request("https://tngo.tv/api/studio/invitations/purge", {
      method: "POST",
      headers: { origin: "https://tngo.tv" },
    }),
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(
    body.purged,
    1,
    "acknowledged due account must be purged without TRIGGER_ACCOUNT_ADMIN",
  );
  assert.equal(body.remaining, 1, "unacknowledged account remains pending");
  assert.equal(body.issuerAdapterConfigured, false);
  assert.ok(
    Array.isArray(body.missingBindings) && body.missingBindings.includes("TRIGGER_ACCOUNT_ADMIN"),
  );
  assert.equal(typeof body.oldestPendingAgeSeconds, "number");
  assert.ok(body.oldestPendingAgeSeconds > 0);
  assert.doesNotMatch(JSON.stringify(body), /trigger:w01-/);

  // Worker cron also runs runAccountPurgeBatch even when TRIGGER_ACCOUNT_ADMIN is unset.
  const cronCalls = [];
  const worker = (
    await loadD1Module("worker/index.ts", {
      then: undefined,
      publishScheduledNews: async () => {},
      recoverMediaJobs: async () => {},
      runAccountPurgeBatch: async (_db, adapter) => {
        cronCalls.push({ hasAdapter: typeof adapter === "function" });
        return { purged: 0, remaining: 0 };
      },
      collectH5pDrafts: async () => {},
      collectAbandonedApplicationUploads: async () => 0,
    })
  ).default;
  const jobs = [];
  await worker.scheduled(
    { cron: "*/15 * * * *" },
    { DB: f.db, BUCKET: { delete: async () => {} } }, // No TRIGGER_ACCOUNT_ADMIN!
    { waitUntil: (job) => jobs.push(job) },
  );
  await Promise.all(jobs);
  assert.deepEqual(cronCalls, [{ hasAdapter: false }]);
});

test("W02: local-only newsletter/commerce rows do not block purge; linked rows require scoped ack with idempotent receipts", async (t) => {
  const f = await d1Fixture(t);
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    logError: () => {},
    eraseSocialAccount: async () => {},
    eraseSocialChats: async () => {},
  });

  // Case 1: local-only newsletter preference + local-only billing order (no Stripe IDs) -> purges cleanly!
  const localUser = { accountUserId: "trigger:w02-local", email: "" };
  f.raw
    .prepare(
      "INSERT INTO newsletter_preferences(id,organization_id,email,account_user_id,external_id,status,version,source,consent_text_version,request_sha256,provider_link_status) VALUES('nl_local','org_tngo','',?,'tngo_newsletter_local','unsubscribed',1,'web','2026-12-20',?,'local_only')",
    )
    .run(localUser.accountUserId, "a".repeat(64));
  f.raw
    .prepare(
      "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor,status) VALUES('bo_local','advertising',?,'Local draft',100,'creating')",
    )
    .run(localUser.accountUserId);

  await deletion.requestAccountDeletion(f.db, localUser, async (id) => acknowledged(id));
  f.raw
    .prepare(
      "UPDATE account_deletions SET purge_after='2000-01-01T00:00:00.000Z' WHERE account_user_id=?",
    )
    .run(localUser.accountUserId);
  const localPurge = await deletion.purgeAccountPrivateData(f.db, localUser.accountUserId);
  assert.equal(localPurge.purged, true, JSON.stringify(localPurge));
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM newsletter_preferences WHERE id='nl_local'").get().n,
    0,
  );

  // Case 2: linked newsletter + Stripe-linked billing order -> blocks without hook, succeeds with hook, idempotent on repeat!
  const linkedUser = { accountUserId: "trigger:w02-linked", email: "" };
  f.raw
    .prepare(
      "INSERT INTO newsletter_preferences(id,organization_id,email,account_user_id,external_id,status,version,source,consent_text_version,request_sha256,provider_link_status) VALUES('nl_linked','org_tngo','',?,'tngo_newsletter_linked','subscribed',1,'web','2026-12-20',?,'linked')",
    )
    .run(linkedUser.accountUserId, "b".repeat(64));
  f.raw
    .prepare(
      "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor,status,stripe_session_id) VALUES('bo_linked','advertising',?,'Linked order',100,'paid','cs_test_w02')",
    )
    .run(linkedUser.accountUserId);

  await deletion.requestAccountDeletion(f.db, linkedUser, async (id) => acknowledged(id));
  f.raw
    .prepare(
      "UPDATE account_deletions SET purge_after='2000-01-01T00:00:00.000Z' WHERE account_user_id=?",
    )
    .run(linkedUser.accountUserId);

  const blocked = await deletion.purgeAccountPrivateData(f.db, linkedUser.accountUserId);
  assert.equal(blocked.purged, false);
  assert.ok(blocked.pendingDomains.includes("newsletter_preferences:external_erasure"));
  assert.ok(blocked.pendingDomains.includes("billing_orders:external_erasure"));

  let newsletterHookCalls = 0;
  let commerceHookCalls = 0;
  // First attempt: commerce succeeds (receipt persisted), newsletter fails -> stays pending.
  const partial = await deletion.purgeAccountPrivateData(
    f.db,
    linkedUser.accountUserId,
    new Date().toISOString(),
    {
      eraseNewsletter: async () => {
        newsletterHookCalls++;
        return false;
      },
      eraseCommerce: async () => {
        commerceHookCalls++;
        return { erased: true, receiptId: "rcpt_bo_linked" };
      },
    },
  );
  assert.equal(partial.purged, false);
  assert.equal(commerceHookCalls, 1);
  assert.equal(newsletterHookCalls, 1);
  const linkReceipt = f.raw
    .prepare(
      "SELECT link_status, erasure_receipt_id FROM account_external_erasure_links WHERE table_name='billing_orders' AND record_id='bo_linked'",
    )
    .get();
  assert.equal(linkReceipt?.link_status, "erased");
  assert.equal(linkReceipt?.erasure_receipt_id, "rcpt_bo_linked");

  // Second attempt: newsletter succeeds, commerce hook MUST NOT be called again (persisted receipt is idempotent!).
  const done = await deletion.purgeAccountPrivateData(
    f.db,
    linkedUser.accountUserId,
    new Date().toISOString(),
    {
      eraseNewsletter: async () => {
        newsletterHookCalls++;
        return { erased: true, receiptId: "rcpt_nl_linked" };
      },
      eraseCommerce: async () => {
        commerceHookCalls++;
        return true;
      },
    },
  );
  assert.equal(done.purged, true, JSON.stringify(done));
  assert.equal(commerceHookCalls, 1, "already-erased external link must not be re-called");
  assert.equal(newsletterHookCalls, 2);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM account_external_erasure_links WHERE account_user_id=?")
      .get(linkedUser.accountUserId).n,
    0,
    "raw account_user_id in external link receipts must be redacted on purge completion",
  );
});

test("W03: 10 permanently failing deletions back off independently of purge_after and never starve later accounts", async (t) => {
  const f = await d1Fixture(t);
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    logError: () => {},
    eraseSocialAccount: async (userId) => {
      if (userId.startsWith("trigger:w03-poison-")) throw new Error("permanent failure");
    },
    eraseSocialChats: async () => {},
  });

  // Seed 10 older poison accounts + 3 newer healthy accounts.
  for (let i = 0; i < 10; i++) {
    const id = `trigger:w03-poison-${String(i).padStart(2, "0")}`;
    await deletion.requestAccountDeletion(f.db, { accountUserId: id, email: "" }, async (u) =>
      acknowledged(u),
    );
    f.raw
      .prepare("UPDATE account_deletions SET purge_after=? WHERE account_user_id=?")
      .run(`2020-01-${String(i + 1).padStart(2, "0")}T00:00:00.000Z`, id);
  }
  for (let i = 0; i < 3; i++) {
    const id = `trigger:w03-healthy-${i}`;
    await deletion.requestAccountDeletion(f.db, { accountUserId: id, email: "" }, async (u) =>
      acknowledged(u),
    );
    f.raw
      .prepare("UPDATE account_deletions SET purge_after=? WHERE account_user_id=?")
      .run(`2020-02-0${i + 1}T00:00:00.000Z`, id);
  }

  const t0 = "2026-12-26T12:00:00.000Z";
  const batch1 = await deletion.runAccountPurgeBatch(f.db, null, t0);
  assert.equal(batch1.purged, 0);
  assert.equal(batch1.remaining, 13);

  // Verify poison rows got backoff without changing original purge_after.
  const poison0 = f.raw
    .prepare(
      "SELECT purge_after, retry_count, next_retry_at, lease_until FROM account_deletions WHERE account_user_id='trigger:w03-poison-00'",
    )
    .get();
  assert.equal(poison0.purge_after, "2020-01-01T00:00:00.000Z");
  assert.equal(poison0.retry_count, 1);
  assert.ok(poison0.next_retry_at && poison0.next_retry_at > t0);
  assert.equal(poison0.lease_until, null);

  // Batch 2 ten seconds later: the 10 poison rows are in backoff, so all 3 healthy accounts purge immediately!
  const t1 = "2026-12-26T12:00:10.000Z";
  const batch2 = await deletion.runAccountPurgeBatch(f.db, null, t1);
  assert.equal(
    batch2.purged,
    3,
    "healthy accounts must not be starved by 10 failing older accounts",
  );
  assert.equal(batch2.remaining, 10);

  // Active lease prevents duplicate processing by a concurrent worker.
  await deletion.requestAccountDeletion(
    f.db,
    { accountUserId: "trigger:w03-leased", email: "" },
    async (u) => acknowledged(u),
  );
  f.raw
    .prepare(
      "UPDATE account_deletions SET purge_after='2020-01-01T00:00:00.000Z', lease_until='2026-12-26T12:10:00.000Z' WHERE account_user_id='trigger:w03-leased'",
    )
    .run();
  const batch3 = await deletion.runAccountPurgeBatch(f.db, null, t1);
  assert.equal(batch3.purged, 0, "actively leased row must be skipped");
  // Once lease expires, row is picked up and purged.
  const batch4 = await deletion.runAccountPurgeBatch(f.db, null, "2026-12-26T12:11:00.000Z");
  assert.equal(batch4.purged, 1, "expired lease row must be purged");
});

test("W04: distinct vault/issuer/sessions evidence recorded; local session clearing never credits sessionsRevoked", async (t) => {
  const f = await d1Fixture(t);
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    logError: () => {},
    eraseSocialAccount: async () => {},
    eraseSocialChats: async () => {},
  });

  const subject = "trigger:w04-member";
  f.raw
    .prepare(
      "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after) VALUES(?,?,?,?)",
    )
    .run(subject, "", "2026-01-01T00:00:00.000Z", "2026-02-01T00:00:00.000Z");

  // Local-only session clearing must NEVER be accepted as issuer-wide sessionsRevoked.
  assert.equal(
    await deletion.completeIdentityDeletion(f.db, subject, async () => ({
      accountUserId: subject,
      vaultPurged: true,
      issuerDeleted: true,
      sessionsRevoked: true,
      localSessionOnly: true,
      sessionsStatus: "local_only",
    })),
    false,
  );
  // Mismatched subject rejected.
  assert.equal(
    await deletion.completeIdentityDeletion(f.db, subject, async () =>
      acknowledged("trigger:other"),
    ),
    false,
  );
  // Bare 404 rejected.
  assert.equal(
    await deletion.completeIdentityDeletion(f.db, subject, async () => {
      throw Object.assign(new Error("not found"), { status: 404 });
    }),
    false,
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM account_erasure_acknowledgements").get().n, 0);

  // Distinct confirmed evidence succeeds and stores distinct statuses + sanitized receipt_json.
  assert.equal(
    await deletion.completeIdentityDeletion(f.db, subject, async () => ({
      accountUserId: subject,
      vaultPurged: true,
      issuerDeleted: true,
      sessionsRevoked: true,
      vaultStatus: "tngo_purged",
      issuerStatus: "already_deleted",
      sessionsStatus: "issuer_revoked",
      receipt: { source: "tank_api", vault: "not_applicable", identity: "already_deleted" },
    })),
    true,
  );
  const ack = f.raw
    .prepare(
      "SELECT vault_status, issuer_status, sessions_status, receipt_json FROM account_erasure_acknowledgements WHERE account_user_id=?",
    )
    .get(subject);
  assert.equal(ack.vault_status, "tngo_purged");
  assert.equal(ack.issuer_status, "already_deleted");
  assert.equal(ack.sessions_status, "issuer_revoked");
  assert.equal(JSON.parse(ack.receipt_json).source, "tank_api");
});

test("W12: /api/social/export and /api/account/export share bounded allowlisted streaming including alertPhones and liveShowMessages", async (t) => {
  const f = await d1Fixture(t);
  const accountUserId = "trigger:w12-member";
  const profileId = "prof-w12";
  const peerProfileId = "prof-w12-peer";
  insert(f.raw, "social_profiles", {
    id: profileId,
    account_user_id: accountUserId,
    name: "W12 Member",
    bio: "Bio",
    privacy: "public",
    status: "active",
  });
  insert(f.raw, "social_profiles", {
    id: peerProfileId,
    account_user_id: "trigger:w12-peer",
    name: "Peer Member",
    bio: "Peer Bio",
    privacy: "public",
    status: "active",
  });

  // > 256 flares to exercise bounded pagination.
  const insertFlare = f.raw.prepare(
    "INSERT INTO social_flares(id,profile_id,caption,tags_json,status,visibility,version,created_at,updated_at) VALUES(?,?,?,'[]','published','public',1,'2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')",
  );
  for (let i = 0; i < 270; i++) insertFlare.run(`flare-${i}`, profileId, `Caption ${i}`);
  insertFlare.run("flare-peer", peerProfileId, "Peer secret caption");

  f.raw
    .prepare(
      "INSERT INTO alert_phones(id,profile_id,platform,token,created_at,updated_at) VALUES(?,?,'ios','super-secret-push-token-1234567890123456','2026-01-01','2026-01-01')",
    )
    .run("a".repeat(64), profileId);
  insert(f.raw, "live_shows", {
    id: "show-1",
    title: "Show One",
    host: "Show Host",
    brand: "Show Brand",
    starts_at: "2026-01-01T00:00:00Z",
    image_key: "live-shows/show-1.jpg",
    status: "published",
    created_by: "owner",
    updated_by: "owner",
  });
  f.raw
    .prepare(
      "INSERT INTO live_show_messages(id,show_id,profile_id,body,status,created_at) VALUES('lsm-1','show-1',?,'Hello show','active','2026-01-01')",
    )
    .run(profileId);
  f.raw
    .prepare(
      "INSERT INTO social_notifications(id,profile_id,actor_id,kind,target_id,created_at) VALUES('n-1',?,?,'follow','t-1','2026-01-01')",
    )
    .run(profileId, peerProfileId);

  const community = await loadD1Module("lib/server/social-community.ts", {
    ...f.deps,
    getD1: () => f.db,
    currentSocialProfile: async () => ({ id: profileId, accountUserId }),
  });

  const response = await community.handleSocialCommunity(
    new Request("https://tngo.tv/api/social/export", { method: "GET" }),
    ["export"],
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const text = await response.text();
  const socialData = JSON.parse(text);

  assert.equal(socialData.social_flares.length, 270);
  assert.equal(socialData.alertPhones.length, 1);
  assert.equal(socialData.alertPhones[0].platform, "ios");
  assert.equal("token" in socialData.alertPhones[0], false, "push token must never be exported");
  assert.equal(socialData.liveShowMessages.length, 1);
  assert.equal(socialData.liveShowMessages[0].body, "Hello show");
  assert.equal(
    "actor_id" in socialData.social_notifications[0],
    false,
    "internal actor_id must be excluded",
  );
  assert.ok(!text.includes("super-secret-push-token"));
  assert.ok(!text.includes("Peer secret caption"));
  assert.ok(!text.includes(peerProfileId));

  // Account export produces identical social section.
  const exporter = await loadD1Module("lib/server/account-export.ts", f.deps);
  let accountStreamText = "";
  for await (const chunk of exporter.streamAccountJson(f.db, { accountUserId, email: "" })) {
    accountStreamText += chunk;
  }
  const accountExport = JSON.parse(accountStreamText);
  assert.deepEqual(accountExport.social, socialData);
});

test("W14: exact ownership manifest replaces instr() so trigger:user_1 never false-matches trigger:user_10 and covers drizzle schema", async (t) => {
  const f = await d1Fixture(t);
  const accountData = await loadD1Module("lib/server/account-data.ts");

  f.raw
    .prepare(
      "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES('ae-10','org_tngo','','fixture','account','trigger:user_10','req-10',?)",
    )
    .run(JSON.stringify({ accountUserId: "trigger:user_10" }));
  f.raw.exec(
    `CREATE TABLE financial_evidence(payload_json TEXT);
     INSERT INTO financial_evidence VALUES('{"accountUserId":"trigger:user_10"}');`,
  );

  const tables = await accountData.accountTables(f.db);
  assert.deepEqual(
    await accountData.remainingAccountData(f.db, tables, {
      accountUserId: "trigger:user_1",
      email: "",
    }),
    [],
    "trigger:user_1 must never false-match trigger:user_10",
  );
  const for10 = await accountData.remainingAccountData(f.db, tables, {
    accountUserId: "trigger:user_10",
    email: "",
  });
  assert.ok(for10.includes("audit_events"));
  assert.ok(for10.includes("financial_evidence"));

  // Every real table in drizzle/ migrations must be registered in OWNERSHIP_MANIFEST.
  const schemaDb = new DatabaseSync(":memory:");
  try {
    for (const file of readdirSync("drizzle")
      .filter((name) => /^\d{4}_.+\.sql$/.test(name))
      .sort()) {
      schemaDb.exec(readFileSync("drizzle/" + file, "utf8"));
    }
    const allTables = schemaDb
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((r) => r.name)
      .filter((name) => !name.startsWith("sqlite_") && !name.startsWith("tngo_search_fts"));
    const manifest = accountData.OWNERSHIP_MANIFEST;
    assert.ok(manifest && typeof manifest === "object", "OWNERSHIP_MANIFEST must be exported");
    const missing = allTables.filter((name) => !(name in manifest));
    assert.deepEqual(
      missing,
      [],
      `Unregistered tables in OWNERSHIP_MANIFEST: ${missing.join(", ")}`,
    );
  } finally {
    schemaDb.close();
  }
});

test("W33: channel_audit_events_no_update allows approved redaction for both clerk: and trigger: subjects within D1 expr depth", async (t) => {
  const f = await d1Fixture(t);
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    logError: () => {},
    eraseSocialAccount: async () => {},
    eraseSocialChats: async () => {},
  });

  insert(f.raw, "channels", {
    id: "ch-w33",
    organization_id: "org_tngo",
    slug: "ch-w33",
    name: "Channel W33",
    channel_type: "manufacturer",
  });
  insert(f.raw, "channel_studio_workspaces", {
    organization_id: "org_tngo",
    channel_id: "ch-w33",
    status: "active",
    created_by: "owner",
    updated_by: "owner",
  });

  const triggerUser = { accountUserId: "trigger:w33-actor", email: "" };
  const clerkUser = { accountUserId: "clerk:user_w33", email: "clerk-w33@fixture.invalid" };
  const sha = "a".repeat(64);
  f.raw
    .prepare(
      "INSERT INTO channel_audit_events(id,organization_id,channel_id,actor_email,actor_account_user_id,actor_role,action,entity_type,entity_id,request_id,payload_json,payload_sha256,occurred_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      "cae-trigger",
      "org_tngo",
      "ch-w33",
      "",
      triggerUser.accountUserId,
      "brand_admin",
      "channel.updated",
      "channel",
      "ch-w33",
      "req-1",
      "{}",
      sha,
      "2026-01-01T00:00:00Z",
      "2026-01-01T00:00:00Z",
    );
  f.raw
    .prepare(
      "INSERT INTO channel_audit_events(id,organization_id,channel_id,actor_email,actor_account_user_id,actor_role,action,entity_type,entity_id,request_id,payload_json,payload_sha256,occurred_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    )
    .run(
      "cae-clerk",
      "org_tngo",
      "ch-w33",
      clerkUser.email,
      clerkUser.accountUserId,
      "brand_admin",
      "channel.updated",
      "channel",
      "ch-w33",
      "req-2",
      "{}",
      sha,
      "2026-01-01T00:00:00Z",
      "2026-01-01T00:00:00Z",
    );

  // Ordinary update MUST still be rejected.
  assert.throws(
    () => f.raw.exec("UPDATE channel_audit_events SET action='tampered' WHERE id='cae-trigger'"),
    /immutable/,
  );
  assert.throws(
    () =>
      f.raw.exec(
        "UPDATE channel_audit_events SET actor_account_user_id='trigger:other' WHERE id='cae-trigger'",
      ),
    /immutable/,
  );

  // Approved due deletion + purge succeeds for BOTH trigger: and clerk: actors!
  for (const subject of [triggerUser, clerkUser]) {
    await deletion.requestAccountDeletion(f.db, subject, async (id) => acknowledged(id));
    f.raw
      .prepare(
        "UPDATE account_deletions SET purge_after='2000-01-01T00:00:00.000Z' WHERE account_user_id=?",
      )
      .run(subject.accountUserId);
    const res = await deletion.purgeAccountPrivateData(f.db, subject.accountUserId);
    assert.equal(res.purged, true, JSON.stringify({ subject, res }));
  }

  const afterTrigger = f.raw
    .prepare(
      "SELECT actor_email, actor_account_user_id FROM channel_audit_events WHERE id='cae-trigger'",
    )
    .get();
  assert.equal(afterTrigger.actor_email, "");
  assert.match(afterTrigger.actor_account_user_id, /^(?:clerk|trigger):user_deleted_/);

  const afterClerk = f.raw
    .prepare(
      "SELECT actor_email, actor_account_user_id FROM channel_audit_events WHERE id='cae-clerk'",
    )
    .get();
  assert.match(afterClerk.actor_email, /@deleted\.invalid$/);
  assert.match(afterClerk.actor_account_user_id, /^(?:clerk|trigger):user_deleted_/);

  // Verify trigger compiles and enforces under D1's real SQLITE_LIMIT_EXPR_DEPTH=100 cap.
  if (spawnSync("python3", ["--version"]).status === 0) {
    const py = String.raw`
import sqlite3, glob
db = sqlite3.connect(':memory:')
db.setlimit(sqlite3.SQLITE_LIMIT_EXPR_DEPTH, 100)
for path in sorted(glob.glob('drizzle/*.sql')):
    for stmt in open(path).read().split('--> statement-breakpoint'):
        if stmt.strip(): db.executescript(stmt)
db.execute("INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')")
db.execute("INSERT INTO channels(id,organization_id,slug,name,channel_type) VALUES('c1','org_tngo','c1','C1','manufacturer')")
db.execute("INSERT INTO channel_studio_workspaces(organization_id,channel_id,status,template_key,template_version,terms_version,created_by,updated_by) VALUES('org_tngo','c1','active','standard_channel_v1',1,'2026-01-01','o','o')")
db.execute("INSERT INTO channel_audit_events(id,organization_id,channel_id,actor_email,actor_account_user_id,actor_role,action,entity_type,entity_id,request_id,payload_json,payload_sha256,occurred_at,created_at) VALUES('e1','org_tngo','c1','','trigger:x','brand_admin','a','channel','c1','r1','{}','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','2026-01-01','2026-01-01')")
try:
    db.execute("UPDATE channel_audit_events SET action='b' WHERE id='e1'")
    print('UNEXPECTED_ALLOW')
except Exception as e:
    print(e)
`;
    const run = spawnSync("python3", ["-I", "-c", py], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stdout, /too large/);
    assert.match(run.stdout, /channel audit events are immutable/);
  }
});
