import { env } from "cloudflare:workers";
import { getD1 } from "../../db";
import {
  InstructorApplicationError,
  parseInstructorApplication,
  parseInstructorOnboarding,
  certificationFileMaxBytes,
  certificationFileMaxCount,
  certificationFileTypes,
} from "../domain/academy-instructor-application";
import { notifyAcademyLead, academyLeadRateLimit } from "./academy-d1-leads";
import { sha256Hex } from "./crypto";
import {
  vaultExecutiveContact,
  validateVaultContactInput,
  ExecutiveVaultError,
  type ExecutiveVaultEnvironment,
} from "./executive-contact-vault";

const contactTermsVersion = "2026-12-20";
const accountSubject = /^(?:clerk:user_[A-Za-z0-9]+|trigger:[A-Za-z0-9._:-]{1,180})$/;

/** Operational review fields are allowlisted; alternate contact fields are never copied. */
function requireContactFreeReview(value: unknown, field = "application"): void {
  if (Array.isArray(value)) {
    for (const item of value) requireContactFreeReview(item, field);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) requireContactFreeReview(item, key);
  } else if (typeof value === "string") {
    let text = value;
    try {
      text = decodeURIComponent(text);
    } catch {
      /* Still inspect the original text. */
    }
    // A numeric Vimeo video identifier is a media reference, not a contact field.
    // This narrow exception excludes userinfo, queries and fragments entirely.
    if (field === "sampleVideoUrl" && /^https:\/\/(?:www\.)?vimeo\.com\/[0-9]{6,12}\/?$/.test(text))
      return;
    if (
      /[^\s@]+@[^\s@]+\.[^\s@]+/.test(text) ||
      /(?:\+\d[\d\s().-]{5,}\d|\b(?:\d[ ().-]?){7,15}\b)/.test(text)
    )
      throw new InstructorApplicationError(
        field,
        "Keep contact details in the dedicated contact fields.",
      );
  }
}
export { InstructorApplicationError };
/** Reads the sign-up form (multipart or JSON) into plain fields plus certification files. */
export async function readInstructorApplicationRequest(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    const files = form
      .getAll("certificationFiles")
      .filter(
        (v): v is File =>
          typeof v === "object" && v !== null && "arrayBuffer" in v && (v as File).size > 0,
      );
    return {
      fields: {
        name: form.get("name"),
        email: form.get("email"),
        phone: form.get("phone"),
        country: form.get("country"),
        channels: form.getAll("channels"),
        experience: form.get("experience"),
        credentials: form.get("credentials"),
        certificationLinks: form.get("certificationLinks"),
        sampleVideoUrl: form.get("sampleVideoUrl"),
        socialLinks: form.get("socialLinks"),
        agreed: form.get("agreed"),
        commsTermsAccepted: ["true", "on"].includes(String(form.get("commsTermsAccepted"))),
        commsTermsVersion: form.get("commsTermsVersion"),
      } as Record<string, unknown>,
      files,
    };
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object")
    throw new InstructorApplicationError("body", "Invalid request.");
  return { fields: body, files: [] as File[] };
}

export function validateCertificationFiles(files: File[]) {
  if (files.length > certificationFileMaxCount) {
    throw new InstructorApplicationError("certificationFiles", "Too many files.");
  }
  for (const file of files) {
    if (!(certificationFileTypes as readonly string[]).includes(file.type)) {
      throw new InstructorApplicationError("certificationFiles", "Use PDF, JPG, PNG or WebP.");
    }
    if (file.size > certificationFileMaxBytes) {
      throw new InstructorApplicationError(
        "certificationFiles",
        "Each file must be 10 MB or less.",
      );
    }
  }
}

export async function createInstructorApplication(
  fields: Record<string, unknown>,
  files: File[],
  accountUserId: string | null,
) {
  if (
    typeof accountUserId !== "string" ||
    !accountSubject.test(accountUserId) ||
    accountUserId.length > 200
  )
    throw new InstructorApplicationError(
      "account",
      "Sign in before submitting an instructor application.",
    );
  const input = parseInstructorApplication(fields);
  if (fields.commsTermsAccepted !== true || fields.commsTermsVersion !== contactTermsVersion)
    throw new InstructorApplicationError(
      "commsTermsAccepted",
      "Accept the current contact-vault terms explicitly.",
    );
  const contact = {
    accountUserId,
    email: input.email,
    phoneNumber: input.phone,
    displayName: input.name,
    commsTermsAccepted: true,
    commsTermsVersion: contactTermsVersion,
    source: "web" as const,
  };
  // Validate before D1/R2 work. Missing consent never becomes implicit consent.
  validateVaultContactInput(contact);
  const review = {
    name: input.name,
    country: input.country,
    channels: input.channels,
    experience: input.experience,
    credentials: input.credentials,
    certificationLinks: input.certificationLinks,
    sampleVideoUrl: input.sampleVideoUrl,
    socialLinks: input.socialLinks,
    agreed: input.agreed,
  };
  requireContactFreeReview(review);
  validateCertificationFiles(files);
  const preparedFiles: Array<{ bytes: Uint8Array; type: string; extension: string }> = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-",
      png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71,
      jpg = bytes[0] === 255 && bytes[1] === 216,
      webp =
        new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
        new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
    const extension =
      file.type === "application/pdf" && pdf
        ? "pdf"
        : file.type === "image/png" && png
          ? "png"
          : file.type === "image/jpeg" && jpg
            ? "jpg"
            : file.type === "image/webp" && webp
              ? "webp"
              : null;
    if (!extension) throw new InstructorApplicationError("certificationFiles", "Invalid file.");
    preparedFiles.push({ bytes, type: file.type, extension });
  }
  await academyLeadRateLimit(accountUserId);
  const receipt = await vaultExecutiveContact(env as ExecutiveVaultEnvironment, contact);
  if (
    receipt.vaulted !== true ||
    receipt.termsVersion !== contactTermsVersion ||
    !Number.isFinite(Date.parse(receipt.consentedAt))
  )
    throw new ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
  const db = getD1(),
    id = `lead_${crypto.randomUUID()}`,
    leadToken = crypto.randomUUID() + crypto.randomUUID(),
    attachments: Array<{ key: string; name: string }> = [],
    stagedUploads: Array<{ id: string; key: string; name: string; contentType: string }> = [],
    expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const abandonStaged = async () => {
    if (!stagedUploads.length) return;
    try {
      await db
        .prepare(
          "UPDATE academy_application_uploads SET status='abandoned',updated_at=CURRENT_TIMESTAMP WHERE lead_id=? AND status='staged'",
        )
        .bind(id)
        .run();
    } catch {
      /* Staged rows still expire automatically via expires_at for scheduled collection. */
    }
  };

  try {
    for (const [index, file] of preparedFiles.entries()) {
      const uploadId = `upload_${crypto.randomUUID()}`,
        key = `academy/applications/${id}/${crypto.randomUUID()}`,
        fileName = `certification-${index + 1}.${file.extension}`;
      // Stage durable D1 manifest row BEFORE writing bytes to R2 so crashes never orphan objects.
      await db
        .prepare(
          "INSERT INTO academy_application_uploads(id,lead_id,account_user_id,object_key,file_name,content_type,status,expires_at) VALUES(?,?,?,?,?,?,'staged',?)",
        )
        .bind("put:" + uploadId, id, accountUserId, key, fileName, file.type, expiresAt)
        .run();
      stagedUploads.push({ id: uploadId, key, name: fileName, contentType: file.type });
      await env.BUCKET.put(key, file.bytes, { httpMetadata: { contentType: file.type } });
      // A collector may have claimed the row during put. Retire only the in-flight
      // marker, never its claim. An abandoned row cannot pass the promotion guard.
      await db
        .prepare(
          "UPDATE academy_application_uploads SET id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND object_key=? AND status IN ('staged','abandoned')",
        )
        .bind(uploadId, "put:" + uploadId, key)
        .run();
      attachments.push({ key, name: fileName });
    }
    const payload = {
      ...review,
      commsTermsVersion: receipt.termsVersion,
      consentedAt: receipt.consentedAt,
    };
    const statements = [
      db
        .prepare(
          "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind,message) VALUES(?,'org_tngo',?,?,'instructor',?)",
        )
        .bind(id, accountUserId, "", input.name),
      // No upload is staged for a file-free application. Keep that path independent
      // of the manifest schema, without falling back on any attachment error.
      preparedFiles.length === 0
        ? db
            .prepare(
              "INSERT INTO academy_instructor_applications_d1(lead_id,claim_token_hash,payload_json,attachments_json) VALUES(?,?,?,'[]')",
            )
            .bind(id, await sha256Hex(leadToken), JSON.stringify(payload))
        : db
            .prepare(
              // The NOT NULL constraint aborts the whole batch if collection won.
              `INSERT INTO academy_instructor_applications_d1(lead_id,claim_token_hash,payload_json,attachments_json)
           VALUES(?,?,?,CASE WHEN (SELECT count(*) FROM academy_application_uploads
             WHERE lead_id=? AND account_user_id=? AND status='staged')=? THEN ? END)`,
            )
            .bind(
              id,
              await sha256Hex(leadToken),
              JSON.stringify(payload),
              id,
              accountUserId,
              stagedUploads.length,
              JSON.stringify(attachments),
            ),
      ...stagedUploads.map((upload) =>
        db
          .prepare(
            "UPDATE academy_application_uploads SET status='promoted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND lead_id=? AND status='staged'",
          )
          .bind(upload.id, id),
      ),
    ];
    await db.batch(statements);
  } catch (error) {
    await abandonStaged();
    throw error;
  }
  await notifyAcademyLead(id);
  return { id, leadId: id, leadToken, status: "submitted" as const };
}

function isMissingR2Object(error: unknown): boolean {
  const status = Number((error as { status?: number } | null)?.status);
  const code = String((error as { code?: string; name?: string } | null)?.code ?? "");
  return status === 404 || code === "NoSuchKey";
}

/** Collects abandoned or expired unpromoted instructor application uploads from R2 and D1. */
export async function collectAbandonedApplicationUploads(
  db: D1Database,
  bucket: Pick<R2Bucket, "delete"> & Partial<Pick<R2Bucket, "head">>,
  at = new Date().toISOString(),
): Promise<number> {
  const rows = await db
    .prepare(
      `SELECT id, object_key FROM academy_application_uploads
       WHERE (status='abandoned' AND substr(id,1,4)<>'put:') OR (status IN ('staged','abandoned') AND expires_at<=?)
       ORDER BY expires_at ASC, id ASC LIMIT 100`,
    )
    .bind(at)
    .all<{ id: string; object_key: string }>();
  let collected = 0;
  for (const row of rows.results ?? []) {
    // Recheck after selection and reserve before touching R2. Failed deletes stay retryable.
    const claim = await db
      .prepare(
        `UPDATE academy_application_uploads SET status='abandoned',updated_at=CURRENT_TIMESTAMP
         WHERE id=? AND object_key=? AND (status='abandoned' OR (status='staged' AND expires_at<=?))`,
      )
      .bind(row.id, row.object_key, at)
      .run();
    if (!claim.meta.changes) continue;
    // A successful delete of a missing object proves nothing while a put is
    // outstanding. Keep durable authority and revisit uncertain writes fairly.
    let settled = !row.id.startsWith("put:");
    try {
      if (!settled) {
        await db
          .prepare(
            "UPDATE academy_application_uploads SET expires_at=? WHERE id=? AND status='abandoned'",
          )
          .bind(new Date(Date.parse(at) + 3600000).toISOString(), row.id)
          .run();
        settled = Boolean(await bucket.head?.(row.object_key));
      }
      await bucket.delete(row.object_key);
    } catch (error) {
      if (!isMissingR2Object(error)) continue;
    }
    if (!settled) continue;
    const removed = await db
      .prepare("DELETE FROM academy_application_uploads WHERE id=? AND status='abandoned'")
      .bind(row.id)
      .run();
    if (removed.meta.changes) collected++;
  }
  return collected;
}
export type InstructorApplicationView = {
  id: string;
  leadId: string;
  status: string;
  stageName: string;
};
export async function findInstructorApplication(input: {
  accountUserId: string;
  email: string;
  leadToken?: string | null;
}): Promise<InstructorApplicationView | null> {
  if (
    typeof input.accountUserId !== "string" ||
    !accountSubject.test(input.accountUserId) ||
    input.accountUserId.length > 200
  )
    return null;
  const row = await getD1()
    .prepare(
      "SELECT l.id,l.account_user_id,l.status,a.claim_token_hash,a.onboarding_json FROM course_leads l JOIN academy_instructor_applications_d1 a ON a.lead_id=l.id WHERE l.organization_id='org_tngo' AND l.kind='instructor' AND l.account_user_id=? ORDER BY l.created_at DESC LIMIT 1",
    )
    .bind(input.accountUserId)
    .first<{
      id: string;
      account_user_id: string | null;
      status: string;
      claim_token_hash: string;
      onboarding_json: string | null;
    }>();
  if (!row) return null;
  // Anonymous legacy submissions need an operator-reviewed subject binding.
  // Neither matching contact text nor possession of a browser claim token links accounts.
  return {
    id: row.id,
    leadId: row.id,
    status: row.onboarding_json ? "review" : "submitted",
    stageName: row.onboarding_json ? "Review" : "Submitted",
  };
}
export async function submitInstructorOnboarding(
  accountUserId: string,
  email: string,
  fields: Record<string, unknown>,
) {
  const input = parseInstructorOnboarding(fields),
    existing = await findInstructorApplication({
      accountUserId,
      email,
      leadToken: typeof fields.leadToken === "string" ? fields.leadToken : null,
    });
  if (!existing) throw new InstructorApplicationError("application", "Apply first.");
  requireContactFreeReview(input);
  await getD1()
    .prepare(
      "UPDATE academy_instructor_applications_d1 SET onboarding_json=?,updated_at=CURRENT_TIMESTAMP WHERE lead_id=?",
    )
    .bind(JSON.stringify(input), existing.id)
    .run();
  return {
    ...existing,
    status: "review" as const,
    payoutStatus: "details_received",
    stageName: "Review",
  };
}
