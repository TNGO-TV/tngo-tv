import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");

async function applyMigration(db, name) {
  const source = await readFile(path.join(migrationRoot, name), "utf8");
  for (const statement of source
    .split("--> statement-breakpoint")
    .map((value) => value.trim())
    .filter(Boolean)) {
    db.exec(statement);
  }
}

test("Version 34 keeps every founding brand visible with polished, versioned authorship", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrations = (await readdir(migrationRoot))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();

  assert.ok(migrations.includes("0015_classy_channel_disclosures.sql"));
  for (const migration of migrations.slice(0, 4)) await applyMigration(db, migration);
  db.exec(`
    INSERT INTO organizations
      (id, slug, name, kind, status, version, created_at, updated_at)
    VALUES
      ('org_tngo', 'tngo', 'TNGO TV', 'platform', 'active', 1,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  `);
  for (const migration of migrations.slice(4)) await applyMigration(db, migration);

  const readAuthorship = () =>
    db
      .prepare(
        `
    SELECT c.slug, d.disclosure_text AS disclosureText, d.version, d.status
    FROM channel_relationship_disclosures d
    JOIN channels c ON c.id = d.channel_id
    WHERE d.disclosure_kind = 'official_channel_authorship'
    ORDER BY c.slug, d.version
  `,
      )
      .all()
      .map((row) => ({ ...row }));

  const firstState = readAuthorship();
  await applyMigration(db, "0015_classy_channel_disclosures.sql");
  assert.deepEqual(
    readAuthorship(),
    firstState,
    "the disclosure migration must replay without drift",
  );

  const latestActive = db
    .prepare(
      `
    SELECT c.slug, d.disclosure_text AS disclosureText, d.version, d.status
    FROM channel_relationship_disclosures d
    JOIN channels c ON c.id = d.channel_id
    WHERE d.disclosure_kind = 'official_channel_authorship'
      AND d.status = 'active'
      AND d.version = (
        SELECT MAX(latest.version)
        FROM channel_relationship_disclosures latest
        WHERE latest.channel_id = d.channel_id
          AND latest.disclosure_kind = d.disclosure_kind
          AND latest.status = 'active'
      )
    ORDER BY c.slug
  `,
    )
    .all()
    .map((row) => ({ ...row }));
  assert.deepEqual(latestActive, [
    {
      slug: "archon-firearms",
      disclosureText: "From Archon Firearms’ official channel.",
      version: 3,
      status: "active",
    },
    {
      slug: "berger-bullets",
      disclosureText: "Official Berger Bullets manufacturer channel on TNGO.TV.",
      version: 1,
      status: "active",
    },
    {
      slug: "grayboe-rifle-stocks",
      disclosureText: "From Grayboe Rifle Stocks’ official channel.",
      version: 3,
      status: "active",
    },
    {
      slug: "hardy-rifles",
      disclosureText: "From Hardy Rifles’ official channel.",
      version: 3,
      status: "active",
    },
    {
      slug: "pof-usa",
      disclosureText: "From POF USA’s official channel.",
      version: 1,
      status: "active",
    },
    {
      slug: "zin-zan",
      disclosureText: "Official Zin.Zan channel on TNGO.TV.",
      version: 1,
      status: "active",
    },
  ]);

  const [config, hardyPage] = await Promise.all([
    readFile(path.join(projectRoot, "lib/domain/manufacturer-channels.ts"), "utf8"),
    readFile(path.join(projectRoot, "app/brands/[slug]/page.tsx"), "utf8"),
  ]);
  assert.doesNotMatch(config, /(?:Rifles|Firearms|Stocks)\u2019s official channel/);
  // Owner brief, 19 Oct 2026: the rebuilt brand page shows only names, headings, buttons and legal links.
  assert.match(hardyPage, /<BrandPage /);
});
