/** Anonymous product analytics. Names, emails and other personal data are dropped. */

export const POSTHOG_EU_HOST = "https://eu.i.posthog.com";

export const ANALYTICS_EVENTS = [
  "brand_page_viewed",
  "film_play_started",
  "film_watched_to_end",
  "sign_up_completed",
  "flare_viewed",
  "player_failed",
] as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];

const PROJECT_KEY = /^phc_[A-Za-z0-9]{8,200}$/;
const BLOCKED_KEY = /email|e-mail|name|phone|address|token|secret|password|authorization|cookie|clerk|user.?id|first.?name|last.?name|ip\b|distinct/i;

export type AnalyticsEnvironment = "test" | "live";

export type AnalyticsConfig =
  | { enabled: false }
  | { enabled: true; host: typeof POSTHOG_EU_HOST; projectKey: string; environment: AnalyticsEnvironment };

export function publicAnalyticsConfig(env: { POSTHOG_PROJECT_KEY?: string; TNGO_ENVIRONMENT?: string }): AnalyticsConfig {
  const key = env.POSTHOG_PROJECT_KEY?.trim() ?? "";
  if (!PROJECT_KEY.test(key)) return { enabled: false };
  return {
    enabled: true,
    host: POSTHOG_EU_HOST,
    projectKey: key,
    environment: env.TNGO_ENVIRONMENT === "test" ? "test" : "live",
  };
}

const PERSONAL_KEY = /^(?:\$)?(?:email|e-mail|name|full_name|first_name|last_name|phone|telephone|address|token|secret|password|authorization|cookie)$/i;

/** Removes personal fields from a capture payload without deleting PostHog's own bookkeeping. */
export function redactCaptureProperties(properties: Record<string, unknown>) {
  for (const key of Object.keys(properties)) {
    const value = properties[key];
    if (PERSONAL_KEY.test(key) || (typeof value === "string" && value.includes("@"))) delete properties[key];
  }
}

export function isAnalyticsEvent(value: string): value is AnalyticsEvent {
  return (ANALYTICS_EVENTS as readonly string[]).includes(value);
}

/** Keep short labels such as brand and film ids. Drop anything that could identify a person. */
export function sanitizeAnalyticsProperties(input: unknown): Record<string, string | number | boolean> {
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
