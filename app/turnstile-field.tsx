"use client";
import { useEffect, useRef, useState } from "react";

type Widget = {
  render(
    node: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      "response-field": false;
      appearance?: "always" | "execute" | "interaction-only";
      callback?: (token: string) => void;
      "error-callback"?: () => void;
      "timeout-callback"?: () => void;
    },
  ): string;
  getResponse(id: string): string;
  reset(id: string): void;
  remove(id: string): void;
};
type FieldWindow = Window & { turnstile?: Widget };
let loading: Promise<Widget> | undefined;
function loadWidget() {
  const host = window as FieldWindow;
  if (host.turnstile) return Promise.resolve(host.turnstile);
  if (!loading)
    loading = new Promise<Widget>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.onload = () =>
        host.turnstile ? resolve(host.turnstile) : reject(new Error("Verification unavailable."));
      script.onerror = () => {
        script.remove();
        reject(new Error("Verification unavailable."));
      };
      document.head.appendChild(script);
    }).catch((reason: unknown) => {
      loading = undefined;
      throw reason;
    });
  return loading;
}

/**
 * Runs a Turnstile check without a form: invisible unless Cloudflare needs the viewer to click,
 * in which case the challenge appears inside `node`. Resolves with the token, or null when no
 * site key is built in (the server then skips the check too).
 */
export async function runTurnstile(node: HTMLElement, action: string, signal?: AbortSignal) {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!sitekey) return null;
  const api = await loadWidget();
  return new Promise<string>((resolve, reject) => {
    let id = "";
    const finish = (error?: Error, token?: string) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", aborted);
      if (id) api.remove(id);
      if (error) reject(error);
      else resolve(token ?? "");
    };
    const aborted = () => finish(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(() => finish(new Error("Verification timed out.")), 60000);
    signal?.addEventListener("abort", aborted, { once: true });
    id = api.render(node, {
      sitekey,
      action,
      "response-field": false,
      appearance: "interaction-only",
      callback: (token) => finish(undefined, token),
      "error-callback": () => finish(new Error("Verification unavailable.")),
      "timeout-callback": () => finish(new Error("Verification timed out.")),
    });
  });
}

export function botCheckMessage(code: unknown) {
  if (code === "BOT_CHECK_REQUIRED") return "Please complete the verification and try again.";
}

export function useTurnstile() {
  const widget = useRef<{ api: Widget; id: string } | null>(null);
  return {
    widget,
    headers: () =>
      widget.current
        ? { "cf-turnstile-response": widget.current.api.getResponse(widget.current.id) }
        : ({} as Record<string, string>),
    reset: () => {
      if (widget.current) widget.current.api.reset(widget.current.id);
    },
  };
}

export function TurnstileField({
  action,
  widget,
}: {
  action: string;
  widget: ReturnType<typeof useTurnstile>["widget"];
}) {
  const node = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  useEffect(() => {
    if (!sitekey) return;
    let active = true;
    loadWidget()
      .then((api) => {
        if (active && node.current)
          widget.current = {
            api,
            id: api.render(node.current, { sitekey, action, "response-field": false }),
          };
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (widget.current) {
        widget.current.api.remove(widget.current.id);
        widget.current = null;
      }
    };
  }, [action, sitekey, widget, attempt]);
  if (!sitekey) return null;
  return (
    <>
      <div ref={node} />
      {failed && (
        <button
          type="button"
          onClick={() => {
            setFailed(false);
            setAttempt(attempt + 1);
          }}
        >
          Retry verification
        </button>
      )}
    </>
  );
}
