import { POSTHOG_EU_HOST, redactCaptureProperties, sanitizeAnalyticsProperties, isAnalyticsEvent } from "../../lib/domain/product-analytics.ts";
import PostHog from "posthog-react-native";

const BRAND_SLUG = /^[a-z0-9-]{1,80}$/;

let client: PostHog | null = null;

/** Loads the EU project from the test site. The key is not stored in the app source. */
export async function startAppAnalytics(origin: string) {
  try {
    const response = await fetch(new URL("/api/mobile/v1/analytics", origin), { cache: "no-store" });
    if (!response.ok) return null;
    const config = await response.json() as { enabled?: boolean; host?: string; projectKey?: string; environment?: string };
    if (!config.enabled || config.host !== POSTHOG_EU_HOST || !config.projectKey?.startsWith("phc_")) return null;
    const { default: PostHogClient } = await import("posthog-react-native");
    client = new PostHogClient(config.projectKey, {
      host: POSTHOG_EU_HOST,
      captureAppLifecycleEvents: true,
      enableSessionReplay: true,
      capturePushNotificationSubscriptions: false,
      sessionReplayConfig: {
        maskAllTextInputs: true,
        maskAllImages: false,
        captureLog: false,
      },
      errorTracking: {
        autocapture: {
          uncaughtExceptions: true,
          unhandledRejections: true,
          console: false,
        },
      },
      before_send: (event) => {
        delete event.$set;
        delete event.$set_once;
        if (event.properties) redactCaptureProperties(event.properties);
        return event;
      },
    });
    client.register({ environment: config.environment === "test" ? "test" : "live" });
    return client;
  } catch {
    client = null;
    return null;
  }
}

export function captureAppEvent(event: string, properties?: unknown) {
  if (!client || !isAnalyticsEvent(event)) return;
  client.capture(event, sanitizeAnalyticsProperties(properties));
}

/** Global `flares` turns the row on everywhere. `flares-brand-slug` turns it on for one brand. */
export async function flaresFlagEnabled(brandSlug?: string) {
  if (!client) return false;
  try {
    await client.reloadFeatureFlagsAsync();
    if (client.isFeatureEnabled("flares") === true) return true;
    if (!brandSlug || !BRAND_SLUG.test(brandSlug)) return false;
    return client.isFeatureEnabled(`flares-${brandSlug}`) === true;
  } catch {
    return false;
  }
}
