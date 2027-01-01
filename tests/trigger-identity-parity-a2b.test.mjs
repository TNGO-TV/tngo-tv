import test from "node:test";
import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFile } from "node:fs/promises";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
import { asCustomer } from "./helpers/customer-context.mjs";
import { createTngoEnquiryFixture } from "./helpers/tngo-enquiry-fixture.mjs";
import { calls as logCalls } from "./support/log-stub.mjs";

function seedActiveChannel(raw, id = "channel_berger", slug = "a2b-brand-fixture") {
  insert(raw, "channels", {
    id,
    organization_id: "org_tngo",
    slug,
    name: "A2B Brand Fixture",
    channel_type: "manufacturer",
    verification_status: "verified",
    publishing_status: "active",
  });
  insert(raw, "channel_studio_workspaces", {
    channel_id: id,
    organization_id: "org_tngo",
    status: "active",
  });
}

test("02/W06: Trigger owners with blank email retain distinct opaque actor attribution across studio and brand-studio", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  seedActiveChannel(f.raw);

  f.raw
    .prepare(
      `INSERT INTO organization_memberships(id, organization_id, user_email, account_user_id, role, status)
       VALUES (?, 'org_tngo', '', ?, 'owner', 'active')`,
    )
    .run("mem_owner_alpha", "trigger:owner_alpha");
  f.raw
    .prepare(
      `INSERT INTO organization_memberships(id, organization_id, user_email, account_user_id, role, status)
       VALUES (?, 'org_tngo', '', ?, 'owner', 'active')`,
    )
    .run("mem_owner_beta", "trigger:owner_beta");

  const context = await loadD1Module("lib/server/customer-context.ts", { AsyncLocalStorage });
  const cryptoMod = await loadD1Module("lib/server/crypto.ts");
  const requestMod = await loadD1Module("lib/server/request.ts", {
    ...context,
    ...cryptoMod,
    getD1: () => f.db,
  });
  const studioMod = await loadD1Module("lib/server/studio.ts", {
    ...context,
    ...requestMod,
    getD1: () => f.db,
  });
  const brandStudioMod = await loadD1Module("lib/server/brand-studio.ts", {
    ...context,
    ...requestMod,
    ...cryptoMod,
    getD1: () => f.db,
  });

  const runAsOwner = async (accountUserId) =>
    context.withCustomerContext(
      {
        user: {
          accountUserId,
          email: "",
          fullName: null,
          displayName: "TNGO owner",
          provider: "trigger",
        },
        clerkSessionPresent: false,
        canUseOwnerMembership: true,
        db: f.db,
      },
      async () => {
        const req = new Request("https://tngo.tv/api/studio/bootstrap", {
          method: "POST",
          headers: { origin: "https://tngo.tv" },
        });
        const actorRes = requestMod.requireActor();
        const ownerRes = await studioMod.requireStudioOwner(req, { sameOrigin: true });
        const brandRes = await brandStudioMod.brandStudioAccessForEmail("", accountUserId);
        const stmt = await brandStudioMod.channelAuditStatement(f.db, {
          actor: brandRes?.actor ?? "",
          actorRole: "owner",
          channelId: "channel_berger",
          action: "studio.decision_recorded",
          entityType: "channel",
          entityId: "channel_berger",
          request: req,
          payload: { ok: true },
        });
        await stmt.run();
        return { actorRes, ownerRes, brandRes };
      },
    );

  const alpha = await runAsOwner("trigger:owner_alpha");
  const beta = await runAsOwner("trigger:owner_beta");

  assert.equal(alpha.actorRes.actor, "trigger:owner_alpha");
  assert.equal(beta.actorRes.actor, "trigger:owner_beta");
  assert.equal(alpha.ownerRes.actor, "trigger:owner_alpha");
  assert.equal(beta.ownerRes.actor, "trigger:owner_beta");
  assert.equal(alpha.brandRes?.actor, "trigger:owner_alpha");
  assert.equal(beta.brandRes?.actor, "trigger:owner_beta");

  const auditRows = f.raw
    .prepare(
      "SELECT actor_email, actor_account_user_id FROM channel_audit_events WHERE action = 'studio.decision_recorded' ORDER BY rowid ASC",
    )
    .all();
  assert.equal(auditRows.length, 2);
  assert.equal(auditRows[0].actor_email, "trigger:owner_alpha");
  assert.equal(auditRows[0].actor_account_user_id, "trigger:owner_alpha");
  assert.equal(auditRows[1].actor_email, "trigger:owner_beta");
  assert.equal(auditRows[1].actor_account_user_id, "trigger:owner_beta");
});

test("02/W28: Creator onboarding accepts valid blank-email Trigger sessions and rejects invalid subjects", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());

  const legacy = await load("lib/domain/creator-signup.ts");
  const domain = await load("lib/domain/creator-onboarding.ts", legacy);
  const cryptoMod = await load("lib/server/crypto.ts");
  const envelope = await load("lib/server/channel-secret-envelope.ts", {
    ...cryptoMod,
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
    ...cryptoMod,
    ...envelope,
    ...auth,
  });

  const input = {
    ...domain.EMPTY_CREATOR_APPLICATION,
    displayName: "Trigger Creator",
    handle: "trigger-creator-a2b",
    country: "United States",
    channelName: "Trigger Range TV",
    about: "Precision long range matches",
    consentConfirmed: true,
  };

  const submit = (accountUserId, body = input, key = "creator-trigger-idem-0001") =>
    asCustomer("", accountUserId, () =>
      service.submitCreatorApplication(
        new Request("https://tngo.tv/api/v1/creator-onboarding", {
          method: "POST",
          headers: {
            origin: "https://tngo.tv",
            "content-type": "application/json",
            "idempotency-key": key,
          },
          body: JSON.stringify(body),
        }),
      ),
    );

  // Anonymous and malformed subject IDs fail safely.
  assert.equal((await submit("")).status, 401);
  assert.equal((await submit("not-a-subject@example.com")).status, 401);

  // Valid Trigger subject with blank email succeeds.
  const created = await submit("trigger:creator_opaque.01");
  assert.equal(created.status, 201, await created.clone().text());
  const receipt = await created.json();
  assert.equal(receipt.accepted, true);
  assert.equal(receipt.status, "pending_review");
  assert.equal(receipt.studioPath, null);

  const row = f.raw
    .prepare("SELECT account_user_id, email FROM creator_onboarding_applications WHERE id = ?")
    .get(receipt.reference);
  assert.equal(row.account_user_id, "trigger:creator_opaque.01");
  assert.equal(row.email, "");

  // Replay with identical key + body returns 200; changed body returns 409.
  assert.equal((await submit("trigger:creator_opaque.01")).status, 200);
  assert.equal(
    (await submit("trigger:creator_opaque.01", { ...input, about: "Tampered" })).status,
    409,
  );
});

test("02/W29: Newsroom access accepts canonical Trigger IDs, rejects emails/fragments, and audits changes", async (t) => {
  const f = await d1Fixture(t);
  let ownerAllowed = true;
  const route = await loadD1Module("app/api/studio/news/access/route.ts", {
    getD1: () => f.db,
    requireStudioOwner: async () =>
      ownerAllowed
        ? { actor: "trigger:owner_news", organizationId: "org_tngo", response: null }
        : {
            actor: null,
            organizationId: null,
            response: Response.json({ error: "STUDIO_OWNER_REQUIRED" }, { status: 403 }),
          },
  });
  const newsroom = await loadD1Module("lib/server/newsroom.ts", {
    getD1: () => f.db,
    ownerIdentityAllowed: () => false,
    publishScheduledNews: async () => {},
  });

  const post = (body) =>
    route.POST(
      new Request("https://tngo.tv/api/studio/news/access", {
        method: "POST",
        headers: { origin: "https://tngo.tv", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );

  // Seed a peer writer to verify non-interference.
  f.raw
    .prepare("INSERT INTO newsroom_roles(account_user_id, role) VALUES (?, 'writer')")
    .run("trigger:peer_writer_2");

  // Trigger subject with colon + dot succeeds.
  const granted = await post({ accountId: "trigger:writer.01:sub", role: "writer" });
  assert.equal(granted.status, 200);
  assert.equal(await newsroom.newsroomRole("", "trigger:writer.01:sub"), "writer");

  // Promote to editor.
  const promoted = await post({ accountId: "trigger:writer.01:sub", role: "editor" });
  assert.equal(promoted.status, 200);
  assert.equal(await newsroom.newsroomRole("", "trigger:writer.01:sub"), "editor");

  // Reject emails, whitespace, and malformed IDs.
  for (const badId of ["writer@example.com", "trigger:bad id", "trigger:", "", "frag/ment"]) {
    assert.equal((await post({ accountId: badId, role: "writer" })).status, 422, badId);
  }

  // Non-owner refused.
  ownerAllowed = false;
  assert.equal((await post({ accountId: "trigger:writer.01:sub", role: "remove" })).status, 403);
  ownerAllowed = true;

  // Remove target; peer remains intact.
  const removed = await post({ accountId: "trigger:writer.01:sub", role: "remove" });
  assert.equal(removed.status, 200);
  assert.equal(await newsroom.newsroomRole("", "trigger:writer.01:sub"), null);
  assert.equal(await newsroom.newsroomRole("", "trigger:peer_writer_2"), "writer");

  // Audit trail recorded contact-free opaque actor attribution.
  const audits = f.raw
    .prepare(
      "SELECT actor_email, action, entity_id FROM audit_events WHERE entity_type = 'newsroom_role' ORDER BY rowid ASC",
    )
    .all();
  assert.equal(audits.length, 3);
  assert.equal(audits[0].actor_email, "trigger:owner_news");
  assert.equal(audits[0].entity_id, "trigger:writer.01:sub");
  assert.equal(audits[2].action, "newsroom.role_removed");
});

test("02/W30: Brand Studio YouTube OAuth start and callback succeed for blank-email Trigger brand admins", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  seedActiveChannel(f.raw);

  for (const [idx, sub] of [
    ["1", "trigger:yt_admin_1"],
    ["2", "trigger:yt_admin_2"],
  ]) {
    const invId = `inv_yt_${idx}`;
    f.raw
      .prepare(
        `INSERT INTO channel_invitations
         (id, organization_id, channel_id, invited_email, role, token_sha256, status, expires_at, invited_by, accepted_by, accepted_at, version, created_at, updated_at)
         VALUES (?, 'org_tngo', 'channel_berger', '', 'brand_admin', ?, 'accepted', '2099-01-01T00:00:00.000Z', 'trigger:owner_1', '', '2026-12-01T00:00:00.000Z', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
      )
      .run(invId, idx.repeat(64));
    f.raw
      .prepare(
        `INSERT INTO account_identity_bindings(table_name, record_id, account_user_id, evidence_reference)
         VALUES ('channel_invitations', ?, ?, 'ticket:yt-fixture')`,
      )
      .run(invId, sub);
    f.raw
      .prepare(
        `INSERT INTO channel_memberships
         (id, organization_id, channel_id, user_email, account_user_id, role, status, invitation_id, invited_by, invited_at, activated_by, activated_at, version, created_at, updated_at)
         VALUES (?, 'org_tngo', 'channel_berger', '', ?, 'brand_admin', 'active', ?, 'trigger:owner_1', '2026-12-01T00:00:00.000Z', ?, '2026-12-01T00:00:00.000Z', 1, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z')`,
      )
      .run(`cm_yt_${idx}`, sub, invId, sub);
  }

  const context = await loadD1Module("lib/server/customer-context.ts", { AsyncLocalStorage });
  const cryptoMod = await loadD1Module("lib/server/crypto.ts");
  const requestMod = await loadD1Module("lib/server/request.ts", {
    ...context,
    ...cryptoMod,
    getD1: () => f.db,
  });
  const brandStudio = await loadD1Module("lib/server/brand-studio.ts", {
    ...context,
    ...requestMod,
    ...cryptoMod,
    getD1: () => f.db,
  });
  const kek = Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(32))).toString(
    "base64url",
  );
  const envelope = await loadD1Module("lib/server/channel-secret-envelope.ts", {
    ...cryptoMod,
    env: { TNGO_SOCIAL_TOKEN_KEK_V1: kek },
  });
  const secretStore = await loadD1Module("lib/server/channel-secret-store.ts", {
    ...envelope,
    getD1: () => f.db,
  });
  const youtubeStub = {
    createPkcePair: async () => ({
      verifier: "v".repeat(64),
      challenge: "c".repeat(43),
    }),
    youtubeAuthorizationUrl: ({ state }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}`,
    youtubeOauthConfigured: () => true,
    youtubeScopes: () => ["https://www.googleapis.com/auth/youtube.upload"],
    exchangeYoutubeCode: async () => ({
      accessToken: "yt_access_fixture",
      refreshToken: "yt_refresh_fixture",
      scope: "https://www.googleapis.com/auth/youtube.upload",
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    }),
    readYoutubeChannel: async () => ({
      id: "UC_berger_fixture",
      title: "Berger Bullets TV",
      handle: "@bergerbullets",
    }),
    youtubeGrantedCapabilities: () => ["vod_upload"],
    YoutubeIntegrationError: class YoutubeIntegrationError extends Error {
      constructor(code, message, status = 400) {
        super(message);
        this.code = code;
        this.status = status;
      }
    },
  };

  const startRoute = await loadD1Module(
    "app/api/brand-studio/channels/[slug]/youtube/start/route.ts",
    {
      ...brandStudio,
      ...cryptoMod,
      ...envelope,
      ...secretStore,
      ...youtubeStub,
      getD1: () => f.db,
      logError: () => {},
    },
  );
  const callbackRoute = await loadD1Module("app/api/brand-studio/oauth/youtube/callback/route.ts", {
    ...brandStudio,
    ...requestMod,
    ...cryptoMod,
    ...secretStore,
    ...youtubeStub,
    getD1: () => f.db,
    logError: () => {},
  });

  const withTrigger = (accountUserId, fn) =>
    context.withCustomerContext(
      {
        user: {
          accountUserId,
          email: "",
          fullName: null,
          displayName: "Brand Admin",
          provider: "trigger",
        },
        clerkSessionPresent: false,
        canUseOwnerMembership: false,
        db: f.db,
      },
      fn,
    );

  const started = await withTrigger("trigger:yt_admin_1", () =>
    startRoute.POST(
      new Request("https://tngo.tv/api/brand-studio/channels/a2b-brand-fixture/youtube/start", {
        method: "POST",
        headers: { origin: "https://tngo.tv", "content-type": "application/json" },
        body: "{}",
      }),
      { params: Promise.resolve({ slug: "a2b-brand-fixture" }) },
    ),
  );
  assert.equal(started.status, 200, await started.clone().text());
  const startBody = await started.json();
  const rawState = new URL(startBody.authorizationUrl).searchParams.get("state");
  assert.ok(rawState);

  const oauthRow = f.raw.prepare("SELECT initiated_by FROM channel_oauth_states LIMIT 1").get();
  assert.equal(oauthRow.initiated_by, "trigger:yt_admin_1");

  // Switched account cannot hijack the pending OAuth state.
  const hijacked = await withTrigger("trigger:yt_admin_2", () =>
    callbackRoute.GET(
      new Request(
        `https://tngo.tv/api/brand-studio/oauth/youtube/callback?code=auth_code_1&state=${encodeURIComponent(rawState)}`,
      ),
    ),
  );
  assert.equal(hijacked.status, 303);
  assert.match(hijacked.headers.get("location") ?? "", /youtube=state_expired/);

  // Initiating Trigger account completes callback cleanly.
  const completed = await withTrigger("trigger:yt_admin_1", () =>
    callbackRoute.GET(
      new Request(
        `https://tngo.tv/api/brand-studio/oauth/youtube/callback?code=auth_code_1&state=${encodeURIComponent(rawState)}`,
      ),
    ),
  );
  assert.equal(completed.status, 303);
  assert.match(completed.headers.get("location") ?? "", /youtube=pending_owner_review/);

  // Replaying consumed state fails closed.
  const replay = await withTrigger("trigger:yt_admin_1", () =>
    callbackRoute.GET(
      new Request(
        `https://tngo.tv/api/brand-studio/oauth/youtube/callback?code=auth_code_1&state=${encodeURIComponent(rawState)}`,
      ),
    ),
  );
  assert.equal(replay.status, 303);
  assert.match(replay.headers.get("location") ?? "", /youtube=state_expired/);
});

test("02/W05: Footer signup blocks blank dispatch and CRM reconciliation suppresses stale version replay after opt-out", async (t) => {
  const f = await d1Fixture(t);
  const cryptoMod = await loadD1Module("lib/server/crypto.ts");
  const prefs = await loadD1Module("lib/server/newsletter-preferences.ts", {
    ...cryptoMod,
    getD1: () => f.db,
    logError: () => {},
  });
  const intake = await loadD1Module("lib/server/trigger-crm-intake.ts", {
    env: {},
    logEvent: () => {},
  });

  // Footer component must not dispatch fetch on blank/whitespace email.
  const originalFetch = globalThis.fetch;
  let footerFetches = 0;
  globalThis.fetch = async () => {
    footerFetches += 1;
    return new Response("{}", { status: 200 });
  };
  try {
    const newsSignup = await load("app/legal/news-signup.tsx", {
      useState: (v) => [v, () => {}],
    });
    const blankErr = await newsSignup.requestNews("   ", "");
    assert.ok(typeof blankErr === "string" && blankErr.length > 0);
    assert.equal(footerFetches, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Verified Trigger account: v1 subscribed -> v2 unsubscribed.
  const principal = {
    accountUserId: "trigger:nl_member_1",
    email: "",
    fullName: null,
    displayName: "Member",
    provider: "trigger",
  };
  const initial = await prefs.getNewsletterPreference(principal, f.db);
  await prefs.saveNewsletterPreference(
    {
      subscribed: true,
      consentConfirmed: true,
      preferenceScope: initial.preferenceScope,
      expectedVersion: 0,
    },
    "nl-a2b-key-00000001",
    principal,
    f.db,
  );
  await prefs.saveNewsletterPreference(
    {
      subscribed: false,
      consentConfirmed: false,
      preferenceScope: initial.preferenceScope,
      expectedVersion: 1,
    },
    "nl-a2b-key-00000002",
    principal,
    f.db,
  );

  let crmDispatches = 0;
  const fakeEnv = {
    TANK_URL: "https://tank.tervory.com",
    TRIGGER_CRM_INTAKE_KEY_TNGO_NL: "fixture-token-a2b",
  };
  const fakeFetcher = async () => {
    crmDispatches += 1;
    return new Response(JSON.stringify({ pending: true }), { status: 202 });
  };

  // Replaying v1 subscribe after opt-out at v2 stays suppressed with zero CRM dispatch.
  const staleReplay = await intake.reconcileTriggerNewsletterChoice(
    {
      accountUserId: principal.accountUserId,
      intendedVersion: 1,
      intendedStatus: "subscribed",
      email: "member@example.invalid",
    },
    { db: f.db, env: fakeEnv, fetcher: fakeFetcher },
  );
  assert.equal(staleReplay.state, "suppressed");
  assert.equal(staleReplay.dispatched, false);
  assert.equal(crmDispatches, 0);

  // Blank contact on an active subscription produces zero dispatch and reports blank_contact.
  const principal2 = { ...principal, accountUserId: "trigger:nl_member_2" };
  const init2 = await prefs.getNewsletterPreference(principal2, f.db);
  await prefs.saveNewsletterPreference(
    {
      subscribed: true,
      consentConfirmed: true,
      preferenceScope: init2.preferenceScope,
      expectedVersion: 0,
    },
    "nl-a2b-key-00000003",
    principal2,
    f.db,
  );
  const blankDispatch = await intake.reconcileTriggerNewsletterChoice(
    {
      accountUserId: principal2.accountUserId,
      intendedVersion: 1,
      intendedStatus: "subscribed",
      email: "",
    },
    { db: f.db, env: fakeEnv, fetcher: fakeFetcher },
  );
  assert.equal(blankDispatch.state, "blank_contact");
  assert.equal(blankDispatch.dispatched, false);
  assert.equal(crmDispatches, 0);

  // Permitted fake path separates 202 pending from 200 accepted.
  const pending = await intake.reconcileTriggerNewsletterChoice(
    {
      accountUserId: principal2.accountUserId,
      intendedVersion: 1,
      intendedStatus: "subscribed",
      email: "member2@example.invalid",
    },
    { db: f.db, env: fakeEnv, fetcher: fakeFetcher },
  );
  assert.equal(pending.state, "pending");
  assert.equal(pending.dispatched, true);
  assert.equal(crmDispatches, 1);
});

test("02/W37: Repeating a pending Trigger channel invitation supersedes prior pending invite and acceptance clears siblings", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  seedActiveChannel(f.raw);

  const cryptoMod = await loadD1Module("lib/server/crypto.ts");
  const context = await loadD1Module("lib/server/customer-context.ts", { AsyncLocalStorage });
  const requestMod = await loadD1Module("lib/server/request.ts", {
    ...context,
    ...cryptoMod,
    getD1: () => f.db,
  });
  const brandStudio = await loadD1Module("lib/server/brand-studio.ts", {
    ...context,
    ...requestMod,
    ...cryptoMod,
    getD1: () => f.db,
  });

  const brandAccessRoute = await loadD1Module("app/api/studio/brand-access/route.ts", {
    ...brandStudio,
    ...requestMod,
    ...cryptoMod,
    getD1: () => f.db,
    logError: () => {},
    requireStudioOwner: async () => ({
      actor: "trigger:owner_inviter",
      organizationId: "org_tngo",
      response: null,
    }),
  });
  const acceptRoute = await loadD1Module("app/api/brand-studio/invitations/accept/route.ts", {
    ...brandStudio,
    ...requestMod,
    ...cryptoMod,
    getD1: () => f.db,
    logError: () => {},
  });

  const invite = (accountUserId, evidenceReference) =>
    brandAccessRoute.POST(
      new Request("https://tngo.tv/api/studio/brand-access", {
        method: "POST",
        headers: { origin: "https://tngo.tv", "content-type": "application/json" },
        body: JSON.stringify({
          channelId: "channel_berger",
          accountUserId,
          evidenceReference,
          role: "brand_admin",
          expiresInDays: 7,
        }),
      }),
    );

  // Invite member A, then invite distinct member B, then repeat invite for member A.
  const firstA = await invite("trigger:invitee_alpha", "ticket:a-1");
  assert.equal(firstA.status, 201, await firstA.clone().text());
  const firstABody = await firstA.json();

  const inviteB = await invite("trigger:invitee_beta", "ticket:b-1");
  assert.equal(inviteB.status, 201);

  const secondA = await invite("trigger:invitee_alpha", "ticket:a-2");
  assert.equal(secondA.status, 201, await secondA.clone().text());
  const secondABody = await secondA.json();

  // Only ONE pending invitation exists for alpha; beta's pending invite is untouched.
  const pendingForAlpha = f.raw
    .prepare(
      `SELECT ci.id, ci.status FROM channel_invitations ci
       JOIN account_identity_bindings b ON b.table_name='channel_invitations' AND b.record_id=ci.id
       WHERE ci.channel_id='channel_berger' AND b.account_user_id='trigger:invitee_alpha' AND ci.status='pending'`,
    )
    .all();
  assert.equal(pendingForAlpha.length, 1);
  assert.equal(pendingForAlpha[0].id, secondABody.invitation.id);

  const firstARow = f.raw
    .prepare("SELECT status FROM channel_invitations WHERE id = ?")
    .get(firstABody.invitation.id);
  assert.equal(firstARow.status, "revoked");

  const pendingForBeta = f.raw
    .prepare(
      `SELECT ci.id FROM channel_invitations ci
       JOIN account_identity_bindings b ON b.table_name='channel_invitations' AND b.record_id=ci.id
       WHERE ci.channel_id='channel_berger' AND b.account_user_id='trigger:invitee_beta' AND ci.status='pending'`,
    )
    .all();
  assert.equal(pendingForBeta.length, 1);

  // Even if a raced duplicate pending invite exists for alpha, accepting one revokes all siblings.
  f.raw
    .prepare(
      `INSERT INTO channel_invitations
       (id, organization_id, channel_id, invited_email, role, token_sha256, status, expires_at, invited_by, version, created_at, updated_at)
       VALUES ('inv_raced_dup', 'org_tngo', 'channel_berger', '', 'brand_admin', ?, 'pending', '2099-01-01T00:00:00.000Z', 'trigger:owner_inviter', 1, '2026-12-20T00:00:00.000Z', '2026-12-20T00:00:00.000Z')`,
    )
    .run("a".repeat(64));
  f.raw
    .prepare(
      `INSERT INTO account_identity_bindings(table_name, record_id, account_user_id, evidence_reference)
       VALUES ('channel_invitations', 'inv_raced_dup', 'trigger:invitee_alpha', 'ticket:race')`,
    )
    .run();

  const rawToken = decodeURIComponent(secondABody.acceptancePath.split("#invite=")[1]);
  const originalBatch = f.db.batch.bind(f.db);
  const ready = Promise.withResolvers();
  const resume = Promise.withResolvers();
  f.db.batch = async (statements) => {
    f.db.batch = originalBatch;
    ready.resolve();
    await resume.promise;
    return originalBatch(statements);
  };
  const racingInvite = invite("trigger:invitee_alpha", "ticket:a-3");
  assert.equal(
    await Promise.race([ready.promise.then(() => true), racingInvite.then(() => false)]),
    true,
    "replacement must reach the batch before acceptance",
  );
  const accepted = await context.withCustomerContext(
    {
      user: {
        accountUserId: "trigger:invitee_alpha",
        email: "",
        fullName: null,
        displayName: "Invitee Alpha",
        provider: "trigger",
      },
      clerkSessionPresent: false,
      canUseOwnerMembership: false,
      db: f.db,
    },
    () =>
      acceptRoute.POST(
        new Request("https://tngo.tv/api/brand-studio/invitations/accept", {
          method: "POST",
          headers: { origin: "https://tngo.tv", "content-type": "application/json" },
          body: JSON.stringify({ token: rawToken }),
        }),
      ),
  );
  assert.equal(accepted.status, 201, await accepted.clone().text());

  resume.resolve();
  const replacement = await racingInvite;
  assert.equal(replacement.status, 409, "membership accepted before replacement batch");
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) n FROM channel_memberships WHERE account_user_id='trigger:invitee_alpha' AND status='active'",
      )
      .get().n,
    1,
  );
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) n FROM account_identity_bindings WHERE evidence_reference='ticket:a-3'",
      )
      .get().n,
    0,
  );
  const remainingPendingAlpha = f.raw
    .prepare(
      `SELECT COUNT(*) AS n FROM channel_invitations ci
       JOIN account_identity_bindings b ON b.table_name='channel_invitations' AND b.record_id=ci.id
       WHERE ci.channel_id='channel_berger' AND b.account_user_id='trigger:invitee_alpha' AND ci.status='pending'`,
    )
    .get().n;
  assert.equal(remainingPendingAlpha, 0);
});

test("02/W07: handleCustomerAuthentication lets application errors propagate instead of turning them into 503 AUTH_UNAVAILABLE", async () => {
  logCalls.length = 0;
  const context = await loadD1Module("lib/server/customer-context.ts", { AsyncLocalStorage });
  const boundary = await loadD1Module("lib/server/customer-authentication.ts", {
    ...context,
    triggerConfiguration: () => ({
      issuer: "https://issuer.invalid",
      clientIds: ["web"],
      orgId: "org",
      ownerSubjects: new Set(),
    }),
    readTriggerWebSession: async () => ({ sub: "trigger:member_w07" }),
  });

  // 1. Application/rendering rejection inside next() propagates directly, never 503 AUTH_UNAVAILABLE.
  await assert.rejects(
    () =>
      boundary.handleCustomerAuthentication(
        new Request("https://tngo.tv/account"),
        {},
        async () => {
          throw new Error("PAGE_RENDER_BOOM");
        },
      ),
    /PAGE_RENDER_BOOM/,
  );
  assert.equal(logCalls.length, 0);

  // 2. DB failure during deletion check returns distinct 503 AUTH_STORE_UNAVAILABLE.
  const dbFailRes = await boundary.handleCustomerAuthentication(
    new Request("https://tngo.tv/api/account/profile"),
    {
      DB: {
        prepare: () => ({
          bind: () => ({
            first: async () => {
              throw new Error("D1_BUSY");
            },
          }),
        }),
      },
    },
    async () => new Response("ok"),
  );
  assert.equal(dbFailRes.status, 503);
  assert.equal((await dbFailRes.json()).error, "AUTH_STORE_UNAVAILABLE");
  assert.equal(logCalls.length, 1);
  assert.equal(logCalls[0].scope, "public.trigger.authenticate_db");

  // 3. AbortError during auth is not logged as an auth outage.
  logCalls.length = 0;
  const abortBoundary = await loadD1Module("lib/server/customer-authentication.ts", {
    ...context,
    triggerConfiguration: () => ({
      issuer: "https://issuer.invalid",
      clientIds: ["web"],
      orgId: "org",
      ownerSubjects: new Set(),
    }),
    readTriggerWebSession: async () => {
      const err = new Error("aborted");
      err.name = "AbortError";
      throw err;
    },
  });
  await assert.rejects(
    () =>
      abortBoundary.handleCustomerAuthentication(
        new Request("https://tngo.tv/account"),
        {},
        async () => new Response("ok"),
      ),
    (e) => e.name === "AbortError",
  );
  assert.equal(logCalls.length, 0);
});

test("02/W13: TriggerAuthState enforces lease token ownership on renewal PUT and rejects stale writes after logout or superseding lease", async () => {
  const mod = await loadD1Module("lib/server/trigger-auth-state.ts");
  const values = new Map();
  let lock = Promise.resolve();
  const storage = {
    async get(k) {
      return values.get(k);
    },
    async put(k, v) {
      values.set(k, v);
    },
    async delete(k) {
      return values.delete(k);
    },
    async deleteAll() {
      values.clear();
    },
    async setAlarm(v) {
      this.alarm = v;
    },
    transaction(fn) {
      const next = lock.then(() => fn(storage));
      lock = next.catch(() => {});
      return next;
    },
  };
  const env = { TRIGGER_SESSION_SECRET: "a".repeat(48) };
  const stateObj = () =>
    new mod.TriggerAuthState({ id: { toString: () => "sess_w13" }, storage }, env);

  const expiresAt = Date.now() + 60_000;
  const initPut = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", {
      method: "PUT",
      body: JSON.stringify({ value: { sub: "trigger:u1", accessToken: "v1" }, expiresAt }),
    }),
  );
  assert.equal(initPut.status, 204);

  // Claim lease 1.
  const lease1Res = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", { method: "PATCH" }),
  );
  assert.equal(lease1Res.status, 204);
  const lease1 = lease1Res.headers.get("x-trigger-lease");
  assert.ok(lease1 && lease1.length >= 16);

  // Second concurrent claim is rejected with 409.
  const leaseConflict = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", { method: "PATCH" }),
  );
  assert.equal(leaseConflict.status, 409);

  // Simulate lease 1 expiring and lease 2 taking over.
  const currentLease = values.get("lease");
  values.set("lease", { ...currentLease, until: Date.now() - 1 });
  const lease2Res = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", { method: "PATCH" }),
  );
  assert.equal(lease2Res.status, 204);
  const lease2 = lease2Res.headers.get("x-trigger-lease");
  assert.notEqual(lease2, lease1);

  // Stale renewal 1 tries to PUT with lease1 -> MUST be rejected with 409!
  const stalePut = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", {
      method: "PUT",
      body: JSON.stringify({
        value: { sub: "trigger:u1", accessToken: "stale_v1" },
        expiresAt,
        leaseToken: lease1,
      }),
    }),
  );
  assert.equal(stalePut.status, 409);

  // Current renewal 2 succeeds with lease2.
  const freshPut = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", {
      method: "PUT",
      body: JSON.stringify({
        value: { sub: "trigger:u1", accessToken: "fresh_v2" },
        expiresAt,
        leaseToken: lease2,
      }),
    }),
  );
  assert.equal(freshPut.status, 204);

  // Claim lease 3, then user logs out (DELETE), then late renewal 3 PUT MUST fail 409 and NOT resurrect session.
  const lease3Res = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", { method: "PATCH" }),
  );
  const lease3 = lease3Res.headers.get("x-trigger-lease");
  await stateObj().fetch(
    new Request("https://trigger-state.internal/record", { method: "DELETE" }),
  );
  const afterLogoutPut = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", {
      method: "PUT",
      body: JSON.stringify({
        value: { sub: "trigger:u1", accessToken: "resurrected" },
        expiresAt,
        leaseToken: lease3,
      }),
    }),
  );
  assert.equal(afterLogoutPut.status, 409);
  const checkAfter = await stateObj().fetch(
    new Request("https://trigger-state.internal/record", { method: "GET" }),
  );
  assert.equal(checkAfter.status, 404);
});

test("02/W25: Calendar submit uses dedicated calendar intent, consentConfirmed, stable idempotency key and Turnstile contract", async (t) => {
  const f = await createTngoEnquiryFixture(t);
  const calendarRoute = f.route;
  const getRes = await calendarRoute.GET();
  const getBody = await getRes.json();
  assert.ok(
    getBody.routes.some((r) => r.intent === "calendar" && r.id === "tngo.calendar"),
    "calendar route must be exposed by /api/v1/tngo-enquiries",
  );

  // Two identical calendar submissions produce one editorial receipt routed to tngo.calendar.
  const payload = {
    intent: "calendar",
    name: "Match Director",
    replyEmail: "events@club.invalid",
    country: "",
    subject: "[EVENT] Desert Precision Challenge (Rio Salado)",
    message: "EVENT SUBMISSION - TNGO.TV EVENT CALENDAR\nDates: 2027-04-12\nVenue: Phoenix, AZ",
    consentConfirmed: true,
    website: "",
  };
  const first = await f.post(payload, "calendar-idem-key-0001");
  assert.equal(first.status, 201, await first.clone().text());
  const firstBody = await first.json();
  assert.match(firstBody.reference, /^TNGO-/);

  const replay = await f.post(payload, "calendar-idem-key-0001");
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).reference, firstBody.reference);

  const routing = f.raw.prepare("SELECT route_id FROM tngo_enquiry_routing").get();
  assert.equal(routing.route_id, "tngo.calendar");

  // Verify submit-form.tsx source uses the real contract (no consentAccepted, no brand misroute, no fabricated country).
  const formSrc = await readFile(
    new URL("../app/calendar/submit/submit-form.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(formSrc, /consentAccepted/);
  assert.doesNotMatch(formSrc, /intent:\s*"brand"/);
  assert.doesNotMatch(formSrc, /country:\s*"United States"/);
  assert.match(formSrc, /intent:\s*"calendar"/);
  assert.match(formSrc, /consentConfirmed:\s*true/);
  assert.match(formSrc, /idempotency-key/);
  assert.match(formSrc, /useTurnstile/);
});

test("02/W26: Billing enquiries CSV/JSON and Brand Packs minimize operational contacts and omit phone in downloads", async (t) => {
  const f = await d1Fixture(t);
  const enqFixture = await createTngoEnquiryFixture(t);
  const posted = await enqFixture.post({
    intent: "calendar",
    name: "Private Organizer",
    replyEmail: "private.organizer@club.invalid",
    country: "",
    subject: "[EVENT] Spring Championship",
    message: "Call me on +15550199999 about the spring championship event details.",
    consentConfirmed: true,
    website: "",
  });
  assert.equal(posted.status, 201);

  const billingDocs = await loadD1Module("lib/server/billing-documents.ts");
  const billingResp = await loadD1Module("lib/server/billing/response.ts");
  const billingEnquiries = await loadD1Module("lib/server/billing/enquiries.ts", {
    ...billingDocs,
    ...billingResp,
  });

  // Bulk CSV omits raw reply_email, sender_name, and raw free-text message.
  const csvRes = await billingEnquiries.enquiries({
    db: enqFixture.db,
    request: new Request("https://tngo.tv/api/billing/enquiries?format=csv"),
  });
  assert.equal(csvRes.status, 200);
  assert.equal(csvRes.headers.get("x-content-type-options"), "nosniff");
  assert.match(csvRes.headers.get("cache-control") ?? "", /no-store/);
  const csvText = await csvRes.text();
  assert.ok(!csvText.includes("private.organizer@club.invalid"), "CSV must not expose raw email");
  assert.ok(!csvText.includes("+15550199999"), "CSV must not expose free-text phone numbers");
  assert.ok(csvText.includes("tngo.calendar"), "CSV includes route_id team boundary");

  // Team filter separates calendar from brand enquiries.
  const brandOnlyRes = await billingEnquiries.enquiries({
    db: enqFixture.db,
    request: new Request("https://tngo.tv/api/billing/enquiries?route=tngo.brand"),
  });
  assert.equal((await brandOnlyRes.json()).rows.length, 0);

  // Default JSON list masks raw email.
  const listRes = await billingEnquiries.enquiries({
    db: enqFixture.db,
    request: new Request("https://tngo.tv/api/billing/enquiries?route=tngo.calendar"),
  });
  const listBody = await listRes.json();
  assert.equal(listBody.rows.length, 1);
  assert.ok(!JSON.stringify(listBody).includes("private.organizer@club.invalid"));

  // Brand Onboarding Packs omit contactPhone and mask contactEmail in bulk list.
  const shop = await loadD1Module("lib/server/shop.ts", { getD1: () => f.db });
  const packs = await loadD1Module("lib/server/brand-onboarding-packs.ts", {
    getD1: () => f.db,
    saveShopProduct: shop.saveShopProduct,
  });
  const createdPack = await packs.createBrandOnboardingPack(
    {
      brandName: "Privacy Optics",
      contactName: "Jane Rep",
      contactEmail: "jane.rep@optics.invalid",
      contactPhone: "+12025550188",
    },
    f.db,
    "test-secret",
  );
  const listed = await packs.listBrandOnboardingPacks(f.db);
  const found = listed.find((p) => p.id === createdPack.id);
  assert.ok(found);
  assert.equal(found.contactPhone, null, "Bulk brand pack list must omit phone");
  assert.ok(!found.contactEmail.includes("jane.rep@optics.invalid"), "Bulk list masks raw email");
});
