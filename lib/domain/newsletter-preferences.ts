export const NEWSLETTER_CONSENT_VERSION = "tngo-newsletter-2026-10-07";
export const NEWSLETTER_SOURCE = "tngo-web";

export type NewsletterPreferenceInput = {
  preferenceScope: string;
  expectedVersion: number;
  subscribed: boolean;
  consentConfirmed: boolean;
};

export function normalizeNewsletterEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return null;
  return email;
}
