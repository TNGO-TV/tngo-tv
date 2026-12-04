import { getD1 } from "../../db";
import manifest from "../../data/hardy-drive-manifest.json";
import {
  HARDY_DRIVE_ROOT_ID,
  HARDY_DRIVE_ROOT_PATH,
  PERMANENT_EXCLUDED_FOLDER,
  isAllowlistedHardyPath,
} from "../domain/drive-intake";
import { sha256Hex } from "./crypto";

export const HARDY_CHANNEL_ID = "channel_manufacturer_079d83040836190d";
export const HARDY_SOURCE_ID = "drive_source_hardy_official_v1";
export const HARDY_BATCH_SIZE = 25;

export type HardyIntakeAction = "prepare" | "start" | "advance" | "pause" | "resume" | "retry";

type IntakeRun = {
  id: string;
  status: "queued" | "running" | "paused" | "failed" | "completed";
  cursor: number;
  discoveredItems: number;
  classifiedItems: number;
  queuedItems: number;
  copiedItems: number;
  deduplicatedItems: number;
  failedItems: number;
  lastErrorCode: string | null;
  startedAt: string;
  pausedAt: string | null;
  completedAt: string | null;
};

function validateBundledManifest() {
  if (
    manifest.root.folderId !== HARDY_DRIVE_ROOT_ID ||
    manifest.root.path !== HARDY_DRIVE_ROOT_PATH ||
    manifest.root.accessMode !== "read_only" ||
    manifest.policy.driveMutation !== false ||
    manifest.policy.automaticPublish !== false ||
    manifest.policy.automaticSyndication !== false ||
    manifest.policy.importedContent !== "draft_only" ||
    manifest.exclusions.permanent !== true ||
    !manifest.exclusions.folderNames.includes(PERMANENT_EXCLUDED_FOLDER) ||
    manifest.items.some((item) => !isAllowlistedHardyPath(item.path))
  ) {
    throw new Error("HARDY_MANIFEST_POLICY_INVALID");
  }
}

export async function hardyManifestSha256() {
  validateBundledManifest();
  return sha256Hex(JSON.stringify(manifest));
}

export function publicHardyManifestSummary() {
  return {
    generatedAt: manifest.generatedAt,
    root: { folderId: manifest.root.folderId, path: manifest.root.path },
    exclusion: { folder: PERMANENT_EXCLUDED_FOLDER, permanent: true },
    policy: {
      accessMode: "read_only",
      oneWayCopy: true,
      archiveVisibility: "private",
      importedContentStatus: "draft_only",
      driveMutation: false,
      automaticPublish: false,
      automaticSyndication: false,
    },
    summary: manifest.summary,
  } as const;
}

export async function getHardyIntakeOverview(organizationId: string) {
  const db = getD1();
  const source = await db
    .prepare(
      `
      SELECT id, status, manifest_sha256 AS manifestSha256,
             manifest_item_count AS manifestItemCount, manifest_bytes AS manifestBytes,
             last_scanned_at AS lastScannedAt
      FROM drive_intake_sources
      WHERE id = ? AND organization_id = ?
      LIMIT 1
    `,
    )
    .bind(HARDY_SOURCE_ID, organizationId)
    .first<Record<string, unknown>>();

  const run = source
    ? await db
        .prepare(
          `
          SELECT id, status, cursor, discovered_items AS discoveredItems,
                 classified_items AS classifiedItems, queued_items AS queuedItems,
                 copied_items AS copiedItems, deduplicated_items AS deduplicatedItems,
                 failed_items AS failedItems, last_error_code AS lastErrorCode,
                 started_at AS startedAt, paused_at AS pausedAt, completed_at AS completedAt
          FROM drive_intake_runs
          WHERE source_id = ?
          ORDER BY created_at DESC
          LIMIT 1
        `,
        )
        .bind(HARDY_SOURCE_ID)
        .first<IntakeRun>()
    : null;

  const itemStats = source
    ? await db
        .prepare(
          `
          SELECT COUNT(*) AS total,
                 SUM(CASE WHEN status = 'copied_draft_unverified' THEN 1 ELSE 0 END) AS copied,
                 SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
          FROM drive_intake_items
          WHERE source_id = ?
        `,
        )
        .bind(HARDY_SOURCE_ID)
        .first<{ total: number | null; copied: number | null; failed: number | null }>()
    : null;

  const items = source
    ? await db
        .prepare(
          `
          SELECT source_file_id AS sourceFileId, source_path AS path, title, mime_type AS mimeType,
                 byte_size AS byteSize, classification, collection,
                 model_tags_json AS modelTagsJson, status
          FROM drive_intake_items
          WHERE source_id = ?
          ORDER BY source_path ASC
          LIMIT 50
        `,
        )
        .bind(HARDY_SOURCE_ID)
        .all<Record<string, unknown>>()
    : { results: [] };

  return {
    configured: Boolean(source),
    source,
    run,
    itemStats: {
      total: Number(itemStats?.total ?? 0),
      copied: Number(itemStats?.copied ?? 0),
      failed: Number(itemStats?.failed ?? 0),
    },
    items: items.results.map((item) => ({
      ...item,
      modelTags: JSON.parse(String(item.modelTagsJson ?? "[]")),
      modelTagsJson: undefined,
    })),
    manifest: publicHardyManifestSummary(),
  };
}

async function getRun(runId: string) {
  return getD1()
    .prepare(
      `
      SELECT id, status, cursor, discovered_items AS discoveredItems,
             classified_items AS classifiedItems, queued_items AS queuedItems,
             copied_items AS copiedItems, deduplicated_items AS deduplicatedItems,
             failed_items AS failedItems, last_error_code AS lastErrorCode,
             started_at AS startedAt, paused_at AS pausedAt, completed_at AS completedAt
      FROM drive_intake_runs WHERE id = ? AND source_id = ? LIMIT 1
    `,
    )
    .bind(runId, HARDY_SOURCE_ID)
    .first<IntakeRun>();
}

async function recordEvent(runId: string, actor: string, eventType: string, payload: object) {
  await getD1()
    .prepare(
      `
      INSERT INTO drive_intake_events
        (id, source_id, run_id, item_id, event_type, payload_json, actor_email, created_at)
      VALUES (?, ?, ?, NULL, ?, ?, ?, ?)
    `,
    )
    .bind(
      `drive_event_${crypto.randomUUID()}`,
      HARDY_SOURCE_ID,
      runId,
      eventType,
      JSON.stringify(payload),
      actor,
      new Date().toISOString(),
    )
    .run();
}

export async function prepareHardyIntake(organizationId: string, actor: string) {
  validateBundledManifest();
  const db = getD1();
  const now = new Date().toISOString();
  const digest = await hardyManifestSha256();
  const idempotencyKey = `hardy-manifest:${digest}`;
  const runId = `drive_run_${digest.slice(0, 24)}`;

  await db.batch([
    db
      .prepare(
        `
        INSERT INTO drive_intake_sources
          (id, organization_id, channel_id, provider, root_folder_id, root_path,
           allowlist_json, exclusions_json, access_mode, archive_visibility,
           imported_content_status, automatic_publish, automatic_syndication,
           status, manifest_sha256, manifest_item_count, manifest_bytes,
           created_by, created_at, updated_at)
        VALUES (?, ?, ?, 'google_drive', ?, ?, ?, ?, 'read_only', 'private',
                'draft_only', 0, 0, 'configured', ?, ?, ?, ?, ?, ?)
        ON CONFLICT(channel_id, root_folder_id) DO UPDATE SET
          allowlist_json = excluded.allowlist_json,
          exclusions_json = excluded.exclusions_json,
          access_mode = 'read_only', archive_visibility = 'private',
          imported_content_status = 'draft_only', automatic_publish = 0,
          automatic_syndication = 0, manifest_sha256 = excluded.manifest_sha256,
          manifest_item_count = excluded.manifest_item_count,
          manifest_bytes = excluded.manifest_bytes, updated_at = excluded.updated_at
      `,
      )
      .bind(
        HARDY_SOURCE_ID,
        organizationId,
        HARDY_CHANNEL_ID,
        HARDY_DRIVE_ROOT_ID,
        HARDY_DRIVE_ROOT_PATH,
        JSON.stringify(manifest.allowlist),
        JSON.stringify(manifest.exclusions),
        digest,
        manifest.summary.filesDiscovered,
        manifest.summary.bytesDiscovered,
        actor,
        now,
        now,
      ),
    db
      .prepare(
        `
        INSERT OR IGNORE INTO drive_intake_runs
          (id, source_id, mode, idempotency_key, status, cursor,
           discovered_items, classified_items, queued_items, copied_items,
           deduplicated_items, failed_items, started_by, started_at, created_at, updated_at)
        VALUES (?, ?, 'recursive_dry_run', ?, 'queued', 0, 0, 0, 0, 0, 0, 0, ?, ?, ?, ?)
      `,
      )
      .bind(runId, HARDY_SOURCE_ID, idempotencyKey, actor, now, now, now),
  ]);

  const run = await getRun(runId);
  if (!run) throw new Error("HARDY_INTAKE_PREPARE_FAILED");
  if (run.cursor === 0 && run.status === "queued") {
    const existingEvent = await db
      .prepare(
        "SELECT id FROM drive_intake_events WHERE run_id = ? AND event_type = 'run.prepared' LIMIT 1",
      )
      .bind(runId)
      .first<{ id: string }>();
    if (!existingEvent) await recordEvent(runId, actor, "run.prepared", { manifestSha256: digest });
  }
  return run;
}

async function processManifestBatch(run: IntakeRun, actor: string) {
  if (run.status !== "running") throw new Error("HARDY_INTAKE_NOT_RUNNING");
  const db = getD1();
  const batch = manifest.items.slice(run.cursor, run.cursor + HARDY_BATCH_SIZE);
  const now = new Date().toISOString();
  const nextCursor = run.cursor + batch.length;
  const complete = nextCursor >= manifest.items.length;

  const statements = batch.map((item) => {
    if (!isAllowlistedHardyPath(item.path)) throw new Error("DRIVE_PATH_NOT_ALLOWLISTED");
    return db
      .prepare(
        `
        INSERT INTO drive_intake_items
          (id, source_id, source_file_id, source_path, title, mime_type, byte_size,
           source_modified_at, classification, collection, model_tags_json,
           dedup_key, status, attempt_count, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'classified_draft', 0, ?, ?)
        ON CONFLICT(source_id, source_file_id) DO UPDATE SET
          source_path = excluded.source_path, title = excluded.title,
          mime_type = excluded.mime_type, byte_size = excluded.byte_size,
          source_modified_at = excluded.source_modified_at,
          classification = excluded.classification, collection = excluded.collection,
          model_tags_json = excluded.model_tags_json, dedup_key = excluded.dedup_key,
          updated_at = excluded.updated_at
      `,
      )
      .bind(
        `drive_item_${item.sourceFileId}`,
        HARDY_SOURCE_ID,
        item.sourceFileId,
        item.path,
        item.title,
        item.mimeType,
        item.byteSize,
        item.modifiedTime,
        item.classification,
        item.collection,
        JSON.stringify(item.modelTags),
        item.dedupKey,
        now,
        now,
      );
  });

  const results = await db.batch([
    ...statements,
    db
      .prepare(
        `
        UPDATE drive_intake_runs
        SET cursor = ?, discovered_items = ?, classified_items = ?, queued_items = ?,
            status = ?, completed_at = ?, updated_at = ?
        WHERE id = ? AND source_id = ? AND status = 'running' AND cursor = ?
      `,
      )
      .bind(
        nextCursor,
        nextCursor,
        nextCursor,
        nextCursor,
        complete ? "completed" : "running",
        complete ? now : null,
        now,
        run.id,
        HARDY_SOURCE_ID,
        run.cursor,
      ),
    db
      .prepare(
        `
        INSERT INTO drive_intake_events
          (id, source_id, run_id, item_id, event_type, payload_json, actor_email, created_at)
        VALUES (?, ?, ?, NULL, ?, ?, ?, ?)
      `,
      )
      .bind(
        `drive_event_${crypto.randomUUID()}`,
        HARDY_SOURCE_ID,
        run.id,
        complete ? "run.completed" : "run.batch_classified",
        JSON.stringify({ fromCursor: run.cursor, toCursor: nextCursor, itemCount: batch.length }),
        actor,
        now,
      ),
    ...(complete
      ? [
          db
            .prepare(
              `
              UPDATE drive_intake_sources SET status = 'scan_complete', last_scanned_at = ?, updated_at = ?
              WHERE id = ?
            `,
            )
            .bind(now, now, HARDY_SOURCE_ID),
        ]
      : []),
  ]);

  const runUpdate = results[batch.length];
  if (!runUpdate.success || Number(runUpdate.meta.changes ?? 0) !== 1) {
    throw new Error("HARDY_INTAKE_CURSOR_CONFLICT");
  }
  return getRun(run.id);
}

export async function controlHardyIntake(
  runId: string,
  action: Exclude<HardyIntakeAction, "prepare">,
  actor: string,
) {
  const db = getD1();
  const run = await getRun(runId);
  if (!run) throw new Error("HARDY_INTAKE_RUN_NOT_FOUND");
  const now = new Date().toISOString();

  if (action === "pause") {
    const result = await db
      .prepare(
        `
        UPDATE drive_intake_runs SET status = 'paused', paused_at = ?, updated_at = ?
        WHERE id = ? AND source_id = ? AND status = 'running'
      `,
      )
      .bind(now, now, runId, HARDY_SOURCE_ID)
      .run();
    if (Number(result.meta.changes ?? 0) !== 1) throw new Error("INVALID_INTAKE_TRANSITION");
    await recordEvent(runId, actor, "run.paused", { cursor: run.cursor });
    return getRun(runId);
  }

  const requiredStatus =
    action === "start"
      ? "queued"
      : action === "resume"
        ? "paused"
        : action === "retry"
          ? "failed"
          : "running";
  if (action !== "advance") {
    const result = await db
      .prepare(
        `
        UPDATE drive_intake_runs
        SET status = 'running', paused_at = NULL, last_error_code = NULL, updated_at = ?
        WHERE id = ? AND source_id = ? AND status = ?
      `,
      )
      .bind(now, runId, HARDY_SOURCE_ID, requiredStatus)
      .run();
    if (Number(result.meta.changes ?? 0) !== 1) throw new Error("INVALID_INTAKE_TRANSITION");
    await recordEvent(runId, actor, `run.${action}`, { cursor: run.cursor });
  } else if (run.status !== "running") {
    throw new Error("INVALID_INTAKE_TRANSITION");
  }

  const running = await getRun(runId);
  if (!running) throw new Error("HARDY_INTAKE_RUN_NOT_FOUND");
  return processManifestBatch(running, actor);
}
