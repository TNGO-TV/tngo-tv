import assert from "node:assert/strict";
import test from "node:test";
import { load, studiosFixture } from "./helpers/studios-fixture.mjs";
test("untrusted Flares stay private until owner approval; notes and stale versions are enforced", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw.prepare("SELECT id,slug FROM channels WHERE slug='pof-usa'").get();
  const bytes = new Uint8Array(30);
  bytes.set([0x89, 0x50, 0x4e, 0x47]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, 1080);
  view.setUint32(20, 1350);
  let stored = 0;
  const upload = await f.route("app/api/brand-studio/channels/[slug]/flares/route.ts", {
    ...(await load("lib/domain/upload-standard.ts")),
    ...(await load("lib/domain/news-image.ts")),
    ...(await f.route("lib/server/brand-studio.ts")),
    vettedFlareChannel: () => true,
    getMediaBucket: () => ({
      put: async () => {
        stored++;
      },
    }),
    requireBrandChannel: async () => ({
      channel,
      principal: { organizationId: "org_tngo", actor: "owner@fixture.test" },
    }),
  });
  const form = () => {
    const body = new FormData();
    body.set("body", "Range day");
    body.set("alt", "Range equipment");
    body.set("rightsConfirmed", "on");
    body.set("file", new File([bytes], "range.png", { type: "image/png" }));
    return body;
  };
  const submit = () =>
    upload.POST(new Request("https://fixture.test/upload", { method: "POST", body: form() }), {
      params: Promise.resolve({ slug: channel.slug }),
    });
  const response = await submit();
  assert.equal(response.status, 201);
  const receipt = await response.json();
  assert.equal(receipt.status, "pending_review");
  assert.equal(stored, 1);
  assert.equal(
    f.raw.prepare("SELECT status FROM brand_flares WHERE id=?").get(receipt.id).status,
    "removed",
  );
  const review = await f.route("app/api/studio/flare-upload-reviews/route.ts", {
    ...(await f.route("lib/server/brand-studio.ts")),
    ...(await load("lib/domain/content-check.ts")),
  });
  const request = (body) =>
    new Request("https://fixture.test/review", {
      method: "POST",
      headers: { origin: "https://fixture.test", "content-type": "application/json" },
      body: JSON.stringify({ mediaId: receipt.id, ...body }),
    });
  assert.equal((await review.POST(request({ status: "removed", version: 1 }))).status, 400);
  assert.equal(
    (
      await review.POST(
        request({ status: "removed", note: "Use the supplied photograph.", version: 1 }),
      )
    ).status,
    200,
  );
  assert.equal((await review.POST(request({ status: "cleared", version: 1 }))).status, 409);
  assert.equal((await review.POST(request({ status: "cleared", version: 2 }))).status, 200);
  assert.equal(
    f.raw.prepare("SELECT status FROM brand_flares WHERE id=?").get(receipt.id).status,
    "live",
  );
  f.raw.exec("UPDATE channels SET trusted_publisher=1 WHERE slug='pof-usa'");
  assert.equal((await (await submit()).json()).status, "live");
  f.auth.role = "viewer";
  assert.equal(
    (await review.POST(request({ status: "removed", note: "Denied", version: 3 }))).status,
    403,
  );
});

test("a full-quality Flare PNG at twice TNGO size is accepted; one over 25 MB is refused", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw.prepare("SELECT id,slug FROM channels WHERE slug='pof-usa'").get();
  const png = (size, width, height) => {
    const bytes = new Uint8Array(size);
    bytes.set([0x89, 0x50, 0x4e, 0x47]);
    const view = new DataView(bytes.buffer);
    view.setUint32(16, width);
    view.setUint32(20, height);
    return bytes;
  };
  const upload = await f.route("app/api/brand-studio/channels/[slug]/flares/route.ts", {
    ...(await load("lib/domain/upload-standard.ts")),
    ...(await load("lib/domain/news-image.ts")),
    ...(await f.route("lib/server/brand-studio.ts")),
    vettedFlareChannel: () => true,
    getMediaBucket: () => ({ put: async () => {} }),
    requireBrandChannel: async () => ({
      channel,
      principal: { organizationId: "org_tngo", actor: "owner@fixture.test" },
    }),
  });
  const submit = (bytes) => {
    const body = new FormData();
    body.set("body", "Range day");
    body.set("alt", "Range equipment");
    body.set("rightsConfirmed", "on");
    body.set("file", new File([bytes], "range.png", { type: "image/png" }));
    return upload.POST(new Request("https://fixture.test/upload", { method: "POST", body }), {
      params: Promise.resolve({ slug: channel.slug }),
    });
  };
  assert.equal((await submit(png(11 * 1024 * 1024, 2160, 2700))).status, 201);
  assert.equal((await submit(png(26 * 1024 * 1024, 2160, 2700))).status, 413);
});
