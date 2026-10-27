import {
  CREATOR_ONBOARDING_LIMITS,
  normalizeCreatorOnboarding,
  validateCreatorOnboarding,
  type CreatorOnboardingInput,
  type CreatorSignupMode,
} from "../domain/creator-signup";
import { apiError } from "./request";

const BODY_LIMIT = 8 * 1024;
const FIELDS = ["channelName", "handle", "about", "website", "country", "consentConfirmed"];

export type CreatorAccount = { email: string; accountUserId: string };

/**
 * Self-serve provisioning hook. Returning null keeps self-serve on the review queue only.
 * Creating a Channel Studio workspace for a newly signed-up account is a privileged write
 * (today only the Studio owner can create workspaces, and memberships must be invitation-backed),
 * so it is not wired here. Command connects a provisioner once the owner chooses self-serve.
 */
export type SelfServeCreatorProvisioner = (input: CreatorOnboardingInput & {
  account: CreatorAccount; reference: string;
}) => Promise<{ provisioned: boolean; studioPath: string | null }>;
export function getSelfServeCreatorProvisioner(): SelfServeCreatorProvisioner | null { return null; }

/**
 * Payment hook. Stripe uses test keys only and no creator tariff is chosen, so onboarding
 * never starts checkout. lib/server/stripe-creator-subscription.ts plugs in here later.
 */
export type CreatorPlanHook = (input: { account: CreatorAccount; handle: string }) => Promise<{ checkoutPath: string | null }>;
export function getCreatorPlanHook(): CreatorPlanHook | null { return null; }

export function creatorOnboardingMessage(value: CreatorOnboardingInput, mode: CreatorSignupMode, account: CreatorAccount) {
  return [
    `Channel: ${value.channelName}`,
    `Handle: @${value.handle}`,
    `Sign-up mode: ${mode}`,
    `Account: ${account.email}`,
    ...(value.country ? [`Country: ${value.country}`] : []),
    ...(value.website ? [`Website: ${value.website}`] : []),
    "",
    value.about,
  ].join("\n").slice(0, 2000);
}

export function creatorOnboardingSubject(value: CreatorOnboardingInput, mode: CreatorSignupMode) {
  return `${mode === "self-serve" ? "Creator sign-up" : "Creator application"}: ${value.channelName} (@${value.handle})`.slice(0, 160);
}

class OnboardingError extends Error {
  code: string; status: number; fields?: Record<string, string>;
  constructor(code: string, message: string, status = 400, fields?: Record<string, string>) {
    super(message); this.code = code; this.status = status; this.fields = fields;
  }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > BODY_LIMIT)) throw new OnboardingError("CREATOR_ONBOARDING_TOO_LARGE", "Too large.", 413);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) throw new OnboardingError("CREATOR_ONBOARDING_CONTENT_TYPE", "Send JSON.", 415);
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > BODY_LIMIT) throw new OnboardingError("CREATOR_ONBOARDING_TOO_LARGE", "Too large.", 413);
  let input: unknown;
  try { input = JSON.parse(text); } catch { throw new OnboardingError("INVALID_JSON", "Send valid JSON."); }
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !FIELDS.includes(key))) {
    throw new OnboardingError("CREATOR_ONBOARDING_FIELDS_INVALID", "Use the supported fields.");
  }
  for (const [key, value] of Object.entries(input)) {
    if (key !== "consentConfirmed" && typeof value !== "string") throw new OnboardingError("CREATOR_ONBOARDING_FIELDS_INVALID", "Use text fields.");
  }
  return input as Record<string, unknown>;
}

export type CreatorOnboardingDependencies = {
  mode: CreatorSignupMode;
  account: CreatorAccount;
  available: () => Promise<boolean>;
  /** Existing Creator enquiry intake (Creator Partnerships review queue). */
  submitEnquiry: (request: Request) => Promise<Response>;
  provisioner?: SelfServeCreatorProvisioner | null;
};

/**
 * Both modes record the onboarding as a Creator enquiry for review; nothing is published.
 * Contact details stay private in the enquiry record and never reach public profile fields.
 */
export async function submitCreatorOnboarding(request: Request, deps: CreatorOnboardingDependencies) {
  try {
    if (!deps.account.email) return apiError("CREATOR_SIGN_IN_REQUIRED", "Sign in to continue.", 401);
    const key = request.headers.get("idempotency-key")?.trim() ?? "";
    if (!/^[A-Za-z0-9_.:-]{16,128}$/.test(key)) throw new OnboardingError("IDEMPOTENCY_KEY_REQUIRED", "A safe submission key is required.");
    const input = await readBody(request);
    if (input.consentConfirmed !== true) throw new OnboardingError("CREATOR_CONSENT_REQUIRED", "Confirm to continue.");
    const value = normalizeCreatorOnboarding(input);
    const errors = validateCreatorOnboarding(value);
    if (Object.keys(errors).length) throw new OnboardingError("CREATOR_ONBOARDING_INVALID", "Check the highlighted fields.", 400, errors as Record<string, string>);
    if (!await deps.available()) return apiError("CREATOR_ONBOARDING_UNAVAILABLE", "Not available right now.", 503);
    const ip = request.headers.get("cf-connecting-ip");
    const forward = new Request(request.url, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key, ...(ip ? { "cf-connecting-ip": ip } : {}) },
      body: JSON.stringify({
        intent: "creator",
        name: value.channelName,
        replyEmail: deps.account.email,
        country: value.country.slice(0, CREATOR_ONBOARDING_LIMITS.country),
        subject: creatorOnboardingSubject(value, deps.mode),
        message: creatorOnboardingMessage(value, deps.mode, deps.account),
        consentConfirmed: true,
      }),
    });
    const response = await deps.submitEnquiry(forward);
    if (!response.ok) return response;
    const body = await response.json() as { reference?: unknown };
    const reference = typeof body.reference === "string" ? body.reference : "";
    let studioPath: string | null = null;
    if (deps.mode === "self-serve" && deps.provisioner) {
      const result = await deps.provisioner({ ...value, account: deps.account, reference });
      studioPath = result.provisioned ? result.studioPath : null;
    }
    return Response.json({ accepted: true, mode: deps.mode, reference, handle: value.handle, studioPath }, { status: 201, headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if (error instanceof OnboardingError) {
      return Response.json({ error: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) }, { status: error.status, headers: { "cache-control": "no-store" } });
    }
    return apiError("CREATOR_ONBOARDING_FAILED", "Could not save. Try again.", 500);
  }
}
