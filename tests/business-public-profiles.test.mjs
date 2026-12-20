import assert from "node:assert/strict";
import test from "node:test";
import { publicProfileFixture } from "./helpers/public-profile-fixture.mjs";
import { load, insert } from "./helpers/studios-fixture.mjs";
async function fixture() {
  const f = await publicProfileFixture(undefined, { channelKind: "business" });
  const identity = await load("lib/server/channel-identity-review.ts", f.deps);
  const business = await load("lib/server/business-public-profiles.ts", {
    ...f.deps,
    ...f.helpers,
  });
  return { ...f, identity, business };
}
const details = {
  description: "A real reviewed business introduction.",
  officialContactUrl: "https://business.example/contact",
  recipients: [],
  services: [
    {
      title: "Repair service",
      description: "Book a supported product repair through our service team.",
      url: "https://business.example/repair",
    },
  ],
  updates: [
    {
      title: "Business news",
      description: "An approved update.",
      url: "https://business.example/news",
      kind: "News",
    },
  ],
};
const decision = (version) => ({
  expectedVersion: version,
  action: "verify",
  reason: "Owner reviewed registered business evidence",
  evidenceReference: "fixture:business-registration:123",
});
test("Business workflow persists services, explicitly reviews identity and publishes only the exact approved snapshot", async (t) => {
  const f = await fixture();
  t.after(f.close);
  await f.save(0, details);
  await assert.rejects(f.review(1), (error) => error.code === "PROFILE_IDENTITY_APPROVAL_REQUIRED");
  assert.equal(await f.business.getPublishedBusinessProfile(f.channelId), null);
  const verified = await f.identity.reviewChannelIdentity(
    f.channelId,
    "owner@fixture.test",
    f.request,
    decision(1),
  );
  assert.equal(verified.verificationStatus, "verified");
  assert.equal(verified.publishingStatus, "draft");
  for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
  await f.review(1);
  const published = await f.business.getPublishedBusinessProfile(f.channelId);
  assert.equal(published.channelPath, "/businesses/" + f.channelId);
  assert.deepEqual(published.services, details.services);
  assert.ok(published.hero.image.startsWith("/api/v1/business-artwork/"));
  assert.equal(await f.helpers.getPublishedBrandProfile(f.channelId), null);
  assert.equal(await f.helpers.getPublishedBrandProfile(f.channelId, "creator"), null);
  await f.save(2, {
    ...details,
    description: "A newer private business draft.",
    services: [{ ...details.services[0], title: "Private new service" }],
  });
  assert.deepEqual(
    (await f.business.getPublishedBusinessProfile(f.channelId)).services,
    details.services,
  );
  const current = await f.identity.getChannelIdentityReview(f.channelId);
  await f.identity.reviewChannelIdentity(f.channelId, "owner@fixture.test", f.request, {
    ...decision(current.version),
    action: "revoke",
  });
  assert.equal(await f.business.getPublishedBusinessProfile(f.channelId), null);
  const revoked = await f.identity.getChannelIdentityReview(f.channelId);
  await f.identity.reviewChannelIdentity(
    f.channelId,
    "owner@fixture.test",
    f.request,
    decision(revoked.version),
  );
  assert.equal(
    await f.business.getPublishedBusinessProfile(f.channelId),
    null,
    "Re-verification must not resurrect an old published page",
  );
  await f.review(3);
  assert.equal(
    (await f.business.getPublishedBusinessProfile(f.channelId)).services[0].title,
    "Private new service",
  );
  await f.review(4, "withdraw");
  assert.equal(await f.business.getPublishedBusinessProfile(f.channelId), null);
});
test("Business service fields are bounded and cannot inject URLs, private metadata or Brand/Creator services", async (t) => {
  const f = await fixture();
  t.after(f.close);
  for (const services of [
    [{ ...details.services[0], url: "javascript:alert(1)" }],
    [{ ...details.services[0], url: "https://user:secret@example.test" }],
    [{ ...details.services[0], internalCost: 12 }],
    Array(13).fill(details.services[0]),
    [{ ...details.services[0], description: "" }],
  ]) {
    assert.throws(() => f.helpers.validateBrandProfileDraft({ ...details, services }, "business"));
  }
  assert.throws(() =>
    f.helpers.validateBrandProfileDraft(
      { ...details, userExperienceVideoIds: ["unreviewed"] },
      "business",
    ),
  );
  for (const kind of ["manufacturer", "creator"])
    assert.throws(() =>
      f.helpers.validateBrandProfileDraft({ ...f.draft, services: details.services }, kind),
    );
  const profile = await f.business.getBusinessPublicProfile(f.channelId);
  assert.equal(profile.version, 0);
  await assert.rejects(
    f.business.getBusinessPublicProfile("foreign"),
    (error) => error.status === 404,
  );
});
test("Business publication loses its entire transaction when owner, workspace or identity changes", async (t) => {
  for (const scenario of ["owner", "workspace", "identity"]) {
    const f = await fixture();
    try {
      await f.save(0, details);
      for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
      await f.identity.reviewChannelIdentity(
        f.channelId,
        "owner@fixture.test",
        f.request,
        decision(1),
      );
      f.setRace(() =>
        scenario === "owner"
          ? f.raw.exec(
              "UPDATE organization_memberships SET status='revoked' WHERE user_email='owner@fixture.test'",
            )
          : scenario === "workspace"
            ? f.raw
                .prepare(
                  "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
                )
                .run(f.channelId)
            : f.raw
                .prepare("UPDATE channels SET verification_status='pending' WHERE id=?")
                .run(f.channelId),
      );
      await assert.rejects(f.review(1), (error) => error.code === "PROFILE_VERSION_CONFLICT");
      assert.equal(await f.business.getPublishedBusinessProfile(f.channelId), null);
      assert.equal(
        f.raw
          .prepare("SELECT count(*) n FROM channel_relationship_disclosures WHERE channel_id=?")
          .get(f.channelId).n,
        0,
      );
      assert.equal(
        f.raw
          .prepare(
            "SELECT count(*) n FROM channel_audit_events WHERE action='channel_public_profile.published'",
          )
          .get().n,
        0,
      );
    } finally {
      f.close();
    }
  }
});
test("Identity decisions reject stale revisions and cross-company scope and cannot fabricate audit evidence after revocation", async (t) => {
  const f = await fixture();
  t.after(f.close);
  f.setAccountId("fixture-editor");
  await assert.rejects(
    f.identity.reviewChannelIdentity(f.channelId, "editor@fixture.test", f.request, decision(1)),
    (error) => error.status === 403,
  );
  f.setAccountId("fixture-owner");
  await assert.rejects(
    f.identity.reviewChannelIdentity(f.channelId, "owner@fixture.test", f.request, decision(9)),
    (error) => error.code === "IDENTITY_REVIEW_CONFLICT",
  );
  await assert.rejects(
    f.identity.reviewChannelIdentity(f.channelId, "owner@fixture.test", f.request, {
      ...decision(1),
      actor: "forged",
    }),
    (error) => error.status === 400,
  );
  insert(f.raw, "organizations", {
    id: "org_foreign",
    slug: "foreign",
    name: "Other company",
    kind: "brand",
  });
  insert(f.raw, "channels", {
    id: "foreign",
    organization_id: "org_foreign",
    slug: "foreign",
    name: "Foreign Business",
    channel_type: "business",
    version: 1,
  });
  insert(f.raw, "channel_studio_workspaces", {
    channel_id: "foreign",
    organization_id: "org_foreign",
    status: "active",
    template_key: "standard_channel_v1",
    template_version: 1,
    terms_version: "channel_media_terms_v1",
    created_by: "owner@fixture.test",
    updated_by: "owner@fixture.test",
    version: 1,
  });
  await assert.rejects(
    f.identity.reviewChannelIdentity("foreign", "owner@fixture.test", f.request, decision(1)),
    (error) => error.status === 404,
  );
  f.setRace(() =>
    f.raw.exec(
      "UPDATE organization_memberships SET status='revoked' WHERE user_email='owner@fixture.test'",
    ),
  );
  await assert.rejects(
    f.identity.reviewChannelIdentity(f.channelId, "owner@fixture.test", f.request, decision(1)),
    (error) => error.code === "IDENTITY_REVIEW_CONFLICT",
  );
  assert.equal(
    f.raw.prepare("SELECT verification_status FROM channels WHERE id=?").get(f.channelId)
      .verification_status,
    "pending",
  );
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM channel_audit_events WHERE action LIKE 'channel_identity.%'")
      .get().n,
    0,
  );
});
test("Identity audit failure atomically rolls back verification and never enables publication", async (t) => {
  const f = await fixture();
  t.after(f.close);
  f.raw.exec(
    "CREATE TRIGGER deny_identity_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='channel_identity.verified' BEGIN SELECT RAISE(ABORT,'fixture audit failure');END",
  );
  await assert.rejects(
    f.identity.reviewChannelIdentity(f.channelId, "owner@fixture.test", f.request, decision(1)),
    /fixture audit failure/,
  );
  const identity = await f.identity.getChannelIdentityReview(f.channelId);
  assert.equal(identity.version, 1);
  assert.equal(identity.verificationStatus, "pending");
  assert.equal(identity.publishingStatus, "draft");
});
test("Identity HTTP entry checks same-origin owner before reading untrusted review input", async (t) => {
  const f = await fixture();
  t.after(f.close);
  let actor = "owner@fixture.test";
  const { requireSameOrigin } = await load("lib/server/request.ts", {
    getD1: () => f.db,
    getCustomerContext: () => null,
    ...(await load("lib/server/crypto.ts")),
  });
  const owner = await load("lib/server/studio.ts", {
    getD1: () => f.db,
    apiError: f.deps.apiError,
    requireSameOrigin,
    requireActor: () => ({ actor, response: null }),
    ownerIdentityAllowed: () => true,
    actorUserId: () => (actor === "owner@fixture.test" ? "fixture-owner" : "fixture-editor"),
  });
  const route = await load("app/api/studio/channel-identities/[slug]/route.ts", {
    ...f.deps,
    ...f.identity,
    ...owner,
  });
  const context = { params: Promise.resolve({ slug: f.channelId }) };
  const request = (origin) =>
    new Request("https://tngo.tv/api/studio/channel-identities/" + f.channelId, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(decision(1)),
    });
  assert.equal((await route.POST(request("https://foreign.example"), context)).status, 403);
  actor = "editor@fixture.test";
  assert.equal((await route.POST(request("https://tngo.tv"), context)).status, 403);
  actor = "owner@fixture.test";
  const response = await route.POST(request("https://tngo.tv"), context);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await response.json()).identity.verificationStatus, "verified");
});

function publicationRows(f) {
  return {
    channel: f.raw.prepare("SELECT * FROM channels WHERE id=?").get(f.channelId),
    profile: f.raw
      .prepare("SELECT * FROM channel_public_profiles WHERE channel_id=?")
      .get(f.channelId),
    disclosures: f.raw
      .prepare("SELECT * FROM channel_relationship_disclosures WHERE channel_id=? ORDER BY id")
      .all(f.channelId),
    audits: f.raw
      .prepare("SELECT * FROM channel_audit_events WHERE channel_id=? ORDER BY id")
      .all(f.channelId),
  };
}
test("ignored Creator and Business identity audit rolls back verification and revocation completely", async (t) => {
  for (const channelKind of ["creator", "business"])
    for (const action of ["verify", "revoke"]) {
      await t.test(channelKind + " " + action, async () => {
        const f = await publicProfileFixture(undefined, { channelKind });
        try {
          const identity = await load("lib/server/channel-identity-review.ts", f.deps);
          if (action === "revoke")
            await identity.reviewChannelIdentity(
              f.channelId,
              "owner@fixture.test",
              f.request,
              decision(1),
            );
          const current = await identity.getChannelIdentityReview(f.channelId);
          const before = publicationRows(f);
          const auditAction =
            action === "verify" ? "channel_identity.verified" : "channel_identity.revoked";
          f.raw.exec(
            "CREATE TRIGGER ignore_identity_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='" +
              auditAction +
              "' BEGIN SELECT RAISE(IGNORE);END",
          );
          await assert.rejects(
            identity.reviewChannelIdentity(f.channelId, "owner@fixture.test", f.request, {
              ...decision(current.version),
              action,
            }),
            (error) => error.code === "IDENTITY_REVIEW_CONFLICT",
          );
          assert.deepEqual(
            publicationRows(f),
            before,
            "No identity, channel version or audit side effect may survive a missing audit receipt",
          );
        } finally {
          f.close();
        }
      });
    }
});
test("ignored Business publication audit rolls back publish and withdrawal including disclosures", async (t) => {
  for (const action of ["publish", "withdraw"])
    await t.test(action, async () => {
      const f = await fixture();
      try {
        await f.save(0, details);
        for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"])
          f.artwork(slot);
        await f.identity.reviewChannelIdentity(
          f.channelId,
          "owner@fixture.test",
          f.request,
          decision(1),
        );
        if (action === "withdraw") await f.review(1);
        const before = publicationRows(f);
        const auditAction =
          action === "publish"
            ? "channel_public_profile.published"
            : "channel_public_profile.withdrawn";
        f.raw.exec(
          "CREATE TRIGGER ignore_profile_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='" +
            auditAction +
            "' BEGIN SELECT RAISE(IGNORE);END",
        );
        await assert.rejects(
          f.review(action === "publish" ? 1 : 2, action),
          (error) => error.code === "PROFILE_VERSION_CONFLICT",
        );
        assert.deepEqual(
          publicationRows(f),
          before,
          "The exact prior profile, identity, disclosure and audit state must survive",
        );
        assert.equal(
          Boolean(await f.business.getPublishedBusinessProfile(f.channelId)),
          action === "withdraw",
        );
      } finally {
        f.close();
      }
    });
});
