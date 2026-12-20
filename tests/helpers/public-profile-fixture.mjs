import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { load, insert } from "./studios-fixture.mjs";
export async function publicProfileFixture(
  existingSlug,
  { beforeArtworkRevisions = false, channelKind = "manufacturer" } = {},
) {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort()) {
    if (beforeArtworkRevisions && Number(file.slice(0, 4)) >= 44) break;
    raw.exec(await readFile("drizzle/" + file, "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  let queryCount = 0,
    beforeBatch = null;
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      queryCount++;
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      queryCount++;
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return {
        success: true,
        meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) },
      };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      if (beforeBatch) {
        const callback = beforeBatch;
        beforeBatch = null;
        callback();
      }
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  let accountUserId = "fixture-owner";
  const deps = {
    actorUserId: () => accountUserId,
    getD1: () => db,
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    requestId: () => crypto.randomUUID(),
    ...(await load("lib/server/crypto.ts")),
  };
  Object.assign(
    deps,
    await load("lib/server/brand-studio.ts", deps),
    await load("lib/domain/channel-studio.ts"),
  );
  const helpers = await load("lib/server/brand-public-profiles.ts", deps);
  const resolver = await load("lib/server/founding-brand-channels.ts", {
    ...deps,
    ...helpers,
    ...(await load("lib/domain/manufacturer-channels.ts")),
  });
  const request = new Request("https://fixture.test/action");
  const existing = existingSlug
    ? raw.prepare("SELECT * FROM channels WHERE slug=?").get(existingSlug)
    : null;
  const channelId = existing?.id ?? "new-manufacturer";
  const slug = existing?.slug ?? "new-manufacturer";
  if (!existing)
    insert(raw, "channels", {
      id: channelId,
      organization_id: "org_tngo",
      slug: "new-manufacturer",
      name: "New Manufacturer",
      channel_type: channelKind,
      verification_status: "pending",
      publishing_status: "draft",
      version: 1,
    });
  if (!existing)
    insert(raw, "channel_studio_workspaces", {
      channel_id: channelId,
      organization_id: "org_tngo",
      status: "active",
      template_key: "standard_channel_v1",
      template_version: 1,
      terms_version: "manufacturer_media_terms_v1",
      created_by: "owner@fixture.test",
      updated_by: "owner@fixture.test",
      version: 1,
    });
  if (channelKind === "creator" || channelKind === "business")
    insert(raw, "organization_memberships", {
      id: "creator-owner",
      organization_id: "org_tngo",
      account_user_id: "fixture-owner",
      user_email: "owner@fixture.test",
      role: "owner",
      status: "active",
    });
  function artwork(slot, status = "approved") {
    const spec = deps.CHANNEL_ARTWORK_SPECS.find((s) => s.slot === slot);
    insert(raw, "media_assets", {
      id: "asset-" + slot,
      organization_id: "org_tngo",
      kind: "channel_artwork",
      storage_key: "private/" + slot,
      status: "ready",
      archive_provider: "r2_owned",
      mime_type: "image/png",
      byte_size: 16,
    });
    insert(raw, "channel_artwork_assets", {
      id: "art-" + slot,
      organization_id: "org_tngo",
      channel_id: channelId,
      slot,
      asset_id: "asset-" + slot,
      width: spec.width,
      height: spec.height,
      alt_text: "Authentic " + slot,
      status,
      submitted_by: "editor@fixture.test",
      reviewed_by: status === "approved" ? "owner@fixture.test" : null,
      reviewed_at: status === "approved" ? "2026-10-01T00:00:00Z" : null,
      version: 1,
    });
  }
  const draft = {
    description: "An authentic manufacturer channel.",
    officialContactUrl: "https://brand.example/contact",
    recipients: [{ id: "sales", label: "Sales", email: "sales@brand.example" }],
  };
  const save = (expectedVersion, fields = {}) =>
    helpers.saveBrandPublicProfile(
      channelId,
      "editor@fixture.test",
      request,
      { expectedVersion, ...draft, ...fields },
      "brand_editor",
      channelKind,
    );
  const review = (expectedVersion, action = "publish", fields = {}) =>
    helpers.reviewBrandPublicProfile(
      slug,
      "owner@fixture.test",
      request,
      {
        expectedVersion,
        action,
        officialChannelDisclosure: "From New Manufacturer’s official channel.",
        ...fields,
      },
      channelKind,
    );
  return {
    raw,
    db,
    deps,
    helpers,
    resolver,
    request,
    channelId,
    artwork,
    draft,
    save,
    review,
    setAccountId(value) {
      accountUserId = value;
    },
    setRace(fn) {
      beforeBatch = fn;
    },
    resetCount() {
      queryCount = 0;
    },
    count: () => queryCount,
    close: () => raw.close(),
  };
}
