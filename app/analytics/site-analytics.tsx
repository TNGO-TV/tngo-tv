"use client";

import { useEffect } from "react";
import { bindProductAnalytics } from "../../lib/client/product-analytics";
import { POSTHOG_EU_HOST, redactCaptureProperties, type AnalyticsConfig } from "../../lib/domain/product-analytics";

/** Starts EU PostHog only when the Worker has a project key. People stay anonymous. */
export function SiteAnalytics() {
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/v1/analytics/config", { cache: "no-store", signal: controller.signal })
      .then(async (response) => (response.ok ? await response.json() as AnalyticsConfig : { enabled: false as const }))
      .then(async (config) => {
        if (!config.enabled || config.host !== POSTHOG_EU_HOST) return;
        const posthog = (await import("posthog-js")).default;
        posthog.init(config.projectKey, {
          api_host: POSTHOG_EU_HOST,
          ui_host: "https://eu.posthog.com",
          person_profiles: "identified_only",
          capture_pageview: true,
          capture_pageleave: true,
          autocapture: true,
          disable_session_recording: false,
          capture_exceptions: { capture_unhandled_errors: true, capture_unhandled_rejections: true, capture_console_errors: false },
          session_recording: {
            maskAllInputs: true,
            maskTextSelector: ".accountCard, [data-clerk-component], .cl-rootBox, .cl-card, .cl-userButtonPopoverCard",
          },
          before_send: (event) => {
            delete event.$set;
            delete event.$set_once;
            redactCaptureProperties(event.properties);
            event.properties.environment = config.environment;
            return event;
          },
        });
        posthog.register({ environment: config.environment });
        bindProductAnalytics((event, properties) => {
          posthog.capture(event, properties);
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  return null;
}
