/**
 * Creator sign-up mode. One switch, read from the CREATOR_SIGNUP_MODE environment value.
 * - "apply" (default, current behaviour): the creator applies; the team reviews and invites
 *   the account into Channel Studio through the existing invitation flow.
 * - "self-serve": the creator completes onboarding and the channel is provisioned through
 *   the self-serve provisioning hook (see lib/server/creator-onboarding.ts).
 * Nothing is published in either mode; public pages show only reviewed, allowlisted fields.
 */
export type CreatorSignupMode = "self-serve" | "apply";
export const CREATOR_SIGNUP_MODES: readonly CreatorSignupMode[] = Object.freeze(["apply", "self-serve"]);
export const DEFAULT_CREATOR_SIGNUP_MODE: CreatorSignupMode = "apply";

export function creatorSignupMode(value: unknown): CreatorSignupMode {
  return typeof value === "string" && value.trim().toLowerCase() === "self-serve" ? "self-serve" : DEFAULT_CREATOR_SIGNUP_MODE;
}

export const CREATOR_SIGN_UP_PATH = "/creators/sign-up";
export const CREATOR_ONBOARDING_PATH = "/creators/onboarding";

export const CREATOR_ONBOARDING_STEPS = Object.freeze(["channel", "about", "review"] as const);
export type CreatorOnboardingStep = (typeof CREATOR_ONBOARDING_STEPS)[number];
export function creatorOnboardingStep(value: unknown): CreatorOnboardingStep {
  return CREATOR_ONBOARDING_STEPS.find(step => step === value) ?? "channel";
}

export const CREATOR_ONBOARDING_LIMITS = Object.freeze({ channelName: 100, handle: 60, about: 600, website: 300, country: 100 });
export const RESERVED_CREATOR_HANDLES: readonly string[] = Object.freeze(["example", "sign-up", "onboarding", "join", "apply", "studio", "tngo", "admin"]);

export type CreatorOnboardingInput = { channelName: string; handle: string; about: string; website: string; country: string };
export type CreatorOnboardingErrors = Partial<Record<keyof CreatorOnboardingInput, string>>;

function clean(value: unknown, max: number) {
  return typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Same slug rules as Channel Studio workspace creation. */
export function normalizeCreatorHandle(value: unknown) {
  return typeof value === "string"
    ? value.trim().toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, CREATOR_ONBOARDING_LIMITS.handle)
    : "";
}

export function normalizeCreatorOnboarding(input: Record<string, unknown>): CreatorOnboardingInput {
  const channelName = clean(input.channelName, CREATOR_ONBOARDING_LIMITS.channelName);
  return {
    channelName,
    handle: normalizeCreatorHandle(input.handle || channelName),
    about: clean(input.about, CREATOR_ONBOARDING_LIMITS.about),
    website: clean(input.website, CREATOR_ONBOARDING_LIMITS.website),
    country: clean(input.country, CREATOR_ONBOARDING_LIMITS.country),
  };
}

export function validateCreatorOnboarding(value: CreatorOnboardingInput, step: CreatorOnboardingStep | "all" = "all"): CreatorOnboardingErrors {
  const errors: CreatorOnboardingErrors = {};
  if (step === "channel" || step === "all") {
    if (value.channelName.length < 2) errors.channelName = "Enter a channel name.";
    if (value.handle.length < 2 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.handle)) errors.handle = "Enter a handle.";
    else if (RESERVED_CREATOR_HANDLES.includes(value.handle)) errors.handle = "Choose another handle.";
  }
  if (step === "about" || step === "all") {
    if (value.about.length < 10) errors.about = "Add a short introduction.";
    if (value.website) {
      try {
        const url = new URL(value.website);
        if (url.protocol !== "https:" && url.protocol !== "http:") errors.website = "Enter a full web address.";
      } catch { errors.website = "Enter a full web address."; }
    }
  }
  return errors;
}
