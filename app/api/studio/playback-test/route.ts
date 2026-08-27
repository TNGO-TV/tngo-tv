import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import {
  apiError,
  requireActor,
  requireSameOrigin,
  requestId,
} from "../../../../lib/server/request";
import { getMediaBucket, getStaticAssets } from "../../../../lib/server/storage";

const TEST_STORAGE_KEY = "tngo/system-tests/v1/tngo-system-test.mp4";

export async function POST(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const auth = requireActor(request);
  if (auth.response) return auth.response;

  const db = getD1();
  const membership = await db
    .prepare(`
      SELECT role
      FROM organization_memberships
      WHERE organization_id = 'org_tngo' AND user_email = ?
        AND status = 'active' AND role IN ('owner', 'platform_owner')
      LIMIT 1
    `)
    .bind(auth.actor)
    .first<{ role: string }>();

  if (!membership) {
    return apiError(
      "STUDIO_INITIALISATION_REQUIRED",
      "Initialise TNGO Studio before installing the owned playback test.",
      409,
    );
  }

  const sourceUrl = new URL("/tngo-system-test.mp4", request.url);
  const sourceResponse = await getStaticAssets().fetch(new Request(sourceUrl));
  if (!sourceResponse.ok) {
    return apiError(
      "SYSTEM_TEST_SOURCE_UNAVAILABLE",
      "The owned playback-test master could not be read from this build.",
      503,
    );
  }

  const bytes = await sourceResponse.arrayBuffer();
  const sha256 = await sha256Hex(bytes);
  const snapshot = JSON.stringify({
    episodeId: "episode_system_test",
    title: "TNGO Playback System Test",
    classification: "tngo_original",
    disclosure: "Owned and produced by TNGO solely to validate the playback system.",
    mediaSha256: sha256,
  });
  const snapshotSha256 = await sha256Hex(snapshot);
  const now = new Date().toISOString();

  await getMediaBucket().put(TEST_STORAGE_KEY, bytes, {
    httpMetadata: {
      contentType: "video/mp4",
      cacheControl: "private, no-store",
    },
    customMetadata: {
      owner: "TNGO TV",
      purpose: "playback-system-test",
      sha256,
    },
  });

  await db.batch([
    db
      .prepare(`
        INSERT OR IGNORE INTO programmes
          (id, organization_id, channel_id, slug, title, synopsis, classification,
           status, rights_confirmed, disclosure, version, created_by, created_at, updated_at)
        VALUES
          ('programme_system_test', 'org_tngo', 'channel_tngo_originals',
           'tngo-playback-system-test', 'TNGO Playback System Test',
           'A short owned master used to validate archive, delivery, captions and resume.',
           'tngo_original', 'published', 1,
           'Owned and produced by TNGO. No sponsor or manufacturer supplied this media.',
           1, 'system', ?, ?)
      `)
      .bind(now, now),
    db
      .prepare(`
        INSERT OR IGNORE INTO episodes
          (id, organization_id, programme_id, slug, title, season_number, episode_number,
           status, published_revision_id, version, created_by, created_at, updated_at)
        VALUES
          ('episode_system_test', 'org_tngo', 'programme_system_test',
           'playback-system-test', 'TNGO Playback System Test', 1, 1,
           'published', 'revision_system_test_episode_1', 1, 'system', ?, ?)
      `)
      .bind(now, now),
    db
      .prepare(`
        INSERT OR IGNORE INTO media_assets
          (id, organization_id, kind, status, archive_provider, storage_key,
           filename, mime_type, byte_size, sha256, duration_ms, created_by, created_at, updated_at)
        VALUES
          ('asset_system_test', 'org_tngo', 'video_master', 'ready', 'r2_private_test', ?,
           'tngo-system-test.mp4', 'video/mp4', ?, ?, 10000, 'system', ?, ?)
      `)
      .bind(TEST_STORAGE_KEY, bytes.byteLength, sha256, now, now),
    db
      .prepare(`
        UPDATE media_assets
        SET status = 'ready', archive_provider = 'r2_private_test', storage_key = ?,
            byte_size = ?, sha256 = ?, duration_ms = 10000, updated_at = ?
        WHERE id = 'asset_system_test'
      `)
      .bind(TEST_STORAGE_KEY, bytes.byteLength, sha256, now),
    db
      .prepare(`
        INSERT OR IGNORE INTO media_bindings
          (id, organization_id, asset_id, episode_id, role, language, ordinal, created_at)
        VALUES
          ('binding_system_test_primary', 'org_tngo', 'asset_system_test',
           'episode_system_test', 'primary_video', 'en', 0, ?)
      `)
      .bind(now),
    db
      .prepare(`
        INSERT OR IGNORE INTO content_revisions
          (id, organization_id, subject_type, subject_id, revision_number,
           snapshot_json, snapshot_sha256, status, created_by, submitted_at, created_at)
        VALUES
          ('revision_system_test_episode_1', 'org_tngo', 'episode', 'episode_system_test', 1,
           ?, ?, 'approved', 'system', ?, ?)
      `)
      .bind(snapshot, snapshotSha256, now, now),
    db
      .prepare(`
        INSERT OR IGNORE INTO editorial_decisions
          (id, organization_id, revision_id, reviewer_email, decision,
           reason_codes_json, notes, created_at)
        VALUES
          ('decision_system_test_episode_1', 'org_tngo', 'revision_system_test_episode_1', ?,
           'approved', '["owned_system_test","rights_confirmed"]',
           'Approved for private technical validation only.', ?)
      `)
      .bind(auth.actor, now),
    db
      .prepare(`
        INSERT OR IGNORE INTO outbox_events
          (id, organization_id, topic, aggregate_type, aggregate_id,
           payload_json, available_at, attempts, created_at)
        VALUES
          ('outbox_system_test_ready', 'org_tngo', 'media.system_test.ready',
           'episode', 'episode_system_test', ?, ?, 0, ?)
      `)
      .bind(JSON.stringify({ storageKey: TEST_STORAGE_KEY, sha256 }), now, now),
    db
      .prepare(`
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        VALUES (?, 'org_tngo', ?, 'media.system_test.installed', 'episode',
                'episode_system_test', ?, ?, ?)
      `)
      .bind(
        `audit_${crypto.randomUUID()}`,
        auth.actor,
        requestId(request),
        JSON.stringify({ byteSize: bytes.byteLength, sha256, archiveProvider: "r2_private_test" }),
        now,
      ),
  ]);

  return Response.json(
    {
      ready: true,
      episodeId: "episode_system_test",
      archive: { provider: "r2_private_test", byteSize: bytes.byteLength, sha256 },
    },
    { status: 201, headers: { "cache-control": "no-store" } },
  );
}
