# Migration 0055 integration appendix

Parent-owned schema/journal integration only; this appendix does not apply a live migration.

Place this declaration after creatorSubmissionRevisions. Preserve the three SQL triggers in the exact migration; Drizzle does not express them. Register 0055_creator_media_publications after 0054 with the next journal index and timestamp.

```ts
export const creatorMediaPublications = sqliteTable("creator_media_publications", {
  mediaId: text("media_id").primaryKey().notNull().references(() => officialChannelMedia.id, { onDelete: "restrict" }),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "restrict" }),
  channelId: text("channel_id").notNull().references(() => channels.id, { onDelete: "restrict" }),
  submissionId: text("submission_id").notNull().references(() => creatorSubmissions.id, { onDelete: "restrict" }),
  submissionRevision: integer("submission_revision").notNull(),
  contentSha256: text("content_sha256").notNull(),
  mediaFingerprint: text("media_fingerprint").notNull(),
  mediaReleaseVersion: integer("media_release_version").notNull(),
  seriesTitle: text("series_title").notNull().default(""),
  videoFormat: text("video_format", { enum: ["film", "short_form"] }).notNull(),
  status: text("status", { enum: ["published", "withdrawn"] }).notNull(),
  version: integer("version").notNull(),
  publicationToken: text("publication_token").notNull(),
  publishedBy: text("published_by").notNull(),
  publishedAt: text("published_at").notNull(),
  updatedBy: text("updated_by").notNull(),
  updatedAt: text("updated_at").notNull(),
}, table => [
  foreignKey({
    columns: [table.submissionId, table.submissionRevision],
    foreignColumns: [creatorSubmissionRevisions.submissionId, creatorSubmissionRevisions.revision],
  }).onDelete("restrict"),
  index("creator_media_publications_channel_idx").on(table.organizationId, table.channelId, table.status, sql`${table.publishedAt} DESC`, table.mediaId),
  check("creator_media_publications_org_check", sql`${table.organizationId} = 'org_tngo'`),
  check("creator_media_publications_revision_check", sql`${table.submissionRevision} > 0`),
  check("creator_media_publications_hash_check", sql`length(${table.contentSha256}) = 64`),
  check("creator_media_publications_fingerprint_check", sql`json_valid(${table.mediaFingerprint})`),
  check("creator_media_publications_release_version_check", sql`${table.mediaReleaseVersion} > 0`),
  check("creator_media_publications_series_check", sql`length(${table.seriesTitle}) <= 100`),
  check("creator_media_publications_format_check", sql`${table.videoFormat} IN ('film','short_form')`),
  check("creator_media_publications_status_check", sql`${table.status} IN ('published','withdrawn')`),
  check("creator_media_publications_version_check", sql`${table.version} > 0`),
]);
```

## Exact SQL

```sql
-- Explicit Creator releases bind an immutable approved submission to the exact media release.
CREATE TABLE creator_media_publications (
 media_id TEXT PRIMARY KEY NOT NULL REFERENCES official_channel_media(id) ON DELETE RESTRICT,
 organization_id TEXT NOT NULL CHECK(organization_id='org_tngo') REFERENCES organizations(id) ON DELETE RESTRICT,
 channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
 submission_id TEXT NOT NULL REFERENCES creator_submissions(id) ON DELETE RESTRICT,
 submission_revision INTEGER NOT NULL CHECK(submission_revision>0),
 content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64),
 media_fingerprint TEXT NOT NULL CHECK(json_valid(media_fingerprint)),
 media_release_version INTEGER NOT NULL CHECK(media_release_version>0),
 series_title TEXT NOT NULL DEFAULT '' CHECK(length(series_title)<=100),
 video_format TEXT NOT NULL CHECK(video_format IN ('film','short_form')),
 status TEXT NOT NULL CHECK(status IN ('published','withdrawn')),
 version INTEGER NOT NULL CHECK(version>0),
 publication_token TEXT NOT NULL,
 published_by TEXT NOT NULL,
 published_at TEXT NOT NULL,
 updated_by TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 FOREIGN KEY(submission_id,submission_revision) REFERENCES creator_submission_revisions(submission_id,revision) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX creator_media_publications_channel_idx ON creator_media_publications(organization_id,channel_id,status,published_at DESC,media_id);
--> statement-breakpoint
CREATE TRIGGER creator_media_publications_scope_insert BEFORE INSERT ON creator_media_publications
WHEN NOT EXISTS (
 SELECT 1 FROM creator_submissions s JOIN creator_submission_revisions r ON r.submission_id=s.id AND r.revision=NEW.submission_revision
 JOIN channels c ON c.id=s.channel_id AND c.organization_id=s.organization_id
 WHERE s.id=NEW.submission_id AND s.media_id=NEW.media_id AND s.channel_id=NEW.channel_id
 AND s.organization_id=NEW.organization_id AND c.channel_type='creator' AND r.content_sha256=NEW.content_sha256
)
BEGIN SELECT RAISE(ABORT,'Creator publication snapshot scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER creator_media_publications_identity_update BEFORE UPDATE ON creator_media_publications
WHEN NEW.media_id IS NOT OLD.media_id OR NEW.organization_id IS NOT OLD.organization_id OR NEW.channel_id IS NOT OLD.channel_id
 OR NEW.submission_id IS NOT OLD.submission_id OR NEW.version<>OLD.version+1
 OR NOT EXISTS(SELECT 1 FROM creator_submission_revisions r WHERE r.submission_id=NEW.submission_id AND r.revision=NEW.submission_revision AND r.content_sha256=NEW.content_sha256)
BEGIN SELECT RAISE(ABORT,'Creator publication identity or version mismatch'); END;

--> statement-breakpoint
CREATE TRIGGER creator_media_publications_no_delete BEFORE DELETE ON creator_media_publications
BEGIN SELECT RAISE(ABORT,'Creator publication records must be withdrawn, not deleted'); END;

```
