/** Anonymous product analytics. Names, emails and other personal data are dropped. */

export const POSTHOG_US_HOST = "https://us.i.posthog.com";

export const ANALYTICS_EVENTS = [
  "brand_page_viewed",
  "film_play_started",
  "film_watched_to_end",
  "sign_up_completed",
  "flare_viewed",
  "player_failed",
] as const;

/** Funnels the US project can build from these events. No names or emails. */
export const ANALYTICS_FUNNELS = [
  { id: "watch", steps: ["brand_page_viewed", "film_play_started", "film_watched_to_end"] },
  { id: "sign_up", steps: ["sign_up_completed"] },
  { id: "flares", steps: ["brand_page_viewed", "flare_viewed"] },
] as const;

/** Session replay masks these account labels, including text already on the page. */
export const ACCOUNT_TEXT_MASK =
  ".invitationPage, .invitationIdentity, .ph-mask, .accountCard, .accountIdentity, .accountVisibleName, .newsletterEmail, .sx-messageWorkspace, .sx-messageDialog, .sx-chatWidget, [data-clerk-component], .cl-rootBox, .cl-card, .cl-userButtonPopoverCard";

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

function isPublicBrowsingPath(path: string) {
  if (
    [
      "/",
      "/advertise",
      "/brand-channel-guide",
      "/businesses",
      "/contact",
      "/enquire",
      "/install",
      "/instructors",
      "/live-shopping",
      "/search",
      "/shooting-sports",
      "/social",
      "/viewers",
    ].includes(path) ||
    /^\/(?:news|calendar|brands|legal|watch)(?:\/|$)/.test(path)
  )
    return true;
  if (/^\/(?:businesses|instructors)\/[^/]+$/.test(path)) return path !== "/instructors/book";
  if (/^\/live-shopping\/[^/]+$/.test(path)) return true;
  if (/^\/shop\/collections\/[^/]+$/.test(path)) return true;
  if (/^\/(?:shop|creators)(?:\/[^/]+)?$/.test(path)) {
    return ![
      "/shop/cart",
      "/shop/checkout",
      "/shop/orders",
      "/shop/cms",
      "/creators/sign-up",
      "/creators/onboarding",
    ].includes(path);
  }
  if (/^\/academy\/teach\/onboarding\/[a-z-]+$/.test(path)) return true;
  return /^\/academy(?:$|\/(?:courses|upcoming)\/|\/(?:advanced-skills|firearms-101|gunsmith|skills-and-training|sport-shooting)$)/.test(
    path,
  );
}

/** Decrypted chats are on screen here. Session replay must never run on these pages. */
export function privateConversationPage(path: string) {
  return /^\/social\/messages(?:\/|$)/.test(path);
}

export type OptionalRecordingConsent = "pending" | "granted" | "declined" | "withdrawn";

/** Shared path exclusions used identically for replay initialization, route transitions, and teardown. */
export function recordingBlockedPath(path: string): boolean {
  const clean = path.split(/[?#]/, 1)[0] || "/";
  return (
    isPublicBrowsingPath(clean) ||
    privateConversationPage(clean) ||
    /^\/(?:invite|sign-up|sign-in|legal)(?:\/|$)/.test(clean) ||
    /^\/account\/settings(?:\/|$)/.test(clean)
  );
}

/** Optional session replay stays off pending explicit separate approval, independent of age or account terms. */
export function replayAllowed(path: string, consent: OptionalRecordingConsent): boolean {
  return consent === "granted" && !recordingBlockedPath(path);
}

const PROJECT_KEY = /^phc_[A-Za-z0-9]{8,200}$/;
const BLOCKED_KEY =
  /email|e-mail|name|phone|address|token|secret|password|authorization|cookie|clerk|user.?id|first.?name|last.?name|ip\b|distinct/i;

export type AnalyticsEnvironment = "test" | "live";

export type AnalyticsConfig =
  | { enabled: false }
  | {
      enabled: true;
      host: typeof POSTHOG_US_HOST;
      projectKey: string;
      environment: AnalyticsEnvironment;
    };

export function publicAnalyticsConfig(env: { POSTHOG_PROJECT_KEY?: string }): AnalyticsConfig {
  const key = env.POSTHOG_PROJECT_KEY?.trim() ?? "";
  if (!PROJECT_KEY.test(key)) return { enabled: false };
  return {
    enabled: true,
    host: POSTHOG_US_HOST,
    projectKey: key,
    environment: "live",
  };
}

const PERSONAL_KEY =
  /^(?:\$)?(?:email|e-mail|name|full_name|first_name|last_name|phone|telephone|address|token|secret|password|authorization|cookie)$/i;

/** Removes personal fields from a capture payload without deleting PostHog's own bookkeeping. */
export function redactCaptureProperties(properties: Record<string, unknown>) {
  for (const key of Object.keys(properties)) {
    const value = properties[key];
    if (
      typeof value === "string" &&
      !PERSONAL_KEY.test(key) &&
      !value.includes("@") &&
      /\/invite(?:[?#]|$)/.test(value)
    ) {
      properties[key] = value.split(/[?#]/, 1)[0];
      continue;
    }
    if (PERSONAL_KEY.test(key) || (typeof value === "string" && value.includes("@")))
      delete properties[key];
  }
}

/** Autocapture must not keep the words a person clicked. */
export function dropClickText(properties: Record<string, unknown>) {
  delete properties.$el_text;
  delete properties.$selected_content;
  const elements = properties.$elements;
  if (!Array.isArray(elements)) return;
  for (const element of elements) {
    if (!element || typeof element !== "object") continue;
    const record = element as Record<string, unknown>;
    delete record.text;
    delete record.$el_text;
  }
}

const BRAND_SLUG = /^[a-z0-9-]{1,80}$/;

/**
 * Published Flares stay visible when the flag is absent.
 * An explicit false hides them. `flares` is global; `flares-{slug}` turns one brand on.
 */
export function flaresRollout(read: (key: string) => unknown, brandSlug?: string): boolean | null {
  const globalFlag = read("flares");
  const brandFlag =
    brandSlug && BRAND_SLUG.test(brandSlug) ? read(`flares-${brandSlug}`) : undefined;
  if (globalFlag === true || brandFlag === true) return true;
  if (globalFlag === false && brandFlag !== true) return false;
  return null;
}

export function isAnalyticsEvent(value: string): value is AnalyticsEvent {
  return (ANALYTICS_EVENTS as readonly string[]).includes(value);
}

/** Keep short labels such as brand and film ids. Drop anything that could identify a person. */
export function sanitizeAnalyticsProperties(
  input: unknown,
): Record<string, string | number | boolean> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const safe: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!/^[a-z0-9_]{1,40}$/.test(key) || BLOCKED_KEY.test(key)) continue;
    if (typeof value === "string") {
      const text = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
      if (!text || text.length > 120 || text.includes("@")) continue;
      safe[key] = text;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      safe[key] = value;
    } else if (typeof value === "boolean") {
      safe[key] = value;
    }
  }
  return safe;
}
