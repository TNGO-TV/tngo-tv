import { env } from "cloudflare:workers";
import {
  InstructorApplicationError,
  parseInstructorApplication,
  parseInstructorOnboarding,
  certificationFileMaxBytes,
  certificationFileMaxCount,
  certificationFileTypes,
  type InstructorApplicationInput,
  type InstructorOnboardingInput,
} from "../domain/academy-instructor-application";
import {
  createInstructorCrmLead,
  findInstructorLeadByEmail,
  findInstructorLeadById,
  odooTestCopyConfigured,
  OdooTestCopyError,
  updateInstructorCrmOnboarding,
} from "./odoo";

export { InstructorApplicationError };

const encoder = new TextEncoder();

function bytesToBase64Url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const b of arr) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function leadTokenSecret(): Promise<CryptoKey> {
  const raw =
    env.ACADEMY_INSTRUCTOR_LEAD_TOKEN_SECRET?.trim() ||
    env.ODOO_TEST_COPY_API_KEY?.trim() ||
    "";
  if (!raw) {
    throw new InstructorApplicationError("odoo", "Instructor applications are temporarily unavailable.");
  }
  const material = encoder.encode(`tngo-instructor-lead-v1:${raw}`);
  const digest = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", digest, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** Opaque token for onboarding — lead id + expiry, no PII. */
export async function signInstructorLeadToken(leadId: number, ttlSeconds = 60 * 60 * 24 * 30): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${leadId}.${exp}`;
  const key = await leadTokenSecret();
  const sig = bytesToBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  return `${payload}.${sig}`;
}

export async function verifyInstructorLeadToken(token: string): Promise<number | null> {
  const parts = token.trim().split(".");
  if (parts.length !== 3) return null;
  const [leadRaw, expRaw, sig] = parts;
  const leadId = Number(leadRaw);
  const exp = Number(expRaw);
  if (!Number.isInteger(leadId) || leadId <= 0 || !Number.isFinite(exp)) return null;
  if (exp < Math.floor(Date.now() / 1000)) return null;
  const key = await leadTokenSecret();
  const payload = `${leadId}.${exp}`;
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
  let provided: Uint8Array;
  try {
    provided = base64UrlToBytes(sig);
  } catch {
    return null;
  }
  if (provided.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected[i]! ^ provided[i]!;
  return diff === 0 ? leadId : null;
}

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
  if (!body || typeof body !== "object") throw new InstructorApplicationError("body", "Invalid request.");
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
      throw new InstructorApplicationError("certificationFiles", "Each file must be 10 MB or less.");
    }
  }
}

/**
 * Teach on TNGO sign-up — Odoo CRM only (Instructors pipeline).
 * No D1 / local PII. Fails hard if the Odoo test copy is unavailable.
 */
export async function createInstructorApplication(
  fields: Record<string, unknown>,
  files: File[],
  accountUserId: string | null,
) {
  if (!odooTestCopyConfigured()) {
    throw new InstructorApplicationError("odoo", "Instructor applications are temporarily unavailable.");
  }
  const input: InstructorApplicationInput = parseInstructorApplication(fields);
  validateCertificationFiles(files);

  let lead;
  try {
    lead = await createInstructorCrmLead({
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
      certificationFileNames: files.map((f) => f.name.replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 120) || "file"),
      clerkUserId: accountUserId,
    });
  } catch (error) {
    if (error instanceof OdooTestCopyError || error instanceof InstructorApplicationError) throw error;
    throw new InstructorApplicationError("odoo", "Instructor applications are temporarily unavailable.");
  }

  const leadToken = await signInstructorLeadToken(lead.leadId);
  return {
    id: `odoo_lead_${lead.leadId}`,
    leadId: lead.leadId,
    leadToken,
    status: "submitted" as const,
  };
}

export type InstructorApplicationView = {
  id: string;
  leadId: number;
  status: string;
  stageName: string;
};

/** Resolve the instructor's CRM lead via signed token and/or signed-in email — never from D1. */
export async function findInstructorApplication(input: {
  accountUserId: string;
  email: string;
  leadToken?: string | null;
}): Promise<InstructorApplicationView | null> {
  if (!odooTestCopyConfigured()) {
    throw new InstructorApplicationError("odoo", "Instructor applications are temporarily unavailable.");
  }
  let lead = null;
  if (input.leadToken) {
    const leadId = await verifyInstructorLeadToken(input.leadToken);
    if (leadId) lead = await findInstructorLeadById(leadId);
  }
  if (!lead && input.email) {
    lead = await findInstructorLeadByEmail(input.email);
  }
  if (!lead) return null;
  const status = /fit review/i.test(lead.stageName) || /proposal|agreement|won/i.test(lead.stageName)
    ? "review"
    : "submitted";
  return {
    id: `odoo_lead_${lead.leadId}`,
    leadId: lead.leadId,
    status,
    stageName: lead.stageName,
  };
}

/** Onboarding updates the Odoo Instructors lead only. */
export async function submitInstructorOnboarding(
  accountUserId: string,
  email: string,
  fields: Record<string, unknown>,
) {
  if (!odooTestCopyConfigured()) {
    throw new InstructorApplicationError("odoo", "Instructor applications are temporarily unavailable.");
  }
  const input: InstructorOnboardingInput = parseInstructorOnboarding(fields);
  const token = typeof fields.leadToken === "string" ? fields.leadToken : null;
  const existing = await findInstructorApplication({ accountUserId, email, leadToken: token });
  if (!existing) throw new InstructorApplicationError("application", "Apply first.");

  try {
    const updated = await updateInstructorCrmOnboarding(existing.leadId, {
      displayName: input.displayName,
      bio: input.bio,
      location: input.location,
      channel: input.channel,
      courseTitle: input.courseTitle,
      courseOutline: input.courseOutline,
      modules: input.modules,
      payoutCountry: input.payoutCountry,
      payoutAccountHolder: input.payoutAccountHolder,
      accountUserId,
    });
    return {
      id: `odoo_lead_${updated.leadId}`,
      leadId: updated.leadId,
      status: "review" as const,
      payoutStatus: updated.payoutStatus,
      stageName: updated.stageName,
    };
  } catch (error) {
    if (error instanceof OdooTestCopyError || error instanceof InstructorApplicationError) throw error;
    throw new InstructorApplicationError("odoo", "Instructor applications are temporarily unavailable.");
  }
}
