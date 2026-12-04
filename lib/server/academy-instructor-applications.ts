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
  const input = parseInstructorApplication(fields);
  validateCertificationFiles(files);
  await academyLeadRateLimit(input.email.toLowerCase());
  const id = `lead_${crypto.randomUUID()}`,
    leadToken = crypto.randomUUID() + crypto.randomUUID(),
    attachments: Array<{ key: string; name: string }> = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-",
      png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71,
      jpg = bytes[0] === 255 && bytes[1] === 216,
      webp =
        new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
        new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
    if (!(
      (file.type === "application/pdf" && pdf) ||
      (file.type === "image/png" && png) ||
      (file.type === "image/jpeg" && jpg) ||
      (file.type === "image/webp" && webp)
    ))
      throw new InstructorApplicationError("certificationFiles", "Invalid file.");
    const key = `academy/applications/${id}/${crypto.randomUUID()}`;
    await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: file.type } });
    attachments.push({ key, name: file.name.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 120) });
  }
  await getD1().batch([
    getD1()
      .prepare(
        "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind,message) VALUES(?,'org_tngo',?,?,'instructor',?)",
      )
      .bind(id, accountUserId, input.email.trim().toLowerCase(), input.name),
    getD1()
      .prepare(
        "INSERT INTO academy_instructor_applications_d1(lead_id,claim_token_hash,payload_json,attachments_json) VALUES(?,?,?,?)",
      )
      .bind(id, await sha256Hex(leadToken), JSON.stringify(input), JSON.stringify(attachments)),
  ]);
  await notifyAcademyLead(id);
  return { id, leadId: id, leadToken, status: "submitted" as const };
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
  const row = await getD1()
    .prepare(
      "SELECT l.id,l.account_user_id,l.email,l.status,a.claim_token_hash,a.onboarding_json FROM course_leads l JOIN academy_instructor_applications_d1 a ON a.lead_id=l.id WHERE l.organization_id='org_tngo' AND l.kind='instructor' AND (l.account_user_id=? OR (l.account_user_id IS NULL AND l.email=?)) ORDER BY l.created_at DESC LIMIT 1",
    )
    .bind(input.accountUserId, input.email.trim().toLowerCase())
    .first<{
      id: string;
      account_user_id: string | null;
      email: string;
      status: string;
      claim_token_hash: string;
      onboarding_json: string | null;
    }>();
  if (!row) return null;
  if (row.account_user_id === null) {
    if (!input.leadToken || (await sha256Hex(input.leadToken)) !== row.claim_token_hash)
      return null;
    await getD1()
      .prepare(
        "UPDATE course_leads SET account_user_id=? WHERE id=? AND account_user_id IS NULL AND email=?",
      )
      .bind(input.accountUserId, row.id, input.email.trim().toLowerCase())
      .run();
  }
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
