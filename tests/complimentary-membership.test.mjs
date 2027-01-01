import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
test("owner grants, expiry, stale updates and revocation follow only the accepted invitation", async (t) => {
  const { raw, db, close } = await studiosFixture();
  t.after(close);
  const actor = "trigger:owner",
    recipient = "trigger:vip";
  insert(raw, "organization_memberships", {
    id: "o",
    organization_id: "org_tngo",
    account_user_id: actor,
    user_email: "",
    role: "owner",
    status: "active",
  });
  const now = new Date().toISOString();
  insert(raw, "invitations", {
    id: "i",
    email: "vip@example.test",
    role: "viewer",
    token_hash: "a".repeat(64),
    invited_by: actor,
    created_at: now,
    updated_at: now,
    expires_at: "2099-01-01T00:00:00.000Z",
  });
  insert(raw, "account_identity_bindings", {
    table_name: "invitations",
    record_id: "i",
    account_user_id: recipient,
    evidence_reference: "fixture",
  });
  const state = await load("lib/server/membership-state.ts");
  const access = await load("lib/server/access.ts", {
    ...state,
    getCustomerContext: () => ({ db, user: { accountUserId: recipient } }),
    readCommunityVerification: async () => ({ verified: false }),
  });
  let allowed = false;
  const { POST } = await load("app/api/studio/invitations/route.ts", {
    requireStudioOwner: async (req, options) => {
      assert.equal(options.sameOrigin, true);
      return allowed ? { actor } : { response: new Response(null, { status: 403 }) };
    },
    getD1: () => db,
    invitationRateLimit: async () => {},
    readBoundedJson: (r) => r.json(),
    ...(await load("lib/server/d1-changes.ts")),
    BrandStudioInputError: class extends Error {
      constructor(code, message, status) {
        super(message);
        this.status = status;
      }
    },
    brandStudioError: (e) => {
      if (!e.status) throw e;
      return new Response(null, { status: e.status });
    },
  });
  const post = async (extra = {}) =>
    (
      await POST(
        new Request("https://tngo.tv/api/studio/invitations", {
          method: "POST",
          body: JSON.stringify({
            id: "i",
            action: "grantMembership",
            confirm: true,
            days: 0,
            revision: 0,
            ...extra,
          }),
        }),
      )
    ).status;
  assert.equal(await post(), 403);
  allowed = true;
  assert.equal(await post({ confirm: false }), 400);
  assert.equal(await post({ days: -1 }), 400);
  assert.equal(await post(), 200);
  assert.equal((await access.getAccess()).level, "visitor");
  raw
    .prepare(
      "UPDATE invitations SET status='accepted',accepted_user_id=?,accepted_at=?,claim_id='claimed' WHERE id='i'",
    )
    .run(recipient, now);
  assert.equal((await access.getAccess()).level, "member_unverified");
  assert.equal((await state.getMembership(db, actor)).active, false);
  assert.equal(await post(), 409);
  assert.equal(await post({ revision: 1, action: "revokeMembership" }), 200);
  assert.equal((await access.getAccess()).level, "visitor");
  assert.equal(await post({ revision: 2, days: 30 }), 200);
  assert.ok((await state.getMembership(db, recipient)).periodEnd);
  raw.exec("UPDATE invitation_membership_decisions SET created_at=1,expires_at=2 WHERE revision=3");
  assert.equal((await access.getAccess()).level, "visitor");
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM memberships").get().n, 0);
  raw.exec("DELETE FROM invitations WHERE id='i'");
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM invitation_membership_decisions").get().n, 0);
});
test("accepted brand gets complimentary billing without a card and paid access survives revocation", async (t) => {
  const { raw, db, close } = await studiosFixture();
  t.after(close);
  const account = "trigger:brand",
    end = "2099-01-01T00:00:00.000Z",
    now = new Date().toISOString();
  insert(raw, "channels", {
    id: "brand",
    organization_id: "org_tngo",
    slug: "example-brand",
    name: "Example",
    channel_type: "manufacturer",
    verification_status: "verified",
    publishing_status: "active",
  });
  insert(raw, "channel_studio_workspaces", {
    channel_id: "brand",
    organization_id: "org_tngo",
    status: "active",
    terms_version: "channel_media_terms_v1",
    created_by: "trigger:owner",
    updated_by: "trigger:owner",
  });
  insert(raw, "channel_invitations", {
    id: "ci",
    organization_id: "org_tngo",
    channel_id: "brand",
    invited_email: "brand@example.test",
    token_sha256: "b".repeat(64),
    expires_at: end,
    invited_by: "trigger:owner",
  });
  insert(raw, "invitations", {
    id: "b",
    role: "brand",
    channel_invitation_id: "ci",
    email: "brand@example.test",
    token_hash: "b".repeat(64),
    invited_by: "trigger:owner",
    created_at: now,
    updated_at: now,
    expires_at: end,
  });
  insert(raw, "account_identity_bindings", {
    table_name: "invitations",
    record_id: "b",
    account_user_id: account,
    evidence_reference: "brand-fixture",
  });
  insert(raw, "account_identity_bindings", {
    table_name: "channel_invitations",
    record_id: "ci",
    account_user_id: account,
    evidence_reference: "brand-fixture",
  });
  raw
    .prepare(
      "UPDATE invitations SET status='accepted',accepted_user_id=?,accepted_at=?,claim_id='claim' WHERE id='b'",
    )
    .run(account, now);
  const record = (decision) =>
    insert(raw, "invitation_membership_decisions", {
      invitation_id: "b",
      decision,
      actor_id: "trigger:owner",
      created_at: Date.now(),
    });
  record("grant");
  const state = await load("lib/server/membership-state.ts");
  const { membershipAccount } = await load("lib/server/membership-account.ts", {
    ...state,
    getD1: () => db,
    stripeRequest: () => assert.fail("no provider calls"),
  });
  const gift = await membershipAccount(account);
  assert.equal(gift.complimentary.active, true);
  assert.equal(gift.complimentary.periodEnd, null);
  assert.equal(gift.status, null);
  raw
    .prepare("INSERT INTO memberships VALUES(?,?,?,?,?,?,?,?)")
    .run(account, "active", end, 0, "cus_test", "sub_test", 1, 1);
  record("revoke");
  assert.equal((await state.getMembership(db, account)).periodEnd, end);
  assert.equal(
    raw.prepare("SELECT count(*) n FROM channel_memberships WHERE status='active'").get().n,
    1,
  );
});

test("erasure removes owner attribution without revoking a recipient and missing grant storage fails closed", async (t) => {
  const { raw, db, close } = await studiosFixture();
  t.after(close);
  const actor = "trigger:deleted-owner",
    recipient = "trigger:recipient",
    now = new Date().toISOString();
  insert(raw, "invitations", {
    id: "i",
    email: "viewer@example.test",
    role: "viewer",
    token_hash: "d".repeat(64),
    invited_by: "trigger:other",
    created_at: now,
    updated_at: now,
    expires_at: "2099-01-01T00:00:00.000Z",
  });
  insert(raw, "account_identity_bindings", {
    table_name: "invitations",
    record_id: "i",
    account_user_id: recipient,
    evidence_reference: "fixture",
  });
  raw
    .prepare(
      "UPDATE invitations SET status='accepted',accepted_user_id=?,accepted_at=?,claim_id='claim' WHERE id='i'",
    )
    .run(recipient, now);
  insert(raw, "invitation_membership_decisions", {
    invitation_id: "i",
    decision: "grant",
    actor_id: actor,
    created_at: Date.now(),
  });
  insert(raw, "account_deletions", {
    account_user_id: actor,
    email: "",
    requested_at: "2020-01-01",
    purge_after: "2020-02-01",
    clerk_deleted_at: "2020-02-02",
  });
  const { redactSharedAccountData } = await load(
    "lib/server/account-redaction.ts",
    await load("lib/server/crypto.ts"),
  );
  await redactSharedAccountData(
    db,
    { accountUserId: actor, email: "" },
    new Set(["invitation_membership_decisions"]),
  );
  assert.notEqual(
    raw.prepare("SELECT actor_id FROM invitation_membership_decisions").get().actor_id,
    actor,
  );
  const state = await load("lib/server/membership-state.ts");
  assert.equal((await state.getMembership(db, recipient)).active, true);
  raw.exec("DROP TABLE invitation_membership_decisions");
  assert.equal((await state.getMembership(db, recipient)).active, false);
  await assert.rejects(
    state.complimentaryMembership(
      {
        prepare() {
          throw Error("database unavailable");
        },
      },
      recipient,
    ),
    /database unavailable/,
  );
});
