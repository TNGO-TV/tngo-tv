import { POSTHOG_US_HOST, dropClickText, flaresRollout, redactCaptureProperties, sanitizeAnalyticsProperties, isAnalyticsEvent } from "../../lib/domain/product-analytics.ts";
import PostHog from "posthog-react-native";

let client: PostHog | null = null;

/** Loads the US project from the test site. The key is not stored in the app source. */
export async function startAppAnalytics(origin: string) {
  try {
    const response = await fetch(new URL("/api/mobile/v1/analytics", origin), { cache: "no-store" });
    if (!response.ok) return null;
    const config = await response.json() as { enabled?: boolean; host?: string; projectKey?: string; environment?: string };
    if (!config.enabled || config.host !== POSTHOG_US_HOST || !config.projectKey?.startsWith("phc_")) return null;
    const { default: PostHogClient } = await import("posthog-react-native");
    client = new PostHogClient(config.projectKey, {
      host: POSTHOG_US_HOST,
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
        if (event.properties) {
          redactCaptureProperties(event.properties);
          dropClickText(event.properties);
        }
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

/** `null` means the flag is not set, so published Flares stay visible. `false` hides them. */
export async function flaresFlagEnabled(brandSlug?: string): Promise<boolean | null> {
  if (!client) return null;
  try {
    await client.reloadFeatureFlagsAsync();
    const reader = client as PostHog & { getFeatureFlag?: (key: string) => unknown };
    return flaresRollout((key) => reader.getFeatureFlag?.(key), brandSlug);
  } catch {
    return null;
  }
}
