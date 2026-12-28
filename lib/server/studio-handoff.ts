import { env } from "cloudflare:workers";
import { createHash, timingSafeEqual } from "node:crypto";
import { getD1 } from "../../db";
import { apiError, actorUserId, requireActor } from "./request";
import {
  BrandStudioInputError,
  readBoundedJson,
  requireBrandStudio,
  type BrandStudioChannel,
} from "./brand-studio";
import { sha256Hex, hmacSha256Hex } from "./crypto";
import { handoffCaptions } from "./studio-captions";
import { logError } from "./log";
import { wroteRow } from "./d1-changes";

// Used both for fresh primary reads and inside D1 writes. All five values
// (channel, role, subject, role, subject) are bound by the server.
const authority = `FROM channel_studio_workspaces w
 JOIN channels c ON c.id=w.channel_id AND c.organization_id=w.organization_id
 WHERE w.organization_id='org_tngo' AND w.channel_id=? AND w.status='active'
 AND c.verification_status='verified' AND c.publishing_status='active'
 AND ((?='owner' AND EXISTS(SELECT 1 FROM organization_memberships WHERE organization_id=w.organization_id AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner')))
 OR (?='brand_editor' AND EXISTS(SELECT 1 FROM channel_memberships WHERE organization_id=w.organization_id AND channel_id=w.channel_id AND account_user_id=? AND status='active' AND role='brand_editor')))`;

const keyPattern = /^p\/([a-f0-9]{20})\/films\/([a-f0-9]{20})\.handoff\.json$/;
const hex = /^[0-9a-f]{64}$/;
const fields =
  "contract production_id production_title tenant_id film_id cut_id cut_name cut_rev shape quality r2_video_key r2_poster_key captions_srt_key captions_vtt_key sha256 etag bytes duration width height lufs true_peak_dbtp audio_qc qc_verdict approved_by approved_at created_at".split(
    " ",
  );
function invalid(status = 422): never {
  throw new BrandStudioInputError(
    "INVALID_HANDOFF",
    "The Studio handoff could not be verified.",
    status,
  );
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function canonical(value: unknown, depth = 0): string {
  if (depth > 12) invalid();
  if (Array.isArray(value)) return "[" + value.map((v) => canonical(v, depth + 1)).join(",") + "]";
  if (record(value))
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k], depth + 1))
        .join(",") +
      "}"
    );
  if (typeof value === "number" && !Number.isFinite(value)) invalid();
  return JSON.stringify(value);
}
function matches(expected: string, value: unknown) {
  return (
    typeof value === "string" &&
    hex.test(value) &&
    timingSafeEqual(new TextEncoder().encode(expected), new TextEncoder().encode(value))
  );
}
function instant(value: unknown) {
  if (
    typeof value !== "string" ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  )
    return NaN;
  return Date.parse(value);
}
async function verify(
  raw: string,
  secret: string,
  channelId: string,
  production: string,
  film: string,
) {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    invalid(401);
  }
  if (!record(data)) invalid(401);
  const { signature, signature_alg, manifest_sha256, ...m } = data;
  const serialized = canonical(m);
  const hash = await sha256Hex(serialized);
  if (
    signature_alg !== "HMAC-SHA256" ||
    !matches(hash, manifest_sha256) ||
    !matches(await hmacSha256Hex(secret, hash + ":" + serialized), signature) ||
    !(Math.abs(Date.now() - instant(m.created_at)) <= 300000)
  )
    invalid(401);
  if (m.tenant_id !== channelId) invalid(403);
  const base = "p/" + production + "/films/" + film;
  const qc = m.qc_verdict;
  if (
    Object.keys(m).length !== fields.length ||
    fields.some((k) => !Object.hasOwn(m, k)) ||
    m.contract !== "tngo.media-review.handoff.v1" ||
    m.production_id !== production ||
    m.film_id !== film ||
    m.r2_video_key !== base + ".mp4" ||
    m.r2_poster_key !== base + ".jpg" ||
    (m.captions_srt_key !== null && m.captions_srt_key !== base + ".captions.srt") ||
    (m.captions_vtt_key !== null && m.captions_vtt_key !== base + ".captions.vtt") ||
    typeof m.sha256 !== "string" ||
    !hex.test(m.sha256) ||
    typeof m.bytes !== "number" ||
    !Number.isSafeInteger(m.bytes) ||
    m.bytes < 16 ||
    m.bytes > 5 * 1024 ** 3 ||
    typeof m.duration !== "number" ||
    !(m.duration > 0 && m.duration <= 14400) ||
    !Number.isFinite(m.lufs) ||
    !Number.isFinite(m.true_peak_dbtp) ||
    typeof m.production_title !== "string" ||
    !m.production_title.trim() ||
    m.production_title.length > 200 ||
    typeof m.approved_by !== "string" ||
    !m.approved_by.trim() ||
    !(instant(m.approved_at) <= instant(m.created_at)) ||
    !record(qc) ||
    qc.verdict !== "pass" ||
    qc.passed !== true ||
    qc.film_sha256 !== m.sha256 ||
    typeof qc.broadcast_grade !== "number" ||
    qc.broadcast_grade < 0 ||
    qc.broadcast_grade > 10 ||
    !Array.isArray(qc.reasons) ||
    qc.reasons.length !== 0 ||
    typeof qc.policy_version !== "string" ||
    !qc.policy_version ||
    !Number.isFinite(instant(qc.checked_at)) ||
    ![m.width, m.height].every(
      (n) => n === null || (typeof n === "number" && Number.isSafeInteger(n) && n > 0),
    ) ||
    ![m.cut_name, m.shape, m.quality].every((s) => typeof s === "string") ||
    (m.cut_id !== null && typeof m.cut_id !== "string") ||
    (m.cut_rev !== null && !Number.isSafeInteger(m.cut_rev)) ||
    (m.audio_qc !== null && !record(m.audio_qc)) ||
    (m.etag !== null && typeof m.etag !== "string")
  )
    invalid();
  return {
    base,
    film,
    bytes: m.bytes,
    sha: m.sha256,
    title: m.production_title.trim(),
    etag: m.etag,
    captionKey: m.captions_vtt_key ?? m.captions_srt_key,
    hash,
    profile: { duration: m.duration, lufs: m.lufs, true_peak_dbtp: m.true_peak_dbtp },
  };
}
type ExportFilm = Awaited<ReturnType<typeof verify>>;

// This binding can call only the producer's named read entrypoint. It is not a bucket.
type Operation = "manifest" | "video" | "vtt" | "srt" | "confirm";
async function exportReader(
  service: Pick<Fetcher, "fetch">,
  secret: string,
  tenant: string,
  subject: string,
  production: string,
  film: string,
) {
  const actor = await sha256Hex(subject);
  let version = "";
  let manifestVersion: string | null = null;
  async function request(op: Operation) {
    const token = encodeURIComponent(
      JSON.stringify({
        aud: "tngo-tv",
        tenant,
        actor,
        production,
        film,
        op,
        version,
        at: Date.now(),
      }),
    );
    const mac = await hmacSha256Hex(secret, "studio-read-v1:" + token);
    const result = await service.fetch(
      new Request("https://studio.internal/export", {
        headers: { "x-export": token, "x-export-mac": mac },
        redirect: "manual",
      }),
    );
    if (result.status !== (op === "confirm" ? 204 : 200) || result.redirected)
      invalid(result.status === 403 ? 403 : 503);
    const digest = result.headers.get("x-export-version");
    if (op === "manifest") manifestVersion = digest;
    else if (digest !== version) invalid(409);
    return result;
  }
  async function text(op: "manifest" | "vtt" | "srt", limit: number) {
    const result = await request(op);
    if (!result.body) invalid();
    const reader = result.body.getReader(),
      data = new Uint8Array(limit);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        await reader.cancel();
        invalid();
      }
      data.set(value, size);
      size += value.length;
    }
    if (!size) invalid();
    const bytes = data.subarray(0, size);
    if (
      op !== "manifest" &&
      !matches(
        createHash("sha256").update(bytes).digest("hex"),
        result.headers.get("x-caption-sha256"),
      )
    )
      invalid();
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      invalid();
    }
  }
  const verified = await verify(
    await text("manifest", 24 * 1024),
    secret,
    tenant,
    production,
    film,
  );
  if (manifestVersion !== verified.hash) invalid(409);
  version = verified.hash;
  return {
    verified,
    text,
    async confirm() {
      await request("confirm");
    },
    async video(etag?: string) {
      const response = await request("video");
      const tag = response.headers.get("x-export-etag");
      const size = Number(response.headers.get("x-export-size"));
      if (!tag || !response.body || size !== verified.bytes || (etag && tag !== etag)) invalid();
      return { body: response.body, etag: tag, size };
    },
  };
}
type Reader = Awaited<ReturnType<typeof exportReader>>;

// Hash before writing. R2 checks the digest again during the conditional copy.
// A failed D1 batch can resume from this immutable, content-bound archive.
async function verifyVideo(source: Reader, film: ExportFilm) {
  const video = await source.video();
  if (!video || video.size !== film.bytes || (film.etag !== null && film.etag !== video.etag))
    invalid();
  const hash = createHash("sha256");
  const reader = video.body.getReader();
  const header = new Uint8Array(12);
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size < header.length) header.set(value.subarray(0, header.length - size), size);
    size += value.length;
    if (size > film.bytes) {
      await reader.cancel();
      invalid();
    }
    hash.update(value);
  }
  if (
    size !== film.bytes ||
    hash.digest("hex") !== film.sha ||
    new TextDecoder().decode(header.slice(4, 8)) !== "ftyp"
  )
    invalid();
  return video.etag;
}

async function retain(source: Reader, film: ExportFilm, asset: string, key: string, etag: string) {
  const size = film.bytes;
  const bucket = env.BUCKET;
  let archive = await bucket.head(key);
  if (!archive) {
    const copy = await source.video(etag);
    if (!copy || !("body" in copy) || copy.size !== size) invalid();
    // A service response can be chunked. R2 requires a known-length body.
    const stream = new FixedLengthStream(size);
    const [written] = await Promise.all([
      bucket.put(key, stream.readable, {
        onlyIf: { etagDoesNotMatch: "*" },
        sha256: film.sha,
        customMetadata: { organization: "org_tngo", asset },
        httpMetadata: { contentType: "video/mp4" },
      }),
      copy.body.pipeTo(stream.writable),
    ]);
    archive = written ?? (await bucket.head(key));
  }
  const checksum = archive?.checksums.sha256;
  if (
    !archive ||
    archive.size !== size ||
    archive.customMetadata?.organization !== "org_tngo" ||
    archive.customMetadata.asset !== asset ||
    !checksum ||
    Array.from(new Uint8Array(checksum), (n) => n.toString(16).padStart(2, "0")).join("") !==
      film.sha
  )
    invalid();
  return archive.etag;
}

async function ingest(
  source: Reader,
  channel: BrandStudioChannel,
  actor: string,
  film: ExportFilm,
  language: unknown,
) {
  const db = getD1().withSession("first-primary");
  const id = await sha256Hex("opli:" + channel.id + ":" + film.base);
  const asset = "asset_" + id,
    media = "media_" + id,
    upload = "upload_" + id;

  const caption = film.captionKey
    ? await handoffCaptions(
        await source.text(film.captionKey.endsWith(".srt") ? "srt" : "vtt", 48 * 1024),
        film.captionKey.endsWith(".srt"),
        language,
      )
    : null;
  const fingerprint = await sha256Hex(
    JSON.stringify([
      film.base,
      film.sha,
      film.title,
      film.profile,
      caption?.language,
      caption?.vttSha256,
    ]),
  );
  // Every authorization decision after streaming must hit the primary. A session's
  // subsequent reads may be served by a replica behind a concurrent withdrawal.
  const primary = () => getD1().withSession("first-primary");
  const scope = [channel.id, channel.role, actor, channel.role, actor];
  async function authorized() {
    return !!(await primary()
      .prepare(`SELECT 1 ${authority}`)
      .bind(...scope)
      .first());
  }
  async function receipt() {
    const prior = await primary()
      .prepare(
        `SELECT u.initiation_request_sha256 AS fingerprint FROM media_uploads u
 JOIN official_channel_media m ON m.id=u.target_media_id AND m.archive_asset_id=u.asset_id AND m.channel_id=u.channel_id AND m.organization_id=u.organization_id
 JOIN media_processing_jobs j ON j.asset_id=u.asset_id AND j.organization_id=u.organization_id
 WHERE u.organization_id='org_tngo' AND u.id=? AND u.channel_id=? AND u.asset_id=? AND m.id=? AND j.id=?`,
      )
      .bind(upload, channel.id, asset, media, "processing_" + asset)
      .first<{ fingerprint: string }>();
    if (prior && prior.fingerprint !== fingerprint) invalid(409);
    return !!prior;
  }
  const respond = (status: number) =>
    Response.json(
      { mediaId: media, assetId: asset, replayed: status === 200 },
      { status, headers: { "cache-control": "private, no-store" } },
    );
  if (await receipt()) {
    await source.confirm();
    if (!(await authorized())) invalid(403);
    return respond(200);
  }
  const sourceEtag = await verifyVideo(source, film);
  if (!(await authorized())) invalid(403);
  // A retry may atomically claim a previous interrupted copy. Other deliveries
  // always write distinct keys, even for two sessions of the same account.
  const retryId = "handoff_retry_" + (await sha256Hex(JSON.stringify([id, actor, fingerprint])));
  const prefix = "private/studio/" + asset + "/" + film.sha + "/";
  const retry = await db
    .prepare(
      `DELETE FROM media_assets WHERE id=? AND organization_id='org_tngo'
 AND kind='video_master' AND status='handoff_retry' AND created_by=? AND sha256=?
 AND instr(storage_key,?)=1 AND EXISTS(SELECT 1 ${authority}) RETURNING storage_key AS storageKey`,
    )
    .bind(retryId, actor, film.sha, prefix, ...scope)
    .first<{ storageKey: string }>();
  const key = retry?.storageKey ?? prefix + crypto.randomUUID() + ".mp4";
  if (!key.startsWith(prefix)) invalid(409);
  let etag: string;
  try {
    etag = await retain(source, film, asset, key, sourceEtag);
    await source.confirm();
  } catch (error) {
    await env.BUCKET.delete(key);
    if (!(await authorized())) invalid(403);
    throw error;
  }
  const now = new Date().toISOString(),
    name = film.film + ".mp4";
  // The scalar subquery returns NULL on withdrawal. The NOT NULL asset primary
  // key then aborts the entire batch before any dependent insert can run.
  const statements = [
    db
      .prepare(
        `INSERT INTO media_assets(id,organization_id,kind,status,archive_provider,video_provider,stream_access_policy,storage_key,filename,mime_type,byte_size,created_by,created_at,updated_at)
 VALUES((SELECT ? ${authority}),
 'org_tngo','video_master','archive_validated','r2_owned','mux','signed_required',?,?,'video/mp4',?,?,?,?)`,
      )
      .bind(asset, ...scope, key, name, film.bytes, actor, now, now),
    db
      .prepare(
        `INSERT INTO official_channel_media(id,organization_id,channel_id,title,description,media_kind,mime_type,source_provider,source_file_id,source_path,inclusion_status,release_status,automatic_publish,automatic_syndication,created_at,updated_at)
 VALUES(?,'org_tngo',?,?,'','video','video/mp4','tngo_portal',?,?,'included_private','draft_only',0,0,?,?)`,
      )
      .bind(media, channel.id, film.title, id, "tngo://private-ingest/" + id, now, now),
    db
      .prepare(
        `INSERT INTO media_uploads(id,organization_id,channel_id,target_media_id,asset_id,initiated_by,provider_upload_id,status,storage_key,filename,mime_type,byte_size,uploaded_bytes,rights_owner,rights_confirmed,music_rights_status,public_release_confirmed,archive_verification_status,archive_verified_at,archive_etag,integrity_manifest_sha256,idempotency_key,initiation_request_sha256,manufacturer_name,title,content_category,client_fingerprint_sha256,part_size,total_parts,expires_at,created_at,updated_at)
 VALUES(?,'org_tngo',?,?,?,?,?,'archive_validated',?,?,'video/mp4',?,?,'',0,'unconfirmed',0,'verified',?,?,?,?,?,?,?,'other',?,8388608,?,?,?,?)`,
      )
      .bind(
        upload,
        channel.id,
        media,
        asset,
        actor,
        "opli:" + id,
        key,
        name,
        film.bytes,
        film.bytes,
        now,
        etag,
        film.hash,
        "opli:" + id,
        fingerprint,
        channel.name,
        film.title,
        film.sha,
        Math.ceil(film.bytes / 8388608),
        new Date(Date.now() + 86400000).toISOString(),
        now,
        now,
      ),
    db
      .prepare(
        "UPDATE official_channel_media SET archive_asset_id=? WHERE id=? AND channel_id=? AND organization_id='org_tngo'",
      )
      .bind(asset, media, channel.id),
    db
      .prepare(
        `INSERT INTO media_processing_jobs(id,organization_id,asset_id,job_type,provider,status,input_storage_key,output_prefix,profile_json,requested_by,created_at,updated_at)
 VALUES(?,'org_tngo',?,'adaptive_package','mux','blocked_rights',?,?,?,?,?,?)`,
      )
      .bind(
        "processing_" + asset,
        asset,
        key,
        "mux/" + asset,
        JSON.stringify(film.profile),
        actor,
        now,
        now,
      ),
  ];
  if (caption)
    statements.push(
      db
        .prepare(
          `INSERT INTO studio_media_captions(media_id,organization_id,channel_id,asset_id,status,source,language,vtt,vtt_sha256,generation_key,version,updated_by,updated_at)
 VALUES(?,'org_tngo',?,?,'ready','upload',?,?,?,?,1,?,?)`,
        )
        .bind(
          media,
          channel.id,
          asset,
          caption.language,
          caption.vtt,
          caption.vttSha256,
          "captions_" + id,
          actor,
          now,
        ),
    );
  try {
    const results = await db.batch(statements);
    if (!results.every(wroteRow)) invalid(409);
  } catch (error) {
    // A lost batch acknowledgement is not evidence of rollback. Never delete
    // a committed key, including one that won on another request.
    const committed = () =>
      primary()
        .prepare(
          "SELECT storage_key AS storageKey FROM media_assets WHERE id=? AND organization_id='org_tngo'",
        )
        .bind(asset)
        .first<{ storageKey: string }>();
    const winner = await committed();
    const allowed = await authorized();
    if (winner?.storageKey !== key) {
      let retained = false;
      let approved = false;
      if (!winner && allowed) {
        try {
          await source.confirm();
          approved = true;
        } catch {
          /* Never retain after loss of approval. */
        }
      }
      if (!winner && allowed && approved) {
        // Preserve a verified copy only for an authorized interrupted delivery.
        // Claiming it on retry is single-use and cannot expose a published asset.
        const saved = await db
          .prepare(
            `INSERT INTO media_assets(id,organization_id,kind,status,archive_provider,storage_key,filename,mime_type,byte_size,sha256,created_by)
 SELECT ?,'org_tngo','video_master','handoff_retry','r2_owned',?,?,'video/mp4',?,?,?
 WHERE NOT EXISTS(SELECT 1 FROM media_assets WHERE id=?) AND EXISTS(SELECT 1 ${authority}) ON CONFLICT(id) DO NOTHING`,
          )
          .bind(retryId, key, name, film.bytes, film.sha, actor, asset, ...scope)
          .run();
        retained = wroteRow(saved);
      }
      if (!retained && (winner || (await committed())?.storageKey !== key))
        await env.BUCKET.delete(key);
    }
    if (!allowed) invalid(403);
    if (await receipt()) {
      await source.confirm();
      return respond(200);
    }
    throw error;
  }
  return respond(201);
}

export async function receiveStudioHandoff(request: Request) {
  try {
    if (request.headers.get("origin") !== new URL(request.url).origin) invalid(403);
    const identity = requireActor();
    if (identity.response) return identity.response;
    const auth = await requireBrandStudio(request);
    if (auth.response) return auth.response;
    const input = await readBoundedJson<unknown>(request, 2048);
    if (
      !record(input) ||
      Object.keys(input).some((k) => !["channelId", "manifestKey", "language"].includes(k)) ||
      typeof input.manifestKey !== "string"
    )
      invalid();
    const channel = auth.principal.channels.find((c) => c.id === input.channelId);
    if (
      !channel ||
      !["owner", "brand_editor"].includes(channel.role) ||
      channel.publishingStatus !== "active" ||
      channel.verificationStatus !== "verified"
    )
      invalid(403);
    const match = keyPattern.exec(input.manifestKey);
    if (!match) invalid();
    const bindings = env as typeof env & {
      TNGO_STUDIO_READER?: Pick<Fetcher, "fetch">;
      TNGO_STUDIO_HANDOFF_SECRET?: string;
    };
    const service = bindings.TNGO_STUDIO_READER;
    const secret = bindings.TNGO_STUDIO_HANDOFF_SECRET?.trim();
    if (!service || !env.BUCKET || !secret || secret.length < 32) invalid(503);
    const actor = actorUserId();
    const source = await exportReader(service, secret, channel.id, actor, match[1], match[2]);
    return await ingest(source, channel, actor, source.verified, input.language);
  } catch (error) {
    if (error instanceof BrandStudioInputError)
      return apiError(
        "HANDOFF_REJECTED",
        "Check the export and channel access.",
        error.status === 400 ? 422 : error.status,
      );
    logError("studio.handoff.receive", error, { request, status: 503 });
    return apiError("HANDOFF_UNAVAILABLE", "Studio handoff is unavailable.", 503);
  }
}
