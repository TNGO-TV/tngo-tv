import { getD1 } from "../../db";
import {
  MEMBER_ACCOUNT,
  MemberPostError,
  STATUS_SUBTYPE,
  parseMemberPost,
  type ParsedMemberPost,
} from "../domain/member-post";

export { MemberPostError } from "../domain/member-post";

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,80}$/;
const OWNER_ACTOR = /^[^\s@]+@[^\s@]+$/;
const EXPORT_LIMIT = 1000;
const OWN_POST_LIMIT = 50;

type PostRow = {
  id: string;
  accountUserId: string;
  body: string;
  hashtagsJson: string;
  linksJson: string;
  writtenAt: string;
  recordUuid: string | null;
};

type StatusRow = {
  uuid: string;
  entitySubtype: string;
  owner: string;
  access: string;
  publishStatus: string;
  body: string;
  hashtagsJson: string;
  linksJson: string;
  created: string;
};

type ControlRow = { recording: number; stoppedAt: string | null };

export type MemberPostResult = ParsedMemberPost & {
  id: string;
  writtenAt: string;
  replayed: boolean;
};

export type MemberPostRecordState = {
  recording: boolean;
  stoppedAt: string | null;
  complete: boolean;
  copies: Array<{
    id: string;
    accountUserId: string;
    body: string;
    hashtags: string[];
    links: string[];
    writtenAt: string;
    recordUuid: string | null;
  }>;
  statuses: Array<{
    uuid: string;
    entitySubtype: string;
    owner: string;
    access: string;
    publishStatus: string;
    body: string;
    hashtags: string[];
    links: string[];
    created: string;
  }>;
};

function databaseError(error: unknown) {
  return error instanceof Error ? error.message : "";
}

function toResult(row: { id: string; body: string; hashtagsJson: string; linksJson: string; writtenAt: string }, replayed: boolean): MemberPostResult {
  return {
    id: row.id,
    body: row.body,
    hashtags: JSON.parse(row.hashtagsJson) as string[],
    links: JSON.parse(row.linksJson) as string[],
    writtenAt: row.writtenAt,
    replayed,
  };
}

async function existingPost(accountUserId: string, idempotencyKey: string) {
  return getD1().prepare(`
    SELECT id, body, hashtags_json AS hashtagsJson, links_json AS linksJson, written_at AS writtenAt
    FROM member_posts
    WHERE account_user_id = ? AND idempotency_key = ? AND organization_id = 'org_tngo'
  `).bind(accountUserId, idempotencyKey).first<{ id: string; body: string; hashtagsJson: string; linksJson: string; writtenAt: string }>();
}

async function control(): Promise<ControlRow> {
  const row = await getD1().prepare(`
    SELECT recording, stopped_at AS stoppedAt
    FROM known_record_control
    WHERE id = 'org_tngo'
      AND open_registration = 0 AND webmention = 0 AND syndication = 0 AND photo_posts = 0
  `).first<ControlRow>();
  if (!row) throw new MemberPostError("RECORD_UNAVAILABLE", 503);
  return row;
}

async function replay(accountUserId: string, idempotencyKey: string, body: string) {
  const row = await existingPost(accountUserId, idempotencyKey);
  if (!row) throw new MemberPostError("POST_UNAVAILABLE", 503);
  if (row.body !== body) throw new MemberPostError("POST_CONFLICT", 409);
  return toResult(row, true);
}

/** Writes the member's post. While the private record is on, the same transaction stores the status and the TNGO copy. */
export async function recordMemberPost(accountUserId: string, body: string, idempotencyKey: string): Promise<MemberPostResult> {
  if (!MEMBER_ACCOUNT.test(accountUserId)) throw new MemberPostError("MEMBER_REQUIRED", 401);
  if (!IDEMPOTENCY_KEY.test(idempotencyKey)) throw new MemberPostError("POST_INVALID", 400);
  const parsed = parseMemberPost(body);
  const prior = await existingPost(accountUserId, idempotencyKey);
  if (prior) {
    if (prior.body !== parsed.body) throw new MemberPostError("POST_CONFLICT", 409);
    return toResult(prior, true);
  }

  const state = await control();
  const db = getD1();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const hashtagsJson = JSON.stringify(parsed.hashtags);
  const linksJson = JSON.stringify(parsed.links);

  try {
    if (Number(state.recording) === 1) {
      let knownUuid = crypto.randomUUID();
      if (knownUuid === id) knownUuid = crypto.randomUUID();
      await db.prepare(`
        INSERT INTO known_author_refs (account_user_id, known_owner, created_at)
        VALUES (?, ?, ?)
        ON CONFLICT (account_user_id) DO NOTHING
      `).bind(accountUserId, crypto.randomUUID(), now).run();
      const author = await db.prepare(`
        SELECT known_owner AS knownOwner
        FROM known_author_refs
        WHERE account_user_id = ? AND known_owner <> account_user_id
      `).bind(accountUserId).first<{ knownOwner: string }>();
      if (!author?.knownOwner) throw new MemberPostError("POST_UNAVAILABLE", 503);
      await db.batch([
        db.prepare(`
          INSERT INTO member_posts (
            id, organization_id, account_user_id, body, hashtags_json, links_json,
            known_uuid, source, idempotency_key, written_at
          ) VALUES (?, 'org_tngo', ?, ?, ?, ?, ?, 'known_copy', ?, ?)
        `).bind(id, accountUserId, parsed.body, hashtagsJson, linksJson, knownUuid, idempotencyKey, now),
        db.prepare(`
          INSERT INTO known_status_records (
            uuid, entity_subtype, known_owner, body, hashtags_json, links_json,
            access, publish_status, created, updated
          ) VALUES (?, ?, ?, ?, ?, ?, 'SITE', 'published', ?, ?)
        `).bind(knownUuid, STATUS_SUBTYPE, author.knownOwner, parsed.body, hashtagsJson, linksJson, now, now),
      ]);
    } else {
      await db.prepare(`
        INSERT INTO member_posts (
          id, organization_id, account_user_id, body, hashtags_json, links_json,
          known_uuid, source, idempotency_key, written_at
        ) VALUES (?, 'org_tngo', ?, ?, ?, ?, NULL, 'tngo', ?, ?)
      `).bind(id, accountUserId, parsed.body, hashtagsJson, linksJson, idempotencyKey, now).run();
    }
  } catch (error) {
    if (error instanceof MemberPostError) throw error;
    if (/UNIQUE constraint failed: member_posts/.test(databaseError(error))) return replay(accountUserId, idempotencyKey, parsed.body);
    throw new MemberPostError("POST_UNAVAILABLE", 503);
  }

  return { id, ...parsed, writtenAt: now, replayed: false };
}

export async function listOwnMemberPosts(accountUserId: string) {
  if (!MEMBER_ACCOUNT.test(accountUserId)) throw new MemberPostError("MEMBER_REQUIRED", 401);
  const rows = await getD1().prepare(`
    SELECT id, body, hashtags_json AS hashtagsJson, links_json AS linksJson, written_at AS writtenAt
    FROM member_posts
    WHERE account_user_id = ? AND organization_id = 'org_tngo'
    ORDER BY written_at DESC, id DESC
    LIMIT ?
  `).bind(accountUserId, OWN_POST_LIMIT).all<{ id: string; body: string; hashtagsJson: string; linksJson: string; writtenAt: string }>();
  return (rows.results ?? []).map((row) => ({
    id: row.id,
    body: row.body,
    hashtags: JSON.parse(row.hashtagsJson) as string[],
    links: JSON.parse(row.linksJson) as string[],
    writtenAt: row.writtenAt,
  }));
}

/** Owner view of the TNGO copies and the private statuses. Stopping is one way. */
export async function readMemberPostRecord(): Promise<MemberPostRecordState> {
  const state = await control();
  const db = getD1();
  const copies = await db.prepare(`
    SELECT id, account_user_id AS accountUserId, body, hashtags_json AS hashtagsJson,
      links_json AS linksJson, written_at AS writtenAt, known_uuid AS recordUuid
    FROM member_posts
    WHERE organization_id = 'org_tngo'
    ORDER BY written_at DESC, id DESC
    LIMIT ?
  `).bind(EXPORT_LIMIT).all<PostRow>();
  const statuses = await db.prepare(`
    SELECT uuid, entity_subtype AS entitySubtype, known_owner AS owner, access,
      publish_status AS publishStatus, body, hashtags_json AS hashtagsJson,
      links_json AS linksJson, created
    FROM known_status_records
    ORDER BY created DESC, uuid DESC
    LIMIT ?
  `).bind(EXPORT_LIMIT).all<StatusRow>();
  const copyCount = await db.prepare("SELECT COUNT(*) AS n FROM member_posts WHERE organization_id = 'org_tngo'").first<{ n: number }>();
  const statusCount = await db.prepare("SELECT COUNT(*) AS n FROM known_status_records").first<{ n: number }>();
  const gap = await db.prepare(`
    SELECT COUNT(*) AS n FROM known_status_records status
    WHERE NOT EXISTS (
      SELECT 1 FROM member_posts post
      WHERE post.known_uuid = status.uuid AND post.source = 'known_copy' AND post.body = status.body
        AND post.hashtags_json = status.hashtags_json AND post.links_json = status.links_json
    )
  `).first<{ n: number }>();
  const copiesN = Number(copyCount?.n ?? 0);
  const statusesN = Number(statusCount?.n ?? 0);
  return {
    recording: Number(state.recording) === 1,
    stoppedAt: state.stoppedAt,
    complete: Number(gap?.n ?? 0) === 0 && copiesN <= EXPORT_LIMIT && statusesN <= EXPORT_LIMIT,
    copies: (copies.results ?? []).map((row) => ({
      id: row.id,
      accountUserId: row.accountUserId,
      body: row.body,
      hashtags: JSON.parse(row.hashtagsJson) as string[],
      links: JSON.parse(row.linksJson) as string[],
      writtenAt: row.writtenAt,
      recordUuid: row.recordUuid,
    })),
    statuses: (statuses.results ?? []).map((row) => ({
      uuid: row.uuid,
      entitySubtype: row.entitySubtype,
      owner: row.owner,
      access: row.access,
      publishStatus: row.publishStatus,
      body: row.body,
      hashtags: JSON.parse(row.hashtagsJson) as string[],
      links: JSON.parse(row.linksJson) as string[],
      created: row.created,
    })),
  };
}

export async function stopMemberPostRecord(stoppedBy: string) {
  if (!OWNER_ACTOR.test(stoppedBy) || stoppedBy.length > 200) throw new MemberPostError("RECORD_UNAVAILABLE", 403);
  const before = await control();
  if (Number(before.recording) === 0) return { recording: false, stoppedAt: before.stoppedAt };
  const now = new Date().toISOString();
  try {
    await getD1().prepare(`
      UPDATE known_record_control
      SET recording = 0, stopped_at = ?, stopped_by = ?
      WHERE id = 'org_tngo' AND recording = 1
    `).bind(now, stoppedBy).run();
  } catch (error) {
    if (/copy is required/.test(databaseError(error))) throw new MemberPostError("COPY_INCOMPLETE", 409);
    throw new MemberPostError("RECORD_UNAVAILABLE", 503);
  }
  const after = await control();
  if (Number(after.recording) !== 0 || !after.stoppedAt) throw new MemberPostError("RECORD_UNAVAILABLE", 503);
  return { recording: false, stoppedAt: after.stoppedAt };
}
