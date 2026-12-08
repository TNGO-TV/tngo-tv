"use client";
// Social's data hooks, request helper, link and loading/error state. Kept apart from the Social
// app so pages outside Social (Studio moderation) load only these and their styles.
import Link from "next/link";
import { useEffect, useState } from "react";
import type { SocialFlare, SocialProfile } from "../../lib/domain/social";
import { SOCIAL_COMMUNITY_ENABLED } from "../../lib/domain/social-features";
import { socialResponseError } from "./access-prompts";
import "./social-data.css";

export function SocialLink(props: React.ComponentProps<typeof Link>) {
  const href = typeof props.href === "string" ? props.href : "";
  if (
    !SOCIAL_COMMUNITY_ENABLED &&
    (href.startsWith("/social/comments/") || href === "/social/notifications")
  )
    return (
      <span className={props.className} aria-disabled="true">
        {props.children}
      </span>
    );
  return <Link {...props} />;
}
export async function socialApi(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/social/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  const data = (await response.json()) as {
    error?: string;
    flare: SocialFlare;
    profile: SocialProfile;
  };
  if (!response.ok) throw socialResponseError(response, data.error, "SOCIAL_UNAVAILABLE");
  return data;
}
export function useSocialData(path: string | null) {
  const [data, setData] = useState<Record<string, unknown> | null>(null),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0);
  useEffect(() => {
    if (path === null) return;
    const controller = new AbortController();
    let active = true;
    fetch("/api/social/" + path, { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        const value = (await r.json()) as Record<string, unknown>;
        if (!active) return;
        if (!r.ok) throw socialResponseError(r, value.error, "SOCIAL_UNAVAILABLE");
        setData(value);
        setError("");
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
      controller.abort();
      setData(null);
    };
  }, [path, version]);
  return { data, error, reload: () => setVersion((v) => v + 1) };
}
const MESSAGES: Record<string, string> = {
  NOT_FOUND: "This isn't available. It may have been removed or made private.",
  SOCIAL_UNAVAILABLE: "Social couldn't load. Check your connection and try again.",
  RATE_LIMITED: "That's a lot at once. Wait a moment and try again.",
};
export function DataState({
  error,
  data,
  retry,
}: {
  error: string;
  data: unknown;
  retry: () => void;
}) {
  return error ? (
    <div className="sx-state" role="alert">
      <p>
        {error === "SIGN_IN_REQUIRED"
          ? "Sign in to see this."
          : (MESSAGES[error] ?? error.replaceAll("_", " "))}
      </p>
      {error === "SIGN_IN_REQUIRED" ? (
        <SocialLink className="sx-stateBtn primary" href="/sign-in?return_to=%2Fsocial">
          Sign in
        </SocialLink>
      ) : (
        <button type="button" className="sx-stateBtn" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  ) : !data ? (
    <div className="sx-state loading" role="status" aria-label="Loading">
      <span />
      <span />
      <span />
    </div>
  ) : null;
}
