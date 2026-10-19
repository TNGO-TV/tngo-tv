import { getD1 } from "../../db";
import { createInstructorCrmLead, odooTestCopyConfigured } from "./academy-odoo";
import { getMediaBucket } from "./storage";
import {
  certificationFileMaxBytes,
  certificationFileMaxCount,
  certificationFileTypes,
  InstructorApplicationError,
  parseInstructorApplication,
  parseInstructorOnboarding,
  type InstructorApplicationInput,
  type InstructorOnboardingInput,
} from "../domain/academy-instructor-application";

export { InstructorApplicationError };

type StoredFile = { key: string; name: string; type: string; size: number };

function newApplicationId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return "iapp_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fileName(name: string) {
  return name.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 120) || "file";
}

/** Reads the sign-up form (multipart or JSON) into plain fields plus certification files. */
export async function readInstructorApplicationRequest(request: Request) {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("multipart/form-data")) {
    const form = await request.formData();
    const files = form.getAll("certificationFiles").filter((v): v is File => typeof v === "object" && v !== null && "arrayBuffer" in v && (v as File).size > 0);
    return {
      fields: {
        name: form.get("name"), email: form.get("email"), phone: form.get("phone"), country: form.get("country"),
        channels: form.getAll("channels"), experience: form.get("experience"), credentials: form.get("credentials"),
        certificationLinks: form.get("certificationLinks"), sampleVideoUrl: form.get("sampleVideoUrl"),
        socialLinks: form.get("socialLinks"), agreed: form.get("agreed"),
      } as Record<string, unknown>,
      files,
    };
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") throw new InstructorApplicationError("body", "Invalid request.");
  return { fields: body, files: [] as File[] };
}

export function validateCertificationFiles(files: File[]) {
  if (files.length > certificationFileMaxCount) throw new InstructorApplicationError("certificationFiles", "Too many files.");
  for (const file of files) {
    if (!(certificationFileTypes as readonly string[]).includes(file.type)) throw new InstructorApplicationError("certificationFiles", "Use PDF, JPG, PNG or WebP.");
    if (file.size > certificationFileMaxBytes) throw new InstructorApplicationError("certificationFiles", "Each file must be 10 MB or less.");
  }
}

export async function createInstructorApplication(
  fields: Record<string, unknown>,
  files: File[],
  accountUserId: string | null,
  now = new Date().toISOString(),
) {
  const input: InstructorApplicationInput = parseInstructorApplication(fields);
  validateCertificationFiles(files);
  const id = newApplicationId();
  const stored: StoredFile[] = [];
  if (files.length) {
    const bucket = getMediaBucket();
    for (const [index, file] of files.entries()) {
      const key = `academy/instructor-applications/${id}/certification-${index + 1}-${fileName(file.name)}`;
      await bucket.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } });
      stored.push({ key, name: fileName(file.name), type: file.type, size: file.size });
    }
  }
  await getD1().prepare(`INSERT INTO academy_instructor_applications
    (id, status, name, email, phone, country, channels_json, experience, credentials, certification_links_json,
     certification_files_json, sample_video_url, social_links_json, agreed_at, account_user_id, submitted_at, updated_at)
    VALUES (?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, input.name, input.email, input.phone, input.country, JSON.stringify(input.channels), input.experience,
      input.credentials, JSON.stringify(input.certificationLinks), JSON.stringify(stored), input.sampleVideoUrl,
      JSON.stringify(input.socialLinks), now, accountUserId, now, now)
    .run();
  let crmLeadId: number | null = null;
  if (odooTestCopyConfigured()) {
    try {
      const lead = await createInstructorCrmLead({
        name: input.name,
        email: input.email,
        phone: input.phone,
        country: input.country,
        channels: input.channels,
        experience: input.experience,
        credentials: input.credentials,
        sampleVideoUrl: input.sampleVideoUrl,
        socialLinks: input.socialLinks.join("\n"),
        certificationLinks: input.certificationLinks,
      });
      crmLeadId = lead.leadId;
    } catch {
      /* D1 row kept; CRM write is best-effort when the test copy is up */
    }
  }
  return { id, status: "submitted" as const, crmLeadId };
}

type ApplicationRow = { id: string; status: string; name: string; channelsJson: string; onboardingJson: string | null };

/** The signed-in instructor's latest application, matched by account or verified email. */
export async function findInstructorApplication(accountUserId: string, email: string) {
  return getD1().prepare(`SELECT id, status, name, channels_json AS channelsJson, onboarding_json AS onboardingJson
      FROM academy_instructor_applications
      WHERE account_user_id = ? OR (account_user_id IS NULL AND email = ?)
      ORDER BY submitted_at DESC LIMIT 1`)
    .bind(accountUserId, email.toLowerCase())
    .first<ApplicationRow>();
}

/** Saves the onboarding steps and moves the application to review. Payouts stay a Stripe test-mode stub. */
export async function submitInstructorOnboarding(
  accountUserId: string,
  email: string,
  fields: Record<string, unknown>,
  now = new Date().toISOString(),
) {
  const input: InstructorOnboardingInput = parseInstructorOnboarding(fields);
  const existing = await findInstructorApplication(accountUserId, email);
  if (!existing) throw new InstructorApplicationError("application", "Apply first.");
  const payoutStatus = input.payoutCountry && input.payoutAccountHolder ? "test_pending" : "not_started";
  await getD1().prepare(`UPDATE academy_instructor_applications
      SET status = 'review', account_user_id = ?, onboarding_json = ?, payout_status = ?, updated_at = ?
      WHERE id = ?`)
    .bind(accountUserId, JSON.stringify(input), payoutStatus, now, existing.id)
    .run();
  return { id: existing.id, status: "review" as const, payoutStatus };
}
