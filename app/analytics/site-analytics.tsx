"use client";

import { usePathname } from "next/navigation";
import { publicBrowsingPage } from "../../lib/domain/public-browsing";
import { useEffect, useRef } from "react";
import { bindProductAnalytics } from "../../lib/client/product-analytics";
import { ACCOUNT_TEXT_MASK, POSTHOG_US_HOST, dropClickText, redactCaptureProperties, type AnalyticsConfig } from "../../lib/domain/product-analytics";

/** Starts US PostHog only when the Worker has a project key. People stay anonymous. */
export function SiteAnalytics() {
  const pathname = usePathname();
  const resumeRecording = useRef(false);
  useEffect(() => {
    if (!pathname || publicBrowsingPage(pathname)) return;
    // Invitation fragments must never be captured by pageview or replay.
    if (window.location.pathname.startsWith('/invite') || window.location.pathname === '/sign-up') return;
    const controller = new AbortController();
    let stopRecording: (() => void) | undefined;
    // Analytics (and session replay) start after the page has loaded and the browser is idle, so
    // they never compete with the page itself on a phone.
    const start = () => void fetch("/api/v1/analytics/config", { cache: "no-store", signal: controller.signal })
      .then(async (response) => (response.ok ? await response.json() as AnalyticsConfig : { enabled: false as const }))
      .then(async (config) => {
        if (controller.signal.aborted || !config.enabled || config.host !== POSTHOG_US_HOST) return;
        const posthog = (await import("posthog-js")).default;
        if (controller.signal.aborted) return;
        posthog.init(config.projectKey, {
          api_host: POSTHOG_US_HOST,
          ui_host: "https://us.posthog.com",
          person_profiles: "identified_only",
          capture_pageview: true,
          capture_pageleave: true,
          // Brands acceptance requires anonymous real-visitor speed measurements.
          capture_performance: /^\/brands(?:\/|$)/.test(window.location.pathname) ? { web_vitals: true } : undefined,
          autocapture: { capture_copied_text: false },
          disable_session_recording: false,
          capture_exceptions: { capture_unhandled_errors: true, capture_unhandled_rejections: true, capture_console_errors: false },
          session_recording: {
            maskAllInputs: true,
            maskTextSelector: ACCOUNT_TEXT_MASK,
          },
          before_send: (event) => {
            if (publicBrowsingPage(window.location.pathname)) return null;
            delete event.$set;
            delete event.$set_once;
            if (event.properties) {
              redactCaptureProperties(event.properties);
              dropClickText(event.properties);
              event.properties.environment = config.environment;
            }
            return event;
          },
        });
        posthog.register({ environment: config.environment });
        if (resumeRecording.current && !posthog.has_opted_out_capturing()) posthog.startSessionRecording();
        resumeRecording.current = false;
        stopRecording = () => {
          if (publicBrowsingPage(window.location.pathname) && posthog.sessionRecordingStarted()) {
            resumeRecording.current = true;
            posthog.stopSessionRecording();
          }
        };
        bindProductAnalytics((event, properties) => {
          posthog.capture(event, properties);
        });
      })
      .catch(() => undefined);
    let idle: number | undefined, timer: number | undefined;
    const schedule = () => {
      if (controller.signal.aborted) return;
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(start, { timeout: 4000 });
      else timer = setTimeout(start, 1500) as unknown as number;
    };
    if (document.readyState === "complete") schedule(); else window.addEventListener("load", schedule, { once: true });
    return () => {
      controller.abort();
      stopRecording?.();
      bindProductAnalytics(() => {});
      window.removeEventListener("load", schedule);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [pathname]);
  return null;
}
