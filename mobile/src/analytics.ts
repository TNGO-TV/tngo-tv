import {
  POSTHOG_US_HOST,
  dropClickText,
  flaresRollout,
  sanitizeAnalyticsProperties,
  isAnalyticsEvent,
} from "../../lib/domain/product-analytics.ts";
import { sanitizeNativeAnalyticsEvent } from "./analytics-sanitize.ts";
import PostHog from "posthog-react-native";

let client: PostHog | null = null;
let clientGeneration = 0;

/** Explicit shutdown and queue disposal on policy change, sign-out, or account deletion (03/M09, 03/M10). */
export async function shutdownAppAnalytics() {
  clientGeneration += 1;
  const active = client;
  client = null;
  if (!active) return;
  try {
    const disposable = active as PostHog & {
      optOut?: () => void;
      reset?: () => void;
      shutdown?: () => Promise<void> | void;
    };
    disposable.optOut?.();
    disposable.reset?.();
    await disposable.shutdown?.();
  } catch {
    // Ignore disposal errors from already-closed SDK instances.
  }
}

/** Loads the US project from the test site. The key is not stored in the app source. */
export async function startAppAnalytics(origin: string) {
  const startGen = ++clientGeneration;
  try {
    const response = await fetch(new URL("/api/mobile/v1/analytics", origin), {
      cache: "no-store",
    });
    if (!response.ok || startGen !== clientGeneration) return null;
    const config = (await response.json()) as {
      enabled?: boolean;
      host?: string;
      projectKey?: string;
      environment?: string;
    };
    if (
      startGen !== clientGeneration ||
      !config.enabled ||
      config.host !== POSTHOG_US_HOST ||
      !config.projectKey?.startsWith("phc_")
    ) {
      await shutdownAppAnalytics();
      return null;
    }
    const { default: PostHogClient } = await import("posthog-react-native");
    if (startGen !== clientGeneration) return null;
    const previous = client;
    if (previous) {
      const disposable = previous as PostHog & { shutdown?: () => Promise<void> | void };
      await Promise.resolve(disposable.shutdown?.()).catch(() => {});
    }
    if (startGen !== clientGeneration) return null;
    const next = new PostHogClient(config.projectKey, {
      host: POSTHOG_US_HOST,
      captureAppLifecycleEvents: false,
      enableSessionReplay: false,
      capturePushNotificationSubscriptions: false,
      sessionReplayConfig: {
        maskAllTextInputs: true,
        maskAllImages: true,
        captureLog: false,
      },
      errorTracking: {
        autocapture: {
          uncaughtExceptions: false,
          unhandledRejections: false,
          console: false,
        },
      },
      before_send: (event) => {
        const record = event as unknown as Record<string, unknown>;
        dropClickText(record);
        return sanitizeNativeAnalyticsEvent(record) as unknown as typeof event;
      },
    });
    if (startGen !== clientGeneration) {
      const disposable = next as PostHog & { shutdown?: () => Promise<void> | void };
      await Promise.resolve(disposable.shutdown?.()).catch(() => {});
      return null;
    }
    next.register({ environment: config.environment === "test" ? "test" : "live" });
    client = next;
    return client;
  } catch {
    if (startGen === clientGeneration) client = null;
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
