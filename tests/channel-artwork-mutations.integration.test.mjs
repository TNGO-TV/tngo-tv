import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { load } from "./helpers/studios-fixture.mjs";
import { channelPortalAcceptanceFixture } from "./helpers/channel-portal-acceptance-fixture.mjs";
const png = await sharp({
  create: { width: 1800, height: 600, channels: 4, background: { r: 12, g: 24, b: 36, alpha: 0 } },
})
  .png()
  .toBuffer();
const changedPng = await sharp({
  create: { width: 1800, height: 600, channels: 4, background: { r: 13, g: 25, b: 37, alpha: 0 } },
})
  .png()
  .toBuffer();
function uploadRequest(
  f,
  {
    expectedVersion = 0,
    bytes = png,
    altText = "Synthetic private logo",
    kind = "creator",
    omitVersion = false,
  } = {},
) {
  const form = new FormData();
  form.set("slot", "logo_on_dark");
  form.set("file", new File([bytes], "synthetic.png", { type: "image/png" }));
  form.set("altText", altText);
  if (!omitVersion) form.set("expectedVersion", String(expectedVersion));
  return new Request(
    "http://fixture.test/api/brand-studio/channels/" + f.slugs[kind] + "/artwork",
    { method: "POST", headers: { origin: "http://fixture.test" }, body: form },
  );
}
function snapshot(f) {
  return {
    assets: f.raw
      .prepare("SELECT * FROM media_assets WHERE kind='channel_artwork' ORDER BY id")
      .all(),
    artwork: f.raw.prepare("SELECT * FROM channel_artwork_assets ORDER BY id").all(),
    audit: f.raw
      .prepare(
        "SELECT * FROM channel_audit_events WHERE action LIKE 'channel_artwork.%' ORDER BY id",
      )
      .all(),
  };
}
for (const kind of ["creator", "business"])
  for (const operation of ["upload", "review"])
    for (const race of ["ignored-audit", "revoked-actor", "inactive-workspace"])
      test(kind + " artwork " + operation + " is atomic when " + race, async (t) => {
        const f = await channelPortalAcceptanceFixture();
        t.after(f.close);
        f.setIdentity("editor");
        if (operation === "review")
          assert.equal((await f.dispatch(uploadRequest(f, { kind }))).status, 201);
        f.setIdentity(operation === "review" ? "owner" : "editor");
        const before = snapshot(f);
        if (race === "ignored-audit")
          f.raw.exec(
            "CREATE TRIGGER ignore_art_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action LIKE 'channel_artwork.%' BEGIN SELECT RAISE(IGNORE);END",
          );
        if (race === "revoked-actor")
          f.setRace(() =>
            operation === "review"
              ? f.raw
                  .prepare(
                    "UPDATE organization_memberships SET status='revoked' WHERE user_email='owner@fixture.test'",
                  )
                  .run()
              : f.revoke("editor", f.channels[kind]),
          );
        if (race === "inactive-workspace")
          f.setRace(() =>
            f.raw
              .prepare(
                "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=?",
              )
              .run(f.channels[kind]),
          );
        const response =
          operation === "upload"
            ? await f.dispatch(uploadRequest(f, { kind }))
            : await f.dispatch(
                f.request(
                  "/api/brand-studio/channels/" + f.slugs[kind] + "/artwork/logo_on_dark",
                  "PATCH",
                  { status: "approved", expectedVersion: 1 },
                ),
              );
        assert.equal(response.status, 409, await response.clone().text());
        assert.deepEqual(snapshot(f), before);
      });
test("artwork replacement preserves a concurrent winning revision instead of blind upsert", async (t) => {
  const f = await channelPortalAcceptanceFixture();
  t.after(f.close);
  f.setIdentity("editor");
  assert.equal((await f.dispatch(uploadRequest(f))).status, 201);
  let winner;
  f.setRace(() => {
    f.raw
      .prepare(
        "UPDATE channel_artwork_assets SET alt_text='Winning concurrent description',version=version+1 WHERE channel_id=? AND slot='logo_on_dark'",
      )
      .run(f.channels.creator);
    winner = snapshot(f);
  });
  const response = await f.dispatch(
    uploadRequest(f, { expectedVersion: 1, bytes: changedPng, altText: "Losing replacement" }),
  );
  assert.equal(response.status, 409, await response.clone().text());
  assert.deepEqual(snapshot(f), winner);
});
test("artwork upload needs an observed revision and exact pending retry stays idempotent", async (t) => {
  const f = await channelPortalAcceptanceFixture();
  t.after(f.close);
  f.setIdentity("editor");
  assert.equal((await f.dispatch(uploadRequest(f, { omitVersion: true }))).status, 409);
  assert.equal((await f.dispatch(uploadRequest(f))).status, 201);
  const saved = snapshot(f);
  const response = await f.dispatch(uploadRequest(f));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).replayed, true);
  assert.deepEqual(snapshot(f), saved);
  assert.equal(
    (await f.dispatch(uploadRequest(f, { bytes: changedPng, expectedVersion: 0 }))).status,
    409,
  );
  assert.deepEqual(snapshot(f), saved);
  assert.equal((await f.dispatch(uploadRequest(f, { expectedVersion: 99 }))).status, 409);
  assert.deepEqual(snapshot(f), saved);
});

for (const kind of ["brand", "creator", "business", "instructor"])
  test(
    kind +
      " artwork actual role boundaries preserve independent private custody and explicit review",
    async (t) => {
      const f = await channelPortalAcceptanceFixture();
      t.after(f.close);
      f.setIdentity("editor");
      const identityBefore = f.raw
        .prepare("SELECT verification_status,publishing_status FROM channels WHERE id=?")
        .get(f.channels[kind]);
      const path = "/api/brand-studio/channels/" + f.slugs[kind] + "/artwork/logo_on_dark";
      let response = await f.dispatch(uploadRequest(f, { kind }));
      assert.equal(response.status, 201, await response.clone().text());
      const record = (await response.json()).artwork;
      assert.equal(record.status, "pending_review");
      for (const actor of ["viewer", "member", "signed-out"]) {
        f.setIdentity(actor);
        assert.equal(
          (await f.dispatch(uploadRequest(f, { kind, expectedVersion: 1 }))).status,
          actor === "signed-out" ? 401 : 403,
        );
        assert.equal(
          (await f.dispatch(f.request(path))).status,
          actor === "viewer" ? 200 : actor === "signed-out" ? 401 : 403,
        );
      }
      f.setIdentity("editor");
      assert.equal(
        (await f.dispatch(f.request(path, "PATCH", { status: "approved", expectedVersion: 1 })))
          .status,
        403,
      );
      f.setIdentity("owner");
      response = await f.dispatch(
        f.request(path, "PATCH", { status: "approved", expectedVersion: 1 }),
      );
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).publication, {
        automatic: false,
        state: "not_published",
      });
      const before = snapshot(f);
      assert.equal(
        (await f.dispatch(f.request(path, "PATCH", { status: "approved", expectedVersion: 1 })))
          .status,
        409,
      );
      assert.deepEqual(snapshot(f), before);
      assert.equal(
        (await f.dispatch(f.request(path, "PATCH", { status: "hidden", expectedVersion: 2 })))
          .status,
        200,
      );
      const bytes = await (await f.dispatch(f.request(path))).arrayBuffer();
      assert.deepEqual(new Uint8Array(bytes), new Uint8Array(png));
      assert.deepEqual(
        f.raw
          .prepare("SELECT verification_status,publishing_status FROM channels WHERE id=?")
          .get(f.channels[kind]),
        identityBefore,
      );
      const foreignSlug = kind === "creator" ? f.slugs.business : f.slugs.creator;
      assert.equal(
        (
          await f.dispatch(
            f.request("/api/brand-studio/channels/" + foreignSlug + "/artwork/logo_on_dark"),
          )
        ).status,
        404,
      );
    },
  );
test("exact pending artwork retry rechecks revoked stable identity without a fresh row or event", async (t) => {
  const f = await channelPortalAcceptanceFixture();
  t.after(f.close);
  f.setIdentity("editor");
  assert.equal((await f.dispatch(uploadRequest(f))).status, 201);
  const before = snapshot(f),
    objects = f.artworkObjects.size;
  f.setRace(() => f.revoke("editor", f.channels.creator));
  assert.equal((await f.dispatch(uploadRequest(f))).status, 409);
  assert.deepEqual(snapshot(f), before);
  assert.equal(f.artworkObjects.size, objects);
});
test("ignored replacement write rolls back new asset metadata and cannot produce an audit-only success", async (t) => {
  const f = await channelPortalAcceptanceFixture();
  t.after(f.close);
  f.setIdentity("editor");
  assert.equal((await f.dispatch(uploadRequest(f))).status, 201);
  const before = snapshot(f);
  f.raw.exec(
    "CREATE TRIGGER ignore_artwork_update BEFORE UPDATE ON channel_artwork_assets BEGIN SELECT RAISE(IGNORE);END",
  );
  assert.equal(
    (await f.dispatch(uploadRequest(f, { expectedVersion: 1, bytes: changedPng }))).status,
    409,
  );
  assert.deepEqual(snapshot(f), before);
  // R2 and D1 are separate systems: any already archived inert object remains private; no false DB receipt is created.
  assert.equal(f.artworkObjects.size, 2);
});

for (const fault of ["corrupt", "organization", "channel", "slot", "sha256", "missing-metadata"])
  test("artwork replay and preview reject retained object " + fault, async (t) => {
    const f = await channelPortalAcceptanceFixture();
    t.after(f.close);
    f.setIdentity("editor");
    assert.equal((await f.dispatch(uploadRequest(f))).status, 201);
    const before = snapshot(f);
    const object = [...f.artworkObjects.values()][0];
    if (fault === "corrupt") object.bytes[0] ^= 1;
    else if (fault === "missing-metadata") object.customMetadata = {};
    else object.customMetadata[fault] = "foreign-value";
    const damaged = object.bytes.slice();
    assert.equal(
      (
        await f.dispatch(
          f.request("/api/brand-studio/channels/" + f.slugs.creator + "/artwork/logo_on_dark"),
        )
      ).status,
      503,
    );
    assert.equal((await f.dispatch(uploadRequest(f))).status, 409);
    assert.deepEqual(snapshot(f), before);
    assert.deepEqual(object.bytes, damaged);
  });

for (const fault of ["corrupt", "missing", "lost-reply"])
  test("artwork upload verifies stored bytes before recording success: " + fault, async (t) => {
    const f = await channelPortalAcceptanceFixture();
    t.after(f.close);
    f.setIdentity("editor");
    const before = snapshot(f),
      put = f.artworkBucket.put;
    f.artworkBucket.put = async (...args) => {
      const result = await put(...args);
      const value = f.artworkObjects.get(args[0]);
      if (fault === "corrupt") value.bytes[0] ^= 1;
      if (fault === "missing") f.artworkObjects.delete(args[0]);
      if (fault === "lost-reply") throw Error("lost R2 write response");
      return result;
    };
    const response = await f.dispatch(uploadRequest(f));
    assert.equal(response.status, fault === "lost-reply" ? 201 : 409);
    if (fault !== "lost-reply") assert.deepEqual(snapshot(f), before);
    else {
      const saved = snapshot(f);
      assert.equal((await f.dispatch(uploadRequest(f))).status, 200);
      assert.deepEqual(snapshot(f), saved);
      assert.equal(f.artworkObjects.size, 1);
    }
  });
for (const kind of ["brand", "creator", "business"])
  test(
    kind + " published artwork route hashes scoped bytes and preserves publication gate",
    async (t) => {
      const f = await channelPortalAcceptanceFixture();
      t.after(f.close);
      f.setIdentity("editor");
      assert.equal((await f.dispatch(uploadRequest(f, { kind }))).status, 201);
      const asset = f.raw
        .prepare(
          "SELECT storage_key AS storageKey,byte_size AS byteSize,sha256,mime_type AS mimeType FROM media_assets WHERE kind='channel_artwork' AND storage_key LIKE 'channel-artwork/%'",
        )
        .get();
      asset.channelId = f.channels[kind];
      const object = f.artworkObjects.get(asset.storageKey),
        savedMetadata = { ...object.customMetadata };
      let published = false,
        reads = 0;
      const get = f.artworkBucket.get;
      f.artworkBucket.get = async (key) => {
        reads++;
        return get(key);
      };
      // This test isolates the three delivery handlers; actual publication/revocation SQL runs in brand-public-profiles tests.
      const helper = "getPublished" + kind[0].toUpperCase() + kind.slice(1) + "Artwork";
      const route = await load("app/api/v1/" + kind + "-artwork/[slug]/[slot]/route.ts", {
        ...f.deps,
        [helper]: async () => (published ? asset : null),
      });
      const ctx = { params: Promise.resolve({ slug: f.slugs[kind], slot: "logo_on_dark" }) },
        request = f.request("/artwork");
      assert.equal((await route.GET(request, ctx)).status, 404);
      assert.equal(reads, 0);
      published = true;
      assert.deepEqual(
        new Uint8Array(await (await route.GET(request, ctx)).arrayBuffer()),
        new Uint8Array(png),
      );
      for (const field of ["organization", "channel", "slot", "sha256"]) {
        object.customMetadata = { ...savedMetadata, [field]: "foreign" };
        assert.equal((await route.GET(request, ctx)).status, 503);
      }
      object.customMetadata = savedMetadata;
      object.bytes[0] ^= 1;
      assert.equal((await route.GET(request, ctx)).status, 503);
      object.bytes[0] ^= 1;
      assert.equal((await route.GET(request, ctx)).status, 200);
      published = false;
      const beforeReads = reads;
      assert.equal((await route.GET(request, ctx)).status, 404);
      assert.equal(reads, beforeReads);
    },
  );
