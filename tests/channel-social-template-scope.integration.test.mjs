import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { channelPortalAcceptanceFixture } from "./helpers/channel-portal-acceptance-fixture.mjs";
import { insert } from "./helpers/studios-fixture.mjs";

const input = {
  provider: "youtube",
  label: "Reviewed synthetic social profile",
  handle: "@synthetic",
  profileUrl: "https://example.test/synthetic#ignored",
};
for (const kind of ["brand", "creator", "business"])
  test(
    kind +
      " actual social handlers persist pending links, owner review, CAS and withdrawal with scoped roles",
    async (t) => {
      const f = await channelPortalAcceptanceFixture();
      t.after(f.close);
      const base = "/api/brand-studio/channels/" + f.slugs[kind] + "/social-links";
      f.setIdentity("editor");
      let response = await f.dispatch(f.request(base, "POST", input));
      assert.equal(response.status, 201, await response.clone().text());
      const link = (await response.json()).socialLink,
        path = base + "/" + link.id;
      assert.equal(link.profileUrl, "https://example.test/synthetic");
      assert.equal(link.visibility, "pending_review");
      assert.equal((await f.dispatch(f.request(base, "POST", input))).status, 409);
      let privateState = await (
        await f.dispatch(f.request("/api/brand-studio/channels/" + f.slugs[kind]))
      ).json();
      assert.equal(
        privateState.socialLinks.find((item) => item.id === link.id).visibility,
        "pending_review",
      );
      const before = f.raw.prepare("SELECT * FROM channel_social_links WHERE id=?").get(link.id);
      for (const role of ["editor", "viewer", "member", "signed-out"]) {
        f.setIdentity(role);
        assert.equal(
          (await f.dispatch(f.request(path, "PATCH", { visibility: "public", version: 1 }))).status,
          role === "signed-out" ? 401 : 403,
        );
      }
      assert.deepEqual(
        f.raw.prepare("SELECT * FROM channel_social_links WHERE id=?").get(link.id),
        before,
      );
      f.setIdentity("owner");
      // Existing Brand fixture is initially unverified; publication must still require its established identity gate.
      if (kind === "brand")
        await f.deps.reviewBrandPublicProfile(f.slug, "owner@fixture.test", f.request("/review"), {
          expectedVersion: 1,
          action: "publish",
          officialChannelDisclosure: "Synthetic approved Brand fixture.",
        });
      response = await f.dispatch(f.request(path, "PATCH", { visibility: "public", version: 1 }));
      assert.equal(response.status, 200, await response.clone().text());
      assert.equal(
        (await f.dispatch(f.request(path, "PATCH", { visibility: "hidden", version: 1 }))).status,
        409,
      );
      const cross =
        "/api/brand-studio/channels/" +
        f.slugs[kind === "brand" ? "creator" : "brand"] +
        "/social-links/" +
        link.id;
      assert.equal(
        (await f.dispatch(f.request(cross, "PATCH", { visibility: "hidden", version: 2 }))).status,
        409,
      );
      assert.equal(
        (
          await f.dispatch(
            f.request(
              path,
              "PATCH",
              { visibility: "hidden", version: 2 },
              { origin: "https://foreign.test" },
            ),
          )
        ).status,
        403,
      );
      assert.equal(
        (await f.dispatch(f.request(path, "PATCH", { visibility: "hidden", version: 2 }))).status,
        200,
      );
      assert.equal(
        f.raw.prepare("SELECT visibility,version FROM channel_social_links WHERE id=?").get(link.id)
          .visibility,
        "hidden",
      );
      for (const role of ["viewer", "member", "signed-out"]) {
        f.setIdentity(role);
        assert.equal(
          (
            await f.dispatch(
              f.request(base, "POST", { ...input, profileUrl: "https://example.test/" + role }),
            )
          ).status,
          role === "signed-out" ? 401 : 403,
        );
      }
      f.setIdentity("editor");
      f.identity.accountUserId = "unrelated-account";
      assert.equal((await f.dispatch(f.request(base, "POST", input))).status, 403);
      f.setIdentity("editor");
      f.revoke("editor", f.channels[kind]);
      assert.equal((await f.dispatch(f.request(base, "POST", input))).status, 403);
      assert.equal(
        f.raw
          .prepare(
            "SELECT count(*) n FROM channel_audit_events WHERE entity_id=? AND action LIKE 'channel_social_link.%'",
          )
          .get(link.id).n,
        3,
      );
    },
  );

function seedChannel(raw, id, kind = "creator", org = "org_tngo", workspace = true) {
  insert(raw, "channels", {
    id,
    organization_id: org,
    slug: id,
    name: "Synthetic " + id,
    channel_type: kind,
    verification_status: "verified",
    publishing_status: "active",
  });
  if (workspace)
    insert(raw, "channel_studio_workspaces", {
      channel_id: id,
      organization_id: org,
      status: "active",
      template_key: "standard_channel_v1",
      template_version: 1,
      terms_version: "channel_media_terms_v1",
      created_by: "owner@fixture.test",
      updated_by: "owner@fixture.test",
    });
}
function social(raw, id, channel, org = "org_tngo", fields = {}) {
  insert(raw, "channel_social_links", {
    id,
    organization_id: org,
    channel_id: channel,
    provider: "website",
    label: "Synthetic " + id,
    profile_url: "https://example.test/" + id,
    visibility: "pending_review",
    created_by: "owner@fixture.test",
    updated_by: "owner@fixture.test",
    ...fields,
  });
}
test("0058 expands only active same-company Creator/Business workspaces and preserves unknown/inactive/tenant denials", async (t) => {
  const f = await channelPortalAcceptanceFixture();
  t.after(f.close);
  insert(f.raw, "organizations", {
    id: "foreign",
    slug: "foreign",
    name: "Foreign",
    kind: "brand",
  });
  for (const kind of ["creator", "business"]) {
    seedChannel(f.raw, "foreign-" + kind, kind, "foreign");
    assert.throws(
      () => social(f.raw, "foreign-social-" + kind, "foreign-" + kind, "foreign"),
      /workspace mismatch/,
    );
    seedChannel(f.raw, "missing-" + kind, kind, "org_tngo", false);
    assert.throws(
      () => social(f.raw, "missing-social-" + kind, "missing-" + kind),
      /workspace mismatch/,
    );
    assert.throws(
      () => social(f.raw, "mismatch-" + kind, f.channels[kind], "foreign"),
      /workspace mismatch/,
    );
    social(f.raw, "accepted-" + kind, f.channels[kind]);
    assert.throws(
      () =>
        f.raw
          .prepare("UPDATE channel_social_links SET channel_id=? WHERE id=?")
          .run(f.channels.brand, "accepted-" + kind),
      /workspace mismatch/,
    );
    f.raw
      .prepare(
        "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
      )
      .run(f.channels[kind]);
    assert.throws(() => social(f.raw, "suspended-" + kind, f.channels[kind]), /workspace mismatch/);
    assert.throws(
      () =>
        f.raw
          .prepare("UPDATE channel_social_links SET visibility='public' WHERE id=?")
          .run("accepted-" + kind),
      /workspace mismatch/,
    );
  }
  for (const kind of ["range", "instructor", "platform"]) {
    const id = "unsupported-" + kind;
    seedChannel(f.raw, id, kind, "org_tngo", kind !== "platform");
    assert.throws(() => social(f.raw, "unsupported-social-" + kind, id), /workspace mismatch/);
  }
  assert.throws(() => social(f.raw, "unknown-social", "unknown-channel"), /workspace mismatch/);
});
test("0024 to 0058 upgrade preserves existing Brand/Originals rows and independent publication guards", async (t) => {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  t.after(() => raw.close());
  const files = (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort();
  for (const file of files.filter((f) => Number(f.slice(0, 4)) <= 24)) {
    raw.exec(await readFile("drizzle/" + file, "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  seedChannel(raw, "legacy-brand", "manufacturer", undefined, false);
  insert(raw, "channels", {
    id: "channel_tngo_originals",
    organization_id: "org_tngo",
    slug: "tngo-originals",
    name: "Originals",
    channel_type: "platform",
    verification_status: "verified",
    publishing_status: "active",
  });
  insert(raw, "organization_memberships", {
    id: "social-owner",
    organization_id: "org_tngo",
    user_email: "owner@fixture.test",
    role: "owner",
    status: "active",
  });
  social(raw, "legacy-brand-social", "legacy-brand", undefined, { visibility: "public" });
  social(raw, "legacy-originals-social", "channel_tngo_originals", undefined, {
    visibility: "public",
  });
  seedChannel(raw, "old-creator", "creator");
  assert.throws(() => social(raw, "old-denied", "old-creator"), /workspace mismatch/);
  const rows = raw.prepare("SELECT * FROM channel_social_links ORDER BY id").all();
  const guards = raw
    .prepare(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN ('channel_social_links_public_brand_insert','channel_social_links_public_brand_update','channel_social_links_platform_owner_public_insert','channel_social_links_platform_owner_public_update') ORDER BY name",
    )
    .all();
  for (const file of files.filter((f) => Number(f.slice(0, 4)) > 24))
    raw.exec(await readFile("drizzle/" + file, "utf8"));
  assert.deepEqual(
    raw.prepare("SELECT * FROM channel_social_links ORDER BY id").all(),
    rows.map((row) => Object.assign(Object.create(null), row, { actor_account_user_id: null })),
  );
  const upgradedGuards = raw
    .prepare(
      "SELECT name,sql FROM sqlite_master WHERE type='trigger' AND name IN ('channel_social_links_public_brand_insert','channel_social_links_public_brand_update','channel_social_links_platform_owner_public_insert','channel_social_links_platform_owner_public_update') ORDER BY name",
    )
    .all();
  assert.deepEqual(
    upgradedGuards.map((guard) => guard.name),
    guards.map((guard) => guard.name),
  );
  for (const guard of upgradedGuards) {
    if (guard.name.includes("platform_owner")) {
      assert.match(guard.sql, /m\.account_user_id = NEW\.actor_account_user_id/);
      assert.doesNotMatch(guard.sql, /m\.user_email/);
    } else
      assert.deepEqual(
        guard,
        guards.find((prior) => prior.name === guard.name),
      );
  }
  social(raw, "creator-after-upgrade", "old-creator");
  seedChannel(raw, "new-business", "business");
  social(raw, "business-after-upgrade", "new-business");
  assert.throws(
    () =>
      social(raw, "editor-originals", "channel_tngo_originals", undefined, {
        visibility: "public",
        created_by: "editor@fixture.test",
      }),
    /owner/,
  );
  raw.prepare("UPDATE channels SET verification_status='pending' WHERE id='new-business'").run();
  assert.throws(
    () =>
      raw
        .prepare(
          "UPDATE channel_social_links SET visibility='public' WHERE id='business-after-upgrade'",
        )
        .run(),
    /verified/,
  );
  assert.deepEqual(raw.prepare("PRAGMA foreign_key_check").all(), []);
});

for (const kind of ["creator", "business"])
  test(
    kind +
      " public social DTO uses the actual reviewed profile and excludes private/hidden links across revocation",
    async (t) => {
      const f = await channelPortalAcceptanceFixture();
      t.after(f.close);
      const base = "/api/brand-studio/channels/" + f.slugs[kind] + "/social-links",
        publicPath = "/api/v1/channels/" + f.slugs[kind] + "/social-links";
      const publicGet = () => f.dispatch(f.request(publicPath));
      assert.equal(
        (await publicGet()).status,
        404,
        "Unpublished verified channel is still private",
      );
      f.setIdentity("editor");
      const links = [];
      for (const [suffix, visibility] of [
        ["pending", "pending_review"],
        ["visible", "public"],
        ["hidden", "hidden"],
      ]) {
        const response = await f.dispatch(
          f.request(base, "POST", {
            ...input,
            label: "Synthetic " + suffix,
            profileUrl: "https://example.test/" + suffix,
          }),
        );
        assert.equal(response.status, 201);
        const link = (await response.json()).socialLink;
        links.push(link);
        if (visibility !== "pending_review") {
          f.setIdentity("owner");
          assert.equal(
            (await f.dispatch(f.request(base + "/" + link.id, "PATCH", { visibility, version: 1 })))
              .status,
            200,
          );
          f.setIdentity("editor");
        }
      }
      assert.equal((await publicGet()).status, 404, "Link approval alone cannot publish identity");
      await f.publishTemplate(kind);
      f.setIdentity("signed-out");
      let response = await publicGet();
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      let body = await response.json();
      assert.deepEqual(body, {
        links: [
          {
            provider: input.provider,
            label: "Synthetic visible",
            handle: input.handle,
            profileUrl: "https://example.test/visible",
          },
        ],
      });
      assert.doesNotMatch(
        JSON.stringify(body),
        /pending|hidden|organization|created|updated|version|owner@|editor@|publication|asset|fixture-owner/,
      );
      // Tampered legacy URL values must not leak credentials or unsafe protocols.
      for (const url of [
        "https://user:secret@example.test/profile",
        "javascript:alert(1)",
        "http://example.test/plain",
        "https://localhost/profile",
      ]) {
        f.raw
          .prepare("UPDATE channel_social_links SET profile_url=? WHERE id=?")
          .run(url, links[1].id);
        assert.deepEqual(await (await publicGet()).json(), { links: [] });
      }
      f.raw
        .prepare("UPDATE channel_social_links SET profile_url=? WHERE id=?")
        .run("https://example.test/visible", links[1].id);
      f.setIdentity("owner");
      assert.equal(
        (
          await f.dispatch(
            f.request(base + "/" + links[1].id, "PATCH", { visibility: "hidden", version: 2 }),
          )
        ).status,
        200,
      );
      assert.deepEqual(await (await publicGet()).json(), { links: [] });
      assert.equal(
        (
          await f.dispatch(
            f.request(base + "/" + links[1].id, "PATCH", { visibility: "public", version: 3 }),
          )
        ).status,
        200,
      );
      const current = await f.deps.getChannelIdentityReview(f.slugs[kind]);
      response = await f.dispatch(
        f.request("/api/studio/channel-identities/" + f.slugs[kind], "POST", {
          expectedVersion: current.version,
          action: "revoke",
          reason: "Synthetic identity withdrawal test",
          evidenceReference: "fixture:revocation:" + kind,
        }),
      );
      assert.equal(response.status, 200);
      assert.equal((await publicGet()).status, 404);
    },
  );
test("public social API rejects unknown, unsupported, cross-company, suspended and withdrawn profiles", async (t) => {
  const f = await channelPortalAcceptanceFixture();
  t.after(f.close);
  const get = (slug) => f.dispatch(f.request("/api/v1/channels/" + slug + "/social-links"));
  for (const slug of ["unknown", "template-instructor"])
    assert.equal((await get(slug)).status, 404);
  insert(f.raw, "organizations", {
    id: "foreign",
    slug: "foreign",
    name: "Foreign",
    kind: "brand",
  });
  seedChannel(f.raw, "foreign-creator", "creator", "foreign");
  assert.equal((await get("foreign-creator")).status, 404);
  await f.publishTemplate("creator");
  f.raw
    .prepare(
      "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
    )
    .run(f.channels.creator);
  assert.equal((await get(f.slugs.creator)).status, 404);
  await f.publishTemplate("business");
  assert.equal(
    (
      await f.dispatch(
        f.request("/api/studio/business-public-profiles/" + f.slugs.business, "POST", {
          expectedVersion: 2,
          action: "withdraw",
          officialChannelDisclosure: "Synthetic approved business fixture.",
        }),
      )
    ).status,
    200,
  );
  assert.equal((await get(f.slugs.business)).status, 404);
});

for (const action of ["submit", "review"])
  for (const mode of ["ignored-audit", "revoked-actor", "inactive-workspace"])
    test(action + " social mutation rolls back completely on " + mode, async (t) => {
      const f = await channelPortalAcceptanceFixture();
      t.after(f.close);
      const base = "/api/brand-studio/channels/" + f.slugs.creator + "/social-links";
      let path = base,
        method = "POST",
        body = input;
      if (action === "review") {
        f.setIdentity("editor");
        const response = await f.dispatch(f.request(base, "POST", input));
        assert.equal(response.status, 201);
        const link = (await response.json()).socialLink;
        path += "/" + link.id;
        method = "PATCH";
        body = { visibility: "public", version: 1 };
      }
      f.setIdentity(action === "review" ? "owner" : "editor");
      const snapshot = () => ({
        links: f.raw.prepare("SELECT * FROM channel_social_links ORDER BY id").all(),
        audit: f.raw
          .prepare(
            "SELECT * FROM channel_audit_events WHERE action LIKE 'channel_social_link.%' ORDER BY id",
          )
          .all(),
      });
      const before = snapshot();
      if (mode === "ignored-audit")
        f.raw.exec(
          "CREATE TRIGGER ignore_social_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action LIKE 'channel_social_link.%' BEGIN SELECT RAISE(IGNORE);END",
        );
      if (mode === "revoked-actor")
        f.setRace(() =>
          action === "review"
            ? f.raw
                .prepare(
                  "UPDATE organization_memberships SET status='revoked' WHERE user_email='owner@fixture.test'",
                )
                .run()
            : f.revoke("editor", f.channels.creator),
        );
      if (mode === "inactive-workspace")
        f.setRace(() =>
          f.raw
            .prepare(
              "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
            )
            .run(f.channels.creator),
        );
      const response = await f.dispatch(f.request(path, method, body));
      assert.equal(response.status, 409, await response.clone().text());
      assert.deepEqual(snapshot(), before);
    });

for (const mode of [
  "rebound-account",
  "demoted-member",
  "stale-review",
  "same-timestamp-stale-review",
])
  test("social losing " + mode + " race produces no additional durable row or audit", async (t) => {
    const f = await channelPortalAcceptanceFixture();
    t.after(f.close);
    const base = "/api/brand-studio/channels/" + f.slugs.creator + "/social-links";
    f.setIdentity("editor");
    let path = base,
      method = "POST",
      body = input,
      winning;
    if (mode.includes("review")) {
      const response = await f.dispatch(f.request(base, "POST", input));
      const link = (await response.json()).socialLink;
      path += "/" + link.id;
      method = "PATCH";
      body = { visibility: "public", version: 1 };
      f.setIdentity("owner");
      if (mode === "same-timestamp-stale-review") {
        const NativeDate = Date,
          instant = "2026-10-08T10:00:00.000Z";
        globalThis.Date = class extends NativeDate {
          constructor(...args) {
            super(...(args.length ? args : [instant]));
          }
          static now() {
            return NativeDate.parse(instant);
          }
        };
        t.after(() => {
          globalThis.Date = NativeDate;
        });
      }
      assert.equal((await f.dispatch(f.request(path, method, body))).status, 200);
      winning = f.raw.prepare("SELECT * FROM channel_social_links WHERE id=?").get(link.id);
    } else {
      f.setRace(() =>
        mode === "rebound-account"
          ? f.raw
              .prepare(
                "UPDATE channel_memberships SET account_user_id='another-account',version=version+1 WHERE channel_id=? AND user_email='editor@fixture.test'",
              )
              .run(f.channels.creator)
          : (() => {
              f.revoke("editor", f.channels.creator);
              insert(f.raw, "channel_invitations", {
                id: "demoted-invite",
                organization_id: "org_tngo",
                channel_id: f.channels.creator,
                invited_email: "editor@fixture.test",
                role: "brand_viewer",
                token_sha256: "e".repeat(64),
                status: "accepted",
                accepted_by: "editor@fixture.test",
                accepted_at: "2026-10-08T01:00:00Z",
                expires_at: "2099-01-01",
                invited_by: "owner@fixture.test",
              });
              insert(f.raw, "channel_memberships", {
                id: "demoted-membership",
                organization_id: "org_tngo",
                channel_id: f.channels.creator,
                user_email: "editor@fixture.test",
                account_user_id: "fixture-editor",
                role: "brand_viewer",
                status: "active",
                invitation_id: "demoted-invite",
                invited_by: "owner@fixture.test",
                invited_at: "2026-10-08T01:00:00Z",
                activated_by: "owner@fixture.test",
                activated_at: "2026-10-08T01:00:00Z",
              });
            })(),
      );
    }
    const before = f.raw
      .prepare(
        "SELECT * FROM channel_audit_events WHERE action LIKE 'channel_social_link.%' ORDER BY id",
      )
      .all();
    assert.equal((await f.dispatch(f.request(path, method, body))).status, 409);
    assert.deepEqual(
      f.raw
        .prepare(
          "SELECT * FROM channel_audit_events WHERE action LIKE 'channel_social_link.%' ORDER BY id",
        )
        .all(),
      before,
    );
    if (winning)
      assert.deepEqual(
        f.raw.prepare("SELECT * FROM channel_social_links WHERE id=?").get(winning.id),
        winning,
      );
    else assert.equal(f.raw.prepare("SELECT count(*) n FROM channel_social_links").get().n, 0);
  });
