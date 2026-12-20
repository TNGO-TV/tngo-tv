import assert from "node:assert/strict";
import test from "node:test";
import { personalProfileFixture } from "./helpers/personal-profile-fixture.mjs";
const input = {
  displayName: "Private Range Member",
  bio: "This is private fixture text.",
  interests: ["precision"],
  version: 0,
};

test("Personal actual session boundary and migrated DB save/reload privately without side-effect consent or grants", async () => {
  const f = await personalProfileFixture();
  try {
    const before = f.snapshot(),
      initial = await f.read();
    assert.deepEqual(initial.profile, { displayName: "", bio: "", interests: [], version: 0 });
    assert.match(initial.profileScope, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(initial), /Legal|fixture.test|user_personal/);
    assert.equal((await f.save(input, initial.profileScope)).status, 200);
    assert.deepEqual((await f.read()).profile, { ...input, version: 1 });
    assert.deepEqual(f.snapshot(), before);
    const consent = await f.dispatch(f.request("/api/v1/newsletter-preferences"));
    assert.equal(consent.status, 200);
    assert.equal((await consent.json()).subscribed, false);
    assert.equal((await f.read("B")).profile.version, 0);
    for (const path of ["/api/account/community-profile", "/api/account/community-verification"]) {
      const response = await f.dispatch(f.request(path));
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    }
  } finally {
    f.close();
  }
});

test("account switch rejects stale Personal drafts and identity-review actions even when both accounts share a version", async () => {
  const f = await personalProfileFixture();
  try {
    const a = await f.read(),
      b = await f.read("B");
    assert.notEqual(a.profileScope, b.profileScope);
    assert.equal((await f.save(input, a.profileScope, "B")).status, 409);
    assert.equal((await f.read("B")).profile.version, 0);
    await f.save(input, a.profileScope);
    await f.save({ ...input, displayName: "Other Private Member" }, b.profileScope, "B");
    const changed = await f.save(
      { ...input, version: 1, displayName: "Stale A draft" },
      a.profileScope,
      "B",
    );
    assert.equal(changed.status, 409);
    assert.equal((await changed.json()).error, "PROFILE_ACCOUNT_CHANGED");
    const review = await f.dispatch(
      f.request("/api/account/community-verification", {
        account: "B",
        method: "POST",
        body: { version: 0 },
        headers: { "x-tngo-profile-scope": a.profileScope },
      }),
    );
    assert.equal(review.status, 409);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM community_verifications").get().n, 0);
    assert.equal((await f.read("B")).profile.displayName, "Other Private Member");
    assert.equal((await f.read()).profile.displayName, input.displayName);
  } finally {
    f.close();
  }
});

test("parallel create/update CAS has one winner and committed-lost reply cannot silently overwrite", async () => {
  const f = await personalProfileFixture();
  try {
    const a = await f.read();
    const create = await Promise.all([
      f.save(input, a.profileScope),
      f.save({ ...input, displayName: "Second create" }, a.profileScope),
    ]);
    assert.deepEqual(create.map((r) => r.status).sort(), [200, 409]);
    const saved = await f.read();
    const update = await Promise.all(
      ["One", "Two"].map((name) =>
        f.save({ ...saved.profile, displayName: "Concurrent " + name }, a.profileScope),
      ),
    );
    assert.deepEqual(update.map((r) => r.status).sort(), [200, 409]);
    const current = await f.read();
    assert.equal(current.profile.version, 2);
    const lost = await f.save(
      { ...current.profile, bio: "Committed before response was lost" },
      a.profileScope,
    );
    assert.equal(lost.status, 200);
    assert.equal(
      (
        await f.save(
          { ...current.profile, bio: "Committed before response was lost" },
          a.profileScope,
        )
      ).status,
      409,
    );
    assert.equal((await f.read()).profile.bio, "Committed before response was lost");
  } finally {
    f.close();
  }
});

test("revoked local sessions, signed-out requests and signed negative issuer claims cannot read or mutate Personal information", async () => {
  const f = await personalProfileFixture();
  try {
    const a = await f.read();
    await f.save(input, a.profileScope);
    const forge = {
      "oai-authenticated-user-email": "owner@fixture.test",
      "oai-authenticated-user-id": "trigger:user_personalA",
      "x-tngo-profile-scope": a.profileScope,
    };
    // Signed current claims are enforceable. Invalidation of an earlier cookie after
    // an issuer-only status change remains pending the authenticated lifecycle contract.
    for (const state of ["signed-out", "revoked", "banned", "locked", "unverified"]) {
      f.revoked.clear();
      const profile = f.issuerAccounts.get("user_personalA");
      profile.banned = false;
      profile.locked = false;
      profile.email_verified = true;
      await f.signIn("A");
      if (state === "revoked") f.revoked.add("fixture_A");
      if (state === "banned") profile.banned = true;
      if (state === "locked") profile.locked = true;
      if (state === "unverified") profile.email_verified = false;
      for (const [path, method, body] of [
        ["/api/account/community-profile", "GET"],
        ["/api/account/community-profile", "PUT", input],
        ["/api/account/community-verification", "GET"],
        ["/api/account/community-verification", "POST", { version: 0 }],
      ]) {
        const response = await f.dispatch(
          f.request(path, {
            account: state === "signed-out" ? null : "A",
            method,
            body,
            headers: {
              ...forge,
              ...(["banned", "locked", "unverified"].includes(state)
                ? { authorization: "Bearer " + f.issueCurrentToken("A") }
                : {}),
            },
          }),
        );
        assert.equal(response.status, 401, state + " " + method);
        assert.doesNotMatch(await response.text(), /Private Range|private fixture text/);
      }
    }
    assert.equal(f.raw.prepare("SELECT version FROM community_member_profiles").get().version, 1);
  } finally {
    f.close();
  }
});

test("forged accounts, origins, grants and malformed bodies fail closed without leakage or side effects", async () => {
  const f = await personalProfileFixture();
  try {
    const { profileScope } = await f.read(),
      before = f.snapshot();
    for (const extra of [
      { accountUserId: "trigger:user_personalB" },
      { organizationId: "org_other" },
      { slug: "public-personal" },
      { public: true },
      { consentConfirmed: true },
      { verified: true },
    ]) {
      assert.equal((await f.save({ ...input, ...extra }, profileScope)).status, 400);
    }
    for (const value of ["", "f".repeat(64)])
      assert.equal((await f.save(input, value)).status, 409);
    const cross = await f.dispatch(
      f.request(undefined, {
        method: "PUT",
        body: input,
        headers: { origin: "https://evil.test", "x-tngo-profile-scope": profileScope },
      }),
    );
    assert.equal(cross.status, 403);
    for (const [body, status] of [
      ["{", 400],
      ["x".repeat(4097), 413],
    ])
      assert.equal(
        (
          await f.dispatch(
            f.request(undefined, {
              method: "PUT",
              body,
              headers: { "x-tngo-profile-scope": profileScope },
            }),
          )
        ).status,
        status,
      );
    assert.deepEqual(f.snapshot(), before);
    assert.equal(f.raw.prepare("SELECT count(*) n FROM community_member_profiles").get().n, 0);
  } finally {
    f.close();
  }
});

test("actual Personal public route rejects every unknown/display-name/subject slug without reading a private profile", async () => {
  const f = await personalProfileFixture();
  try {
    const a = await f.read();
    await f.save(input, a.profileScope);
    f.failReads(true);
    for (const account of [null, "A", "B"])
      for (const slug of [
        "unknown-personal",
        "Private%20Range%20Member",
        "clerk%3Auser_personalA",
        "user_personalA",
        "%3Cscript%3E",
      ]) {
        const response = await f.dispatch(f.request("/viewers/" + slug, { account }));
        assert.equal(response.status, 404);
        assert.equal(await response.text(), "Not found");
      }
  } finally {
    f.close();
  }
});

test("database failure remains redacted and retry preserves version and private draft", async () => {
  const f = await personalProfileFixture();
  try {
    const a = await f.read();
    await f.save(input, a.profileScope);
    f.failWrites(true);
    const failure = await f.save(
      { ...input, version: 1, bio: "Retain this draft" },
      a.profileScope,
    );
    assert.equal(failure.status, 503);
    assert.doesNotMatch(await failure.text(), /fixture write|SQL|trigger/i);
    assert.equal((await f.read()).profile.version, 1);
    f.failWrites(false);
    assert.equal(
      (await f.save({ ...input, version: 1, bio: "Retain this draft" }, a.profileScope)).status,
      200,
    );
    f.failReads(true);
    const read = await f.dispatch(f.request());
    assert.equal(read.status, 503);
    assert.doesNotMatch(await read.text(), /fixture database/);
    f.failReads(false);
    assert.equal((await f.read()).profile.bio, "Retain this draft");
  } finally {
    f.close();
  }
});

test("explicit verification revocation is private and profile edits never restore verification or consent", async () => {
  const f = await personalProfileFixture();
  try {
    const a = await f.read();
    await f.save(input, a.profileScope);
    const response = await f.dispatch(
      f.request("/api/account/community-verification", {
        method: "POST",
        body: { version: 0 },
        headers: { "x-tngo-profile-scope": a.profileScope },
      }),
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).participationOpen, false);
    await f.deps.reviewCommunityVerification(
      "trigger:user_personalA",
      "trigger:user_fixtureReviewer",
      {
        version: 1,
        decision: "approved",
        method: "assisted_identity_review",
        evidenceReference: "fixture_review_opaque",
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        confirmedCheck: true,
      },
    );
    await f.deps.reviewCommunityVerification(
      "trigger:user_personalA",
      "trigger:user_fixtureReviewer",
      { version: 2, decision: "revoked" },
    );
    await f.save({ ...input, version: 1, displayName: "Changed private name" }, a.profileScope);
    const revoked = await (
      await f.dispatch(f.request("/api/account/community-verification"))
    ).json();
    assert.equal(revoked.verification.status, "revoked");
    assert.equal(revoked.verification.verified, false);
    assert.equal(revoked.participationOpen, false);
    assert.doesNotMatch(JSON.stringify(revoked), /fixture_review_opaque|fixtureReviewer/);
    assert.equal(
      (
        await (
          await f.dispatch(f.request("/api/account/community-verification", { account: "B" }))
        ).json()
      ).verification.status,
      "not_requested",
    );
    assert.equal(f.raw.prepare("SELECT count(*) n FROM newsletter_preferences").get().n, 0);
  } finally {
    f.close();
  }
});
