import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");
const read = (relative) => readFile(path.join(projectRoot, relative), "utf8");

async function migrationFiles() {
  return (await readdir(migrationRoot)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
}

async function applyMigration(db, name) {
  const source = await readFile(path.join(migrationRoot, name), "utf8");
  for (const statement of source
    .split("--> statement-breakpoint")
    .map((value) => value.trim())
    .filter(Boolean)) {
    db.exec(statement);
  }
}

async function mediaReviewDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = await migrationFiles();
  assert.ok(files.includes("0016_append_only_media_review.sql"));
  for (const file of files) await applyMigration(db, file);
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_tngo', 'tngo', 'TNGO TV', 'platform');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('channel_manufacturer_d0cdc8c13252ee71', 'org_tngo', 'pof-usa', 'POF USA', 'manufacturer', 'verified', 'active'),
      ('channel_manufacturer_079d83040836190d', 'org_tngo', 'hardy-rifles', 'Hardy Rifles', 'manufacturer', 'verified', 'active'),
      ('channel_nonfounding', 'org_tngo', 'not-founding', 'Not Founding', 'manufacturer', 'verified', 'active');
    INSERT INTO official_channel_media
      (id, organization_id, channel_id, source_provider, source_file_id, source_path,
       title, description, media_kind, mime_type, inclusion_status, release_status,
       automatic_publish, automatic_syndication, sort_order)
    VALUES
      ('official_media_pof_review_0001', 'org_tngo', 'channel_manufacturer_d0cdc8c13252ee71',
       'google_drive', 'source-pof-1', 'POF USA/Film.mp4', 'Film final.mp4', '', 'video', 'video/mp4',
       'included_public', 'public_preview', 0, 0, 1),
      ('official_media_hardy_review_01', 'org_tngo', 'channel_manufacturer_079d83040836190d',
       'google_drive', 'source-hardy-1', 'Hardy Rifles/Film.mp4', 'Hardy film.mp4', '', 'video', 'video/mp4',
       'included_private', 'draft_only', 0, 0, 2),
      ('official_media_nonfounding_01', 'org_tngo', 'channel_nonfounding',
       'google_drive', 'source-other-1', 'Other/film.mp4', 'Other film.mp4', '', 'video', 'video/mp4',
       'included_private', 'draft_only', 0, 0, 3);
  `);
  return db;
}

function editorialInsert({
  id = "editorial_test_v1",
  mediaId = "official_media_pof_review_0001",
  version = 1,
  title = "A curated POF film",
  synopsis = "A useful synopsis.",
  section = "Meet the line up",
  order = 1,
  artwork = "/brands/pof/media/pof-rifle-lakeside.webp",
  status = "draft",
} = {}) {
  const approval =
    status === "approved" ? "'owner@tngo.tv', '2026-09-01T12:00:00.000Z'" : "NULL, NULL";
  return `
    INSERT INTO official_channel_media_editorial_versions
      (id, media_id, version, curated_title, curated_synopsis, channel_section,
       display_order, card_artwork_path, artwork_disclosure, status, created_by,
       approved_by, approved_at)
    VALUES
      ('${id}', '${mediaId}', ${version}, '${title.replaceAll("'", "''")}',
       '${synopsis.replaceAll("'", "''")}', '${section.replaceAll("'", "''")}',
       ${order}, '${artwork}', 'Brand-supplied channel artwork', '${status}',
       'owner@tngo.tv', ${approval});
  `;
}

test("Version 35 installs an idempotent append-only editorial journal with brand scope guards", async () => {
  const db = await mediaReviewDatabase();
  try {
    const before = db.prepare("SELECT COUNT(*) AS count FROM sqlite_master").get().count;
    await applyMigration(db, "0016_append_only_media_review.sql");
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master").get().count, before);

    db.exec(editorialInsert());
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM official_channel_media_editorial_versions").get()
        .count,
      1,
    );
    assert.throws(
      () => db.exec(editorialInsert({ id: "editorial_duplicate", title: "Duplicate" })),
      /UNIQUE constraint failed/,
    );
    assert.throws(
      () =>
        db.exec(
          "UPDATE official_channel_media_editorial_versions SET curated_title = 'Changed' WHERE id = 'editorial_test_v1'",
        ),
      /editorial versions are immutable/,
    );
    assert.throws(
      () =>
        db.exec(
          "UPDATE official_channel_media SET title = 'Changed.mp4' WHERE id = 'official_media_pof_review_0001'",
        ),
      /canonical media source identity is immutable/,
    );
    assert.throws(
      () =>
        db.exec(
          editorialInsert({
            id: "editorial_cross_brand",
            mediaId: "official_media_hardy_review_01",
            artwork: "/brands/pof/media/pof-rifle-lakeside.webp",
          }),
        ),
      /editorial artwork must belong to the film brand/,
    );
    assert.throws(
      () =>
        db.exec(
          editorialInsert({
            id: "editorial_nonfounding",
            mediaId: "official_media_nonfounding_01",
          }),
        ),
      /editorial (?:media must be a founding verified brand film|artwork must belong to the film brand)/,
    );
    assert.throws(
      () =>
        db.exec(
          editorialInsert({ id: "editorial_bad_approval", version: 2, status: "approved" }).replace(
            "'owner@tngo.tv', '2026-09-01T12:00:00.000Z'",
            "NULL, NULL",
          ),
        ),
      /official_media_editorial_approval_check/,
    );
    db.exec("DELETE FROM official_channel_media WHERE id = 'official_media_pof_review_0001'");
    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM official_channel_media_editorial_versions").get()
        .count,
      0,
      "parent retirement must cascade cleanly",
    );
  } finally {
    db.close();
  }
});

test("approved editorial versions remain public while a newer draft stays private", async () => {
  const db = await mediaReviewDatabase();
  try {
    db.exec(
      editorialInsert({ id: "editorial_approved_v1", status: "approved", title: "Approved one" }),
    );
    db.exec(
      editorialInsert({ id: "editorial_draft_v2", version: 2, title: "Unpublished draft two" }),
    );
    assert.equal(
      db
        .prepare(
          `
      SELECT curated_title AS title
      FROM official_channel_media_editorial_versions
      WHERE media_id = 'official_media_pof_review_0001' AND status = 'approved'
      ORDER BY version DESC LIMIT 1
    `,
        )
        .get().title,
      "Approved one",
    );
    db.exec(
      editorialInsert({
        id: "editorial_approved_v3",
        version: 3,
        status: "approved",
        title: "Approved three",
      }),
    );
    assert.equal(
      db
        .prepare(
          `
      SELECT curated_title AS title
      FROM official_channel_media_editorial_versions
      WHERE media_id = 'official_media_pof_review_0001' AND status = 'approved'
      ORDER BY version DESC LIMIT 1
    `,
        )
        .get().title,
      "Approved three",
    );
    assert.deepEqual(
      {
        ...db
          .prepare(
            `SELECT inclusion_status AS inclusionStatus, release_status AS releaseStatus,
          release_version AS releaseVersion, automatic_publish AS automaticPublish,
          automatic_syndication AS automaticSyndication
        FROM official_channel_media WHERE id = 'official_media_pof_review_0001'`,
          )
          .get(),
      },
      {
        inclusionStatus: "included_public",
        releaseStatus: "public_preview",
        releaseVersion: 1,
        automaticPublish: 0,
        automaticSyndication: 0,
      },
    );
  } finally {
    db.close();
  }
});

test("the four founding channels use only their authentic selected artwork and exact sections", async () => {
  const source = await read("lib/domain/founding-brand-media-review.ts");
  await assert.rejects(read("data/selected-brand-media.json"), { code: "ENOENT" });
  assert.match(source, /some\(\(option\) => option\.path === value\)/);
  assert.doesNotMatch(source, /https?:|\.mp4|\.mov|google|drive/i);
});

test("the owner review routes and desk keep curation separate from release and syndication", async () => {
  const [page, css, getRoute, patchRoute, publicRoute, options] = await Promise.all([
    read("app/studio/media-review/page.tsx"),
    read("app/studio/media-review/media-review.css"),
    read("app/api/studio/media-review/route.ts"),
    read("app/api/studio/media-review/[mediaId]/route.ts"),
    read("app/api/v1/channels/[slug]/official-media/route.ts"),
    read("lib/domain/founding-brand-media-review.ts"),
  ]);
  assert.match(getRoute, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(patchRoute, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(patchRoute, /Object\.keys\(payload\)/);
  assert.match(patchRoute, /EDITORIAL_VERSION_CONFLICT/);
  assert.match(patchRoute, /hasOwnProperty\.call\(payload, "status"\)/);
  assert.match(patchRoute, /INSERT INTO official_channel_media_editorial_versions/);
  assert.match(patchRoute, /INSERT INTO audit_events/);
  assert.doesNotMatch(patchRoute, /UPDATE official_channel_media/);
  assert.doesNotMatch(patchRoute, /approve_public|revoke_public|distribution_jobs|dispatch/);
  assert.match(publicRoute, /WHERE status = 'approved'/);
  assert.match(publicRoute, /isAllowedFoundingBrandArtwork/);
  assert.match(publicRoute, /presentationArtwork = [\s\S]*?isAllowedFoundingBrandArtwork/);
  assert.match(
    publicRoute,
    /Number\(item\.editorialVersion\) > 0[\s\S]*?publicText\(item\.publicTitle, "Official film", 160\)/,
  );
  assert.match(publicRoute, /automatic_publish = 0/);
  assert.match(publicRoute, /automatic_syndication = 0/);

  for (const copy of [
    "Public title",
    "Synopsis",
    "Channel section",
    "Display order",
    "Authentic poster artwork",
    "Save draft",
    "Approve curation",
    "expectedVersion",
  ]) {
    assert.match(page, new RegExp(copy));
  }
  assert.match(page, /maxLength=\{160\}/);
  assert.match(page, /maxLength=\{4000\}/);
  assert.match(page, /type="number" min=\{0\} max=\{9999\}/);
  assert.match(page, /type="radio" name="cardArtworkPath"/);
  assert.match(page, /role="alert"/);
  assert.match(page, /aria-live="polite"/);
  assert.match(page, /RELEASE SEPARATE/);
  assert.match(page, /does not syndicate|no syndication was triggered/i);
  assert.match(css, /\.mediaReviewPlayCue/);
  // Check the same layout rules in compact and Prettier-formatted stylesheets.
  const compact = css.replace(/\s+/g, "").replace(/;}/g, "}");
  assert.match(compact, /position:sticky/);
  assert.match(compact, /@media\(max-width:1050px\)/);
  assert.match(compact, /\.mediaReviewEditor\{order:-1\}/);
  assert.match(compact, /\.mediaReviewShell\{min-width:0;max-width:100%;overflow-x:clip\}/);
  // The Studio layout's sidebar is the only navigation: the page draws no rail of its own.
  assert.doesNotMatch(page, /studioRail|studioNav/);
  assert.doesNotMatch(css, /studioRail|studioNav/);
  assert.doesNotMatch(page, /PHOTO|autoplay|google|drive/i);
  assert.match(options, /launchManufacturerChannels/);
});
