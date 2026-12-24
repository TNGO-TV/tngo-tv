import { assertNightMigrationOrder } from "./helpers/migration-order.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");
const read = (relative) => readFile(path.join(projectRoot, relative), "utf8");

const foundingBrands = [
  ["channel_hardy", "hardy-rifles", "Hardy Rifles"],
  ["channel_pof", "pof-usa", "POF USA"],
  ["channel_archon", "archon-firearms", "Archon Firearms"],
  ["channel_grayboe", "grayboe-rifle-stocks", "Grayboe Rifle Stocks"],
];

const artworkSpecs = [
  ["logo_on_light", 1800, 600],
  ["logo_on_dark", 1800, 600],
  ["compact_mark", 1200, 1200],
  ["channel_hero", 2560, 1440],
  ["channel_hero_mobile", 1080, 1920],
  ["film_thumbnail", 1920, 1080],
  ["portrait_cover", 1080, 1920],
  ["square_social", 1080, 1080],
  ["series_cover", 1920, 1080],
];

async function migrationFiles() {
  return (await readdir(migrationRoot)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
}

async function applyMigration(db, name) {
  const source = await readFile(path.join(migrationRoot, name), "utf8");
  const statements = source
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);
  for (const [index, statement] of statements.entries()) {
    try {
      db.exec(statement);
    } catch (error) {
      throw new Error(`${name} statement ${index + 1} failed: ${error.message}`, {
        cause: error,
      });
    }
  }
}

function insertChannel(
  db,
  {
    id,
    slug,
    name = slug,
    type,
    organizationId = "org_tngo",
    verification = "pending",
    publishing = "draft",
  },
) {
  db.prepare(
    `
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type,
       verification_status, publishing_status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(id, organizationId, slug, name, type, verification, publishing);
}

function seedPreStudioFixtures(db) {
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_tngo', 'tngo', 'TNGO TV', 'platform');
  `);
  for (const [id, slug, name] of foundingBrands) {
    insertChannel(db, {
      id,
      slug,
      name,
      type: "manufacturer",
      verification: "verified",
      publishing: "active",
    });
  }
  insertChannel(db, {
    id: "channel_unverified_brand",
    slug: "unverified-brand",
    type: "manufacturer",
  });
  insertChannel(db, {
    id: "channel_creator_active",
    slug: "creator-active",
    type: "creator",
  });
  insertChannel(db, {
    id: "channel_creator_unprovisioned",
    slug: "creator-unprovisioned",
    type: "creator",
  });
  insertChannel(db, {
    id: "channel_creator_suspended",
    slug: "creator-suspended",
    type: "creator",
  });
}

async function openChannelStudioDatabase({ replayStudioMigrations = false } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = await migrationFiles();
  assertNightMigrationOrder(files);
  assert.ok(files.includes("0019_unified_channel_studio.sql"));
  assert.ok(files.includes("0020_channel_artwork.sql"));

  for (const name of files) {
    if (name === "0019_unified_channel_studio.sql") seedPreStudioFixtures(db);
    await applyMigration(db, name);
  }
  if (replayStudioMigrations) {
    await applyMigration(db, "0019_unified_channel_studio.sql");
    await applyMigration(db, "0020_channel_artwork.sql");
  }
  return db;
}

function insertWorkspace(db, channelId, { status = "active", organizationId = "org_tngo" } = {}) {
  db.prepare(
    `
    INSERT INTO channel_studio_workspaces
      (channel_id, organization_id, status, template_key, template_version,
       terms_version, created_by, updated_by)
    VALUES (?, ?, ?, 'standard_channel_v1', 1,
            'channel_media_terms_v1', 'owner@tngo.tv', 'owner@tngo.tv')
  `,
  ).run(channelId, organizationId, status);
}

function insertInvitation(db, id, channelId, tokenCharacter) {
  db.prepare(
    `
    INSERT INTO channel_invitations
      (id, organization_id, channel_id, invited_email, role, token_sha256,
       status, expires_at, invited_by, accepted_by, accepted_at)
    VALUES (?, 'org_tngo', ?, ?, 'brand_editor', ?, 'accepted',
            '2099-01-01T00:00:00.000Z', 'owner@tngo.tv', ?,
            '2026-09-01T00:00:00.000Z')
  `,
  ).run(id, channelId, `${id}@example.com`, tokenCharacter.repeat(64), `${id}@example.com`);
}

function insertArtworkAsset(
  db,
  id,
  {
    organizationId = "org_tngo",
    status = "ready",
    archiveProvider = "r2_owned",
    storageKey = `${id}.png`,
  } = {},
) {
  db.prepare(
    `
    INSERT INTO media_assets
      (id, organization_id, kind, status, archive_provider, storage_key,
       filename, mime_type, byte_size, sha256, created_by)
    VALUES (?, ?, 'channel_artwork', ?, ?, ?, ?, 'image/png', 4096, ?,
            'creator@example.com')
  `,
  ).run(
    id,
    organizationId,
    status,
    archiveProvider,
    storageKey,
    `${id}.png`,
    id.padEnd(64, "a").slice(0, 64),
  );
}

function insertArtwork(
  db,
  {
    id,
    channelId = "channel_creator_active",
    assetId,
    slot = "film_thumbnail",
    width = 1920,
    height = 1080,
    organizationId = "org_tngo",
    status = "pending_review",
    reviewedBy = null,
    reviewedAt = null,
  },
) {
  db.prepare(
    `
    INSERT INTO channel_artwork_assets
      (id, organization_id, channel_id, slot, asset_id, width, height,
       alt_text, status, submitted_by, reviewed_by, reviewed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'A private channel artwork preview', ?,
            'creator@example.com', ?, ?)
  `,
  ).run(
    id,
    organizationId,
    channelId,
    slot,
    assetId,
    width,
    height,
    status,
    reviewedBy,
    reviewedAt,
  );
}

function expectDatabaseRejection(action, pattern) {
  assert.throws(action, (error) => {
    assert.match(String(error?.message ?? error), pattern);
    return true;
  });
}

test("Version 42 applies the complete chain, seeds the four verified brands, and replays safely", async () => {
  const [db, journal] = await Promise.all([
    openChannelStudioDatabase({ replayStudioMigrations: true }),
    read("drizzle/meta/_journal.json"),
  ]);
  try {
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'table'")
        .all()
        .map((row) => row.name),
    );
    assert.ok(tables.has("channel_studio_workspaces"));
    assert.ok(tables.has("channel_artwork_assets"));

    const workspaces = db
      .prepare(
        `
      SELECT workspace.channel_id AS channelId, workspace.status,
             workspace.template_key AS templateKey,
             workspace.template_version AS templateVersion,
             workspace.terms_version AS termsVersion
      FROM channel_studio_workspaces workspace
      ORDER BY workspace.channel_id
    `,
      )
      .all();
    const expectedSeededWorkspaces = [
      ...foundingBrands.map(([id]) => id),
      "channel_manufacturer_berger_bullets",
      "channel_manufacturer_zin_zan",
    ].sort();
    assert.equal(
      workspaces.length,
      expectedSeededWorkspaces.length,
      "only the eligible verified brands are seeded",
    );
    assert.deepEqual(workspaces.map((row) => row.channelId).sort(), expectedSeededWorkspaces);
    for (const workspace of workspaces) {
      assert.equal(workspace.status, "active");
      assert.equal(workspace.templateKey, "standard_channel_v1");
      assert.equal(Number(workspace.templateVersion), 1);
      assert.equal(workspace.termsVersion, "manufacturer_media_terms_v1");
    }
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM channel_studio_workspaces").get().count,
      expectedSeededWorkspaces.length,
      "migration replay must not duplicate a workspace",
    );

    const triggerNames = new Set(
      db
        .prepare("SELECT name FROM sqlite_schema WHERE type = 'trigger'")
        .all()
        .map((row) => row.name),
    );
    for (const trigger of [
      "channel_studio_workspaces_tenant_insert",
      "channel_studio_workspaces_transition_guard",
      "channel_studio_workspaces_no_delete",
      "channel_invitations_tenant_insert",
      "channel_memberships_active_brand_insert",
      "media_uploads_channel_studio_scope_insert",
      "channel_artwork_assets_tenant_insert",
      "channel_artwork_assets_tenant_update",
      "channel_artwork_assets_no_delete",
    ]) {
      assert.ok(triggerNames.has(trigger), `missing ${trigger}`);
    }
    assert.match(journal, /"tag": "0019_unified_channel_studio"/);
    assert.match(journal, /"tag": "0020_channel_artwork"/);
  } finally {
    db.close();
  }
});

test("an explicitly provisioned creator can join while unprovisioned and suspended creators are denied", async () => {
  const db = await openChannelStudioDatabase();
  try {
    insertWorkspace(db, "channel_creator_active");
    insertWorkspace(db, "channel_creator_suspended");
    db.prepare(
      `
      UPDATE channel_studio_workspaces
      SET status = 'suspended', version = version + 1,
          updated_by = 'owner@tngo.tv', updated_at = '2026-09-01T00:00:00.000Z'
      WHERE channel_id = 'channel_creator_suspended'
    `,
    ).run();

    insertInvitation(db, "creator_invite", "channel_creator_active", "c");
    db.prepare(
      `
      INSERT INTO channel_memberships
        (id, organization_id, channel_id, user_email, account_user_id, role,
         status, invitation_id, invited_by, invited_at, activated_by, activated_at)
      VALUES ('creator_membership', 'org_tngo', 'channel_creator_active',
              'creator_invite@example.com', 'account_creator_42', 'brand_editor',
              'active', 'creator_invite', 'owner@tngo.tv',
              '2026-09-01T00:00:00.000Z', 'creator_invite@example.com',
              '2026-09-01T00:00:00.000Z')
    `,
    ).run();
    assert.deepEqual(
      {
        ...db
          .prepare(
            `
        SELECT channel_id AS channelId, account_user_id AS accountUserId, status
        FROM channel_memberships WHERE id = 'creator_membership'
      `,
          )
          .get(),
      },
      {
        channelId: "channel_creator_active",
        accountUserId: "account_creator_42",
        status: "active",
      },
    );

    expectDatabaseRejection(
      () => insertInvitation(db, "unprovisioned_invite", "channel_creator_unprovisioned", "u"),
      /workspace mismatch/i,
    );
    expectDatabaseRejection(
      () => insertInvitation(db, "suspended_invite", "channel_creator_suspended", "s"),
      /workspace mismatch/i,
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        INSERT INTO channel_social_links
          (id, organization_id, channel_id, provider, label, profile_url,
           created_by, updated_by)
        VALUES ('suspended_social', 'org_tngo', 'channel_creator_suspended',
                'website', 'Official site', 'https://creator.example.com',
                'owner@tngo.tv', 'owner@tngo.tv')
      `,
          )
          .run(),
      /workspace mismatch/i,
    );
    assert.equal(
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM channel_memberships WHERE channel_id = 'channel_creator_unprovisioned'",
        )
        .get().count,
      0,
    );
  } finally {
    db.close();
  }
});

test("channel artwork enforces exact canvases, active tenancy, private R2 assets, and review history", async () => {
  const db = await openChannelStudioDatabase();
  try {
    insertWorkspace(db, "channel_creator_active");
    insertWorkspace(db, "channel_creator_suspended");
    db.prepare(
      `
      UPDATE channel_studio_workspaces
      SET status = 'suspended', version = version + 1,
          updated_by = 'owner@tngo.tv', updated_at = '2026-09-01T00:00:00.000Z'
      WHERE channel_id = 'channel_creator_suspended'
    `,
    ).run();
    db.exec(`
      INSERT INTO organizations (id, slug, name, kind)
      VALUES ('org_other', 'other-studio', 'Other Studio', 'platform');
    `);
    insertChannel(db, {
      id: "channel_other",
      slug: "other-channel",
      type: "creator",
      organizationId: "org_other",
    });
    insertWorkspace(db, "channel_other", { organizationId: "org_other" });

    insertArtworkAsset(db, "asset_artwork_valid");
    insertArtwork(db, { id: "artwork_valid", assetId: "asset_artwork_valid" });
    assert.deepEqual(
      {
        ...db
          .prepare(
            `
        SELECT slot, width, height, status, version
        FROM channel_artwork_assets WHERE id = 'artwork_valid'
      `,
          )
          .get(),
      },
      { slot: "film_thumbnail", width: 1920, height: 1080, status: "pending_review", version: 1 },
    );

    insertArtworkAsset(db, "asset_artwork_bad_dimensions");
    expectDatabaseRejection(
      () =>
        insertArtwork(db, {
          id: "artwork_bad_dimensions",
          assetId: "asset_artwork_bad_dimensions",
          slot: "square_social",
          width: 1920,
          height: 1080,
        }),
      /channel_artwork_assets_dimensions_check|CHECK constraint failed/i,
    );

    insertArtworkAsset(db, "asset_artwork_not_private", {
      archiveProvider: "unconfigured",
      storageKey: null,
    });
    expectDatabaseRejection(
      () =>
        insertArtwork(db, {
          id: "artwork_not_private",
          assetId: "asset_artwork_not_private",
          slot: "square_social",
          width: 1080,
          height: 1080,
        }),
      /outside an active Studio workspace/i,
    );

    insertArtworkAsset(db, "asset_artwork_suspended");
    expectDatabaseRejection(
      () =>
        insertArtwork(db, {
          id: "artwork_suspended",
          channelId: "channel_creator_suspended",
          assetId: "asset_artwork_suspended",
        }),
      /outside an active Studio workspace/i,
    );

    insertArtworkAsset(db, "asset_artwork_other_tenant", { organizationId: "org_other" });
    expectDatabaseRejection(
      () =>
        insertArtwork(db, {
          id: "artwork_cross_tenant",
          assetId: "asset_artwork_other_tenant",
          slot: "series_cover",
        }),
      /outside an active Studio workspace/i,
    );

    insertArtworkAsset(db, "asset_artwork_unreviewed_approval");
    expectDatabaseRejection(
      () =>
        insertArtwork(db, {
          id: "artwork_unreviewed_approval",
          assetId: "asset_artwork_unreviewed_approval",
          slot: "portrait_cover",
          width: 1080,
          height: 1920,
          status: "approved",
        }),
      /channel_artwork_assets_review_check|CHECK constraint failed/i,
    );

    expectDatabaseRejection(
      () =>
        db.exec(
          "UPDATE channel_artwork_assets SET alt_text = 'Changed without a version' WHERE id = 'artwork_valid'",
        ),
      /invalid channel artwork mutation/i,
    );
    db.exec(`
      UPDATE channel_artwork_assets
      SET status = 'approved', reviewed_by = 'owner@tngo.tv',
          reviewed_at = '2026-09-01T01:00:00.000Z', version = version + 1,
          updated_at = '2026-09-01T01:00:00.000Z'
      WHERE id = 'artwork_valid'
    `);
    assert.equal(
      db.prepare("SELECT status FROM channel_artwork_assets WHERE id = 'artwork_valid'").get()
        .status,
      "approved",
    );
    expectDatabaseRejection(
      () => db.exec("DELETE FROM channel_artwork_assets WHERE id = 'artwork_valid'"),
      /history cannot be deleted/i,
    );
  } finally {
    db.close();
  }
});

test("the canonical Channel Studio route exposes one template, exact artwork specs, and no automatic release", async () => {
  const [
    canonicalPage,
    canonicalLayout,
    studioPage,
    appearance,
    specs,
    authorization,
    workspaceRoute,
    artworkRoute,
    artworkBytesRoute,
  ] = await Promise.all([
    read("app/channel-studio/page.tsx"),
    read("app/channel-studio/layout.tsx"),
    read("app/brand-studio/studio-app.tsx"),
    read("app/brand-studio/channel-appearance.tsx"),
    read("lib/domain/channel-studio.ts"),
    read("lib/server/brand-studio.ts"),
    read("app/api/studio/channel-workspaces/route.ts"),
    read("app/api/brand-studio/channels/[slug]/artwork/route.ts"),
    read("app/api/brand-studio/channels/[slug]/artwork/[slot]/route.ts"),
  ]);

  // One Studio app for every channel.
  assert.match(canonicalPage, /import StudioApp from "\.\.\/brand-studio\/studio-app"/);
  assert.match(canonicalPage, /<StudioApp \/>/);
  assert.match(canonicalLayout, /Channel Studio \| TNGO TV/);
  assert.match(canonicalLayout, /requireCustomerUser\("\/channel-studio"\)/);
  const studioFrame = await read("app/brand-studio/studio-frame.tsx");
  assert.match(
    studioPage,
    /import \{ StudioFrame, isStudioArea, type StudioArea \} from "\.\/studio-frame"/,
  );
  for (const [id, label] of [
    ["overview", "Overview"],
    ["content", "Content"],
    ["appearance", "Appearance"],
    ["distribution", "Distribution"],
    ["team", "Team"],
  ]) {
    assert.match(studioFrame, new RegExp(`\\["${id}", "${label}"\\]`));
  }
  assert.match(
    studioPage,
    /<ChannelAppearance\s+channelSlug=\{selectedSlug\}\s+canEdit=\{canEdit\}/,
  );
  assert.match(studioPage, /saved as a draft\. Nothing has been sent/);
  assert.match(studioPage, /submitted for screening and TNGO owner review\. Nothing has been sent/);
  assert.match(appearance, /keeping the interface, verified badge and play icon separate/);
  assert.match(appearance, /archived privately for channel review/);

  for (const type of ["manufacturer", "creator", "range", "instructor"]) {
    assert.match(specs, new RegExp(`"${type}"`));
  }
  for (const [slot, width, height] of artworkSpecs) {
    const slotPattern = new RegExp(
      `slot: "${slot}"[\\s\\S]{0,800}?width: ${width},[\\s\\S]{0,100}?height: ${height},`,
    );
    assert.match(specs, slotPattern, `${slot} must keep its exact standard canvas`);
    const template = await read(`public/studio/artwork-templates/${slot}.svg`);
    assert.match(
      template,
      new RegExp(`width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`),
    );
  }
  assert.match(specs, /slot: "logo_on_light"[\s\S]{0,800}?mimeTypes: \["image\/png"\]/);
  assert.match(specs, /slot: "logo_on_dark"[\s\S]{0,800}?mimeTypes: \["image\/png"\]/);
  assert.match(specs, /slot: "compact_mark"[\s\S]{0,800}?mimeTypes: \["image\/png"\]/);
  assert.match(specs, /Do not add a play icon; TNGO supplies it/);
  assert.match(specs, /Never relabel landscape media as portrait/);

  assert.match(workspaceRoute, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(workspaceRoute, /CHANNEL_STUDIO_TYPES/);
  assert.match(workspaceRoute, /'pending', 'draft'/);
  assert.match(workspaceRoute, /'active', 'standard_channel_v1', 1/);
  assert.match(authorization, /workspace\.status = 'active'/);
  assert.match(authorization, /cm\.account_user_id = \?/);
  assert.doesNotMatch(authorization, /cm\.user_email = \?/);

  assert.match(
    artworkRoute,
    /requireBrandChannel\(request, slug, "brand_editor", \{ sameOrigin: true \}\)/,
  );
  assert.match(artworkRoute, /inspectChannelArtwork\(new Uint8Array\(bytes\)\)/);
  assert.match(
    artworkRoute,
    /inspected\.width !== spec\.width \|\| inspected\.height !== spec\.height/,
  );
  assert.match(artworkRoute, /TRANSPARENT_LOGO_REQUIRED/);
  assert.match(artworkRoute, /kind, status, archive_provider, storage_key/);
  assert.match(artworkRoute, /'channel_artwork', 'ready', 'r2_owned'/);
  assert.match(artworkRoute, /'pending_review'/);
  assert.match(artworkRoute, /await retainImage\(bucket,/);
  assert.match(await read("lib/server/retained-image.ts"), /cacheControl:\s*"private, no-store"/);
  assert.match(artworkRoute, /visualPolicy: "no_baked_play_photo_or_verified_badge"/);
  assert.match(artworkRoute, /automaticPublish: false/);
  assert.match(artworkBytesRoute, /requireBrandChannel\(request, slug\)/);
  assert.match(artworkBytesRoute, /"cache-control": "private, no-store"/);
  assert.match(artworkBytesRoute, /"x-content-type-options": "nosniff"/);

  const protectedStudioSource = [
    canonicalPage,
    canonicalLayout,
    studioPage,
    appearance,
    workspaceRoute,
    artworkRoute,
    artworkBytesRoute,
  ].join("\n");
  assert.doesNotMatch(protectedStudioSource, /Manufacturer Published/i);
  assert.doesNotMatch(
    protectedStudioSource,
    /automaticPublish\s*:\s*true|automaticSyndication\s*:\s*true/i,
  );
  assert.doesNotMatch(
    protectedStudioSource,
    /automatic_publish\s*=\s*1|automatic_syndication\s*=\s*1/i,
  );
  // The frame draws the footer ("TNGO TV  ·  Legal  ·  Your account"); the old portal footer is gone.
  assert.doesNotMatch(studioPage, /bsPortalFooter|bsPortalHeader|bsRail/);
});
