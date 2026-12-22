"use client";

import { usePathname } from "next/navigation";
import { publicBrowsingPage } from "../../lib/domain/public-browsing";
import { useEffect, useRef } from "react";
import { bindProductAnalytics } from "../../lib/client/product-analytics";
import {
  ACCOUNT_TEXT_MASK,
  POSTHOG_US_HOST,
  dropClickText,
  privateConversationPage,
  redactCaptureProperties,
  type AnalyticsConfig,
} from "../../lib/domain/product-analytics";

/** Session replay is off on public pages, and always off where private chats are shown. */
function recordingBlocked(path: string) {
  return publicBrowsingPage(path) || privateConversationPage(path);
}

/** Starts US PostHog only when the Worker has a project key. People stay anonymous. */
export function SiteAnalytics() {
  const pathname = usePathname();
  const resumeRecording = useRef(false);
  useEffect(() => {
    if (!pathname) return;
    // Invitation fragments must never be captured by pageview or replay.
    if (window.location.pathname.startsWith("/invite") || window.location.pathname === "/sign-up")
      return;
    const controller = new AbortController();
    let stopRecording: (() => void) | undefined;
    // Analytics (and session replay) start after the page has loaded and the browser is idle, so
    // they never compete with the page itself on a phone.
    const start = () =>
      void fetch("/api/v1/analytics/config", { cache: "no-store", signal: controller.signal })
        .then(async (response) =>
          response.ok ? ((await response.json()) as AnalyticsConfig) : { enabled: false as const },
        )
        .then(async (config) => {
          if (controller.signal.aborted || !config.enabled || config.host !== POSTHOG_US_HOST)
            return;
          const posthog = (await import("posthog-js")).default;
          if (controller.signal.aborted) return;
          posthog.init(config.projectKey, {
            api_host: POSTHOG_US_HOST,
            ui_host: "https://us.posthog.com",
            person_profiles: "never",
            persistence: "memory",
            ip: false,
            capture_pageview: true,
            capture_pageleave: true,
            // Brands acceptance requires anonymous real-visitor speed measurements.
            capture_performance: publicBrowsingPage(window.location.pathname)
              ? { web_vitals: true }
              : undefined,
            autocapture: { capture_copied_text: false },
            disable_session_recording: recordingBlocked(window.location.pathname),
            capture_exceptions: {
              capture_unhandled_errors: true,
              capture_unhandled_rejections: true,
              capture_console_errors: false,
            },
            session_recording: {
              maskAllInputs: true,
              maskTextSelector: ACCOUNT_TEXT_MASK,
            },
            before_send: (event) => {
              if (publicBrowsingPage(window.location.pathname) && event.event !== "$web_vitals")
                return null;
              if (event.properties) {
                for (const [key, value] of Object.entries(event.properties)) {
                  if (
                    publicBrowsingPage(window.location.pathname) &&
                    /element|target|attribution/i.test(key)
                  ) {
                    delete event.properties[key];
                    continue;
                  }
                  if (/url|referrer|pathname/i.test(key) && typeof value === "string") {
                    try {
                      const safe = new URL(value, window.location.origin);
                      event.properties[key] = safe.origin + safe.pathname;
                    } catch {
                      delete event.properties[key];
                    }
                  }
                }
                delete event.properties.$ip;
              }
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
          if (
            resumeRecording.current &&
            !recordingBlocked(window.location.pathname) &&
            !posthog.has_opted_out_capturing()
          )
            posthog.startSessionRecording();
          resumeRecording.current = false;
          stopRecording = () => {
            if (recordingBlocked(window.location.pathname) && posthog.sessionRecordingStarted()) {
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
      if (typeof window.requestIdleCallback === "function")
        idle = window.requestIdleCallback(start, { timeout: 4000 });
      else timer = setTimeout(start, 1500) as unknown as number;
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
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
