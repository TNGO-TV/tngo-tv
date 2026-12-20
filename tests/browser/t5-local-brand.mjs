// Build a published brand and its neutral artwork in the disposable database.
// Use the owner's real publication endpoint to create the public snapshot.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";

export async function publicBrandFixture(owner, worker, neutralImage) {
  const db = worker.localDatabase;
  const slug = "local-other-brand";
  const id = await db.prepare("SELECT id FROM channels WHERE slug=?").bind(slug).first("id");
  assert.ok(id);
  for (const [slot, width, height] of [
    ["logo_on_light", 1800, 600],
    ["channel_hero", 2560, 1440],
  ]) {
    const bitmap = await owner.evaluate(
      ({ width, height }) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#40565a";
        ctx.fillRect(0, 0, width, height);
        return canvas.toDataURL("image/png").split(",")[1];
      },
      { width, height },
    );
    const bytes = Buffer.from(bitmap, "base64"),
      asset = "asset_" + slot,
      key = "fixtures/brand/" + slot + ".png";
    await worker.localMedia.put(key, bytes, {
      httpMetadata: { contentType: "image/png" },
      customMetadata: {
        organization: "org_tngo",
        channel: id,
        slot,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      },
    });
    await db
      .prepare(
        `INSERT INTO media_assets(id,organization_id,kind,storage_key,status,archive_provider,mime_type,byte_size,sha256,filename,created_by)
      VALUES(?,'org_tngo','channel_artwork',?,'ready','r2_owned','image/png',?,?,'neutral.png','owner@tngo.test')`,
      )
      .bind(asset, key, bytes.length, createHash("sha256").update(bytes).digest("hex"))
      .run();
    await db
      .prepare(
        `INSERT INTO channel_artwork_assets(id,organization_id,channel_id,slot,asset_id,width,height,alt_text,status,submitted_by,reviewed_by,reviewed_at,version)
      VALUES(?,'org_tngo',?,?,?,?,?,'Neutral fixture artwork','approved','editor@tngo.test','owner@tngo.test',CURRENT_TIMESTAMP,1)`,
      )
      .bind("art_" + slot, id, slot, asset, width, height)
      .run();
  }
  const version = await db
    .prepare("SELECT version FROM channel_public_profiles WHERE channel_id=?")
    .bind(id)
    .first("version");
  const result = await owner.evaluate(
    async ({ slug, version }) => {
      const response = await fetch("/api/studio/brand-public-profiles/" + slug, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          expectedVersion: version,
          officialChannelDisclosure: "From the local test brand.",
        }),
      });
      return response.status;
    },
    { slug, version },
  );
  assert.equal(result, 200, "Local brand publication failed");
  const flare = "flare_" + randomUUID().replaceAll("-", ""),
    key = "fixtures/brand/" + flare + ".png";
  await worker.localMedia.put(key, neutralImage, { httpMetadata: { contentType: "image/png" } });
  await db
    .prepare(
      `INSERT INTO brand_flares(id,channel_id,body,image_key,image_width,image_height,image_alt,rights_confirmed,created_by,created_at)
    VALUES(?,?,'Local brand fixture',?,1080,1350,'Neutral test card',1,'owner@tngo.test',?)`,
    )
    .bind(flare, id, key, new Date().toISOString())
    .run();
  return slug;
}
