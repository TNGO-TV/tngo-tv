import { asCustomer } from "./helpers/customer-context.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";

test("only an owner can grant explicit publisher trust", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const auth = await load("lib/server/brand-studio.ts", {
    ...f.deps,
    getCustomerContext: () => null,
    ownerIdentityAllowed: (actor) => actor === "owner@fixture.test",
  });
  const route = await f.route("app/api/brand-studio/channels/[slug]/trust/route.ts", auth);
  const context = { params: Promise.resolve({ slug: "pof-usa" }) };
  const patch = (email, origin = "https://fixture.test") =>
    asCustomer(
      email,
      email === "owner@fixture.test" ? "clerk:fixture-owner" : "clerk:fixture-visitor",
      () =>
        route.PATCH(
          new Request("https://fixture.test/api/trust", {
            method: "PATCH",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({ trusted: true }),
          }),
          context,
        ),
      email === "owner@fixture.test",
    );
  assert.equal((await patch("visitor@fixture.test")).status, 403);
  assert.equal((await patch("owner@fixture.test", "https://attacker.test")).status, 403);
  assert.equal(
    f.raw.prepare("SELECT trusted_publisher FROM channels WHERE slug='pof-usa'").get()
      .trusted_publisher,
    0,
  );
  const result = await patch("owner@fixture.test");
  assert.equal(result.status, 200, await result.text());
  assert.equal(
    f.raw.prepare("SELECT trusted_publisher FROM channels WHERE slug='pof-usa'").get()
      .trusted_publisher,
    1,
  );
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) n FROM channel_audit_events WHERE action='channel.publisher_trust_changed'",
      )
      .get().n,
    1,
  );
});

test("upload review is owner-only, versioned and bound to the current upload", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
  insert(f.raw, "media_assets", {
    id: "asset_review",
    organization_id: "org_tngo",
    kind: "video_master",
    status: "ready",
    archive_provider: "r2_owned",
  });
  insert(f.raw, "official_channel_media", {
    id: "media_review",
    organization_id: "org_tngo",
    channel_id: channel.id,
    title: "Private review",
    media_kind: "video",
    source_provider: "tngo_portal",
    source_file_id: "review",
    source_path: "tngo://private-ingest/review",
    inclusion_status: "included_private",
    release_status: "draft_only",
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  insert(f.raw, "media_uploads", {
    id: "upload_review",
    organization_id: "org_tngo",
    channel_id: channel.id,
    asset_id: "asset_review",
    target_media_id: "media_review",
    status: "archive_validated",
    version: 1,
  });
  f.raw.exec(
    "UPDATE official_channel_media SET archive_asset_id='asset_review' WHERE id='media_review'",
  );
  const route = await f.route("app/api/studio/media-upload-reviews/route.ts", {
    ...(await f.route("lib/server/brand-studio.ts")),
    ...(await load("lib/server/studio-media-mail.ts")),
    ...(await load("lib/domain/content-check.ts")),
  });
  const request = (body) =>
    new Request("https://fixture.test/api/studio/media-upload-reviews", {
      method: "POST",
      headers: { origin: "https://fixture.test", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const read = () => route.GET(new Request("https://fixture.test/api/studio/media-upload-reviews"));
  f.auth.role = "viewer";
  assert.equal((await read()).status, 403);
  assert.equal(
    (await route.POST(request({ mediaId: "media_review", status: "cleared", version: 0 }))).status,
    403,
  );
  f.auth.role = "owner";
  assert.equal(
    (await route.POST(request({ mediaId: "media_review", status: "removed", version: 0 }))).status,
    400,
  );
  assert.equal(
    (
      await route.POST(
        request({
          mediaId: "media_review",
          status: "removed",
          note: "Replace the soundtrack.",
          version: 0,
        }),
      )
    ).status,
    200,
  );
  const { deliverStudioMediaMail } = await load("lib/server/studio-media-mail.ts");
  const sent = [];
  assert.equal((await deliverStudioMediaMail(f.db, async (message) => sent.push(message))).sent, 1);
  assert.equal(sent[0].event, "removed");
  assert.match(sent[0].text, /Replace the soundtrack/);
  assert.equal(
    (await route.POST(request({ mediaId: "media_review", status: "cleared", version: 0 }))).status,
    409,
  );
  assert.equal(
    (await route.POST(request({ mediaId: "media_review", status: "cleared", version: 1 }))).status,
    200,
  );
  assert.equal(
    (await (await read()).json()).items.find((item) => item.id === "media_review").status,
    "cleared",
  );
  f.raw.exec("UPDATE media_uploads SET version=2 WHERE id='upload_review'");
  assert.equal(
    (await (await read()).json()).items.find((item) => item.id === "media_review").status,
    "pending",
  );
  assert.equal(
    f.raw.prepare("SELECT release_status FROM official_channel_media WHERE id='media_review'").get()
      .release_status,
    "draft_only",
    "approval alone never bypasses publish readiness",
  );
});
