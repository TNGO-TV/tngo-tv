import { retainImage, readRetainedImage } from "./retained-image";
import { getD1 } from "../../db";
import { AcademyStudioInputError } from "./academy-studio";
import { inspectChannelArtwork, artworkFilenameMatches, normalizeArtworkMimeType, safeChannelArtworkFilename } from "./channel-artwork";
import { sha256Hex } from "./crypto";
import { getMediaBucket } from "./storage";
import { apiError } from "./request";

const MAX_BYTES = 10 * 1024 * 1024;
function invalid(message: string, status = 400): never { throw new AcademyStudioInputError("ACADEMY_COVER_INVALID", message, status); }

// Bound the actual stream, including multipart overhead; Content-Length is not trusted.
export async function readCoverForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) invalid("Choose a course cover.");
  const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_BYTES + 512 * 1024) { await reader.cancel(); invalid("Cover uploads must be 10 MB or smaller.", 413); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(total); let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  try { return await new Response(body, { headers: { "content-type": request.headers.get("content-type") || "" } }).formData(); }
  catch { return invalid("Upload a cover using the course cover form."); }
}

export async function saveCourseCover(courseId: string, actor: string, accountId: string, version: number, form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > MAX_BYTES) invalid("Choose a JPG, PNG or WebP cover, up to 10 MB.");
  const altText = String(form.get("altText") || "").trim();
  const rightsOwner = String(form.get("rightsOwner") || "").trim();
  if (!altText || altText.length > 240 || !rightsOwner || rightsOwner.length > 240 || form.get("rightsConfirmed") !== "on") invalid("Describe the cover, identify its rights owner and confirm permission to use it.");
  const bytes = await file.arrayBuffer();
  const inspected = inspectChannelArtwork(new Uint8Array(bytes));
  if (!inspected || !artworkFilenameMatches(file.name, inspected) || (file.type && normalizeArtworkMimeType(file.type) !== inspected.mimeType)) invalid("The file must contain a valid JPG, PNG or WebP image matching its filename and type.");
  if (inspected.width !== 1920 || inspected.height !== 1080) invalid(`Use a landscape cover of exactly 1920 × 1080 pixels. This image is ${inspected.width} × ${inspected.height}.`);
  const db = getD1();
  const current = await db.prepare("SELECT programme_id FROM academy_courses WHERE programme_id=? AND organization_id='org_tngo' AND status='draft' AND version=?").bind(courseId, version).first();
  if (!current) invalid("The draft changed. Refresh the course before uploading.", 409);
  const assetId = `asset_course_cover_${crypto.randomUUID()}`;
  const key = `academy-covers/${assetId}.${inspected.extension}`;
  const hash = await sha256Hex(bytes);
  const now = new Date().toISOString();
  // Unique immutable object keys prevent concurrent uploads from replacing reviewed bytes.
  try { await retainImage(getMediaBucket(),{key,bytes,byteSize:file.size,sha256:hash,mimeType:inspected.mimeType,
    metadata:{organization:"org_tngo",course:courseId,asset:assetId,sha256:hash}}); }
  catch { throw new AcademyStudioInputError("ACADEMY_COVER_STORAGE_UNVERIFIED","The retained cover bytes could not be verified. No cover was attached.",503); }
  const results = await db.batch([
    db.prepare(`INSERT INTO media_assets(id,organization_id,kind,status,archive_provider,storage_key,filename,mime_type,byte_size,sha256,created_by,created_at,updated_at)
      SELECT ?,'org_tngo','image','ready','r2',?,?,?,?,?,?,?,? FROM academy_courses WHERE programme_id=? AND organization_id='org_tngo' AND status='draft' AND version=?`)
      .bind(assetId,key,safeChannelArtworkFilename(file.name,inspected.extension),inspected.mimeType,file.size,hash,actor,now,now,courseId,version),
    db.prepare(`INSERT INTO academy_course_covers(asset_id,organization_id,course_id,alt_text,rights_owner,account_user_id,created_by)
      SELECT id,organization_id,?,?,?,?,? FROM media_assets WHERE id=?`).bind(courseId,altText,rightsOwner,accountId,actor,assetId),
    db.prepare(`UPDATE academy_courses SET cover_asset_id=?,version=version+1,updated_by=?,updated_at=?,last_mutation_id=?
      WHERE programme_id=? AND organization_id='org_tngo' AND status='draft' AND version=?
      AND EXISTS (SELECT 1 FROM academy_course_covers WHERE asset_id=?)`).bind(assetId,actor,now,crypto.randomUUID(),courseId,version,assetId),
  ]);
  if (!results[2].meta.changes) {
    await getMediaBucket().delete(key);
    invalid("The draft changed. Refresh the course before uploading.",409);
  }
  return { assetId, altText, courseVersion: version + 1 };
}

export async function courseCover(courseId: string, publishedOnly = false) {
  return getD1().prepare(`SELECT a.storage_key AS storageKey,a.mime_type AS mimeType,c.alt_text AS altText,c.rights_owner AS rightsOwner,a.id AS assetId,a.byte_size AS byteSize,a.sha256 AS sha256
    FROM academy_courses course JOIN academy_course_covers c ON c.asset_id=course.cover_asset_id AND c.course_id=course.programme_id AND c.organization_id=course.organization_id
    JOIN media_assets a ON a.id=c.asset_id AND a.organization_id=c.organization_id
    WHERE course.programme_id=? AND course.organization_id='org_tngo' AND a.kind='image' AND a.status='ready' AND a.archive_provider='r2'
    AND (?=0 OR (course.status='published' AND course.published_at IS NOT NULL AND EXISTS (SELECT 1 FROM programmes p WHERE p.id=course.programme_id AND p.status='published' AND p.rights_confirmed=1)))`)
    .bind(courseId,publishedOnly ? 1 : 0).first<{storageKey:string;mimeType:string;altText:string;rightsOwner:string;assetId:string;byteSize:number;sha256:string}>();
}
export async function courseCoverResponse(courseId: string, publishedOnly = false) {
  const cover = await courseCover(courseId,publishedOnly);
  if (!cover) return apiError("COVER_NOT_FOUND","No course cover is available.",404);
  let object;
  try { object=await readRetainedImage(getMediaBucket(),{key:cover.storageKey,byteSize:cover.byteSize,sha256:cover.sha256,
    metadata:{organization:"org_tngo",course:courseId,asset:cover.assetId},allowLegacyMetadata:true}); }
  catch { return apiError("COVER_NOT_FOUND","No verified course cover is available.",404); }
  return new Response(object.bytes,{headers:{"content-type":cover.mimeType,"cache-control":"private, no-store","x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; sandbox"}});
}
