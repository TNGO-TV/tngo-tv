"use client";

import { useEffect, useState, type FormEvent } from "react";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";

const storageKey = "tngo:brand-access:invitation";
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const FORM_ID = "channel-invitation";
type AcceptedMembership = {
  channelName: string;
  channelSlug: string;
  role: "brand_admin" | "brand_editor" | "brand_viewer";
};
const roleLabels = {
  brand_admin: "Channel administrator",
  brand_editor: "Channel editor",
  brand_viewer: "Channel viewer",
} as const;

/** Channel invitation frames (/brand-access, /channel-access): the invitation code (from the
 * secure link fragment or pasted), Accept invitation, Sign in, and the Channel access result. */
export function ChannelAccessFrame({
  layouts,
  returnTo,
}: {
  layouts: RouteLayouts;
  returnTo: string;
}) {
  const [token, setToken] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [membership, setMembership] = useState<AcceptedMembership | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const fragmentToken = fragment.get("invite")?.trim() ?? "";
      if (fragmentToken) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
        if (tokenPattern.test(fragmentToken)) sessionStorage.setItem(storageKey, fragmentToken);
      }
      const stored = sessionStorage.getItem(storageKey)?.trim() ?? "";
      if (tokenPattern.test(stored)) setToken(stored);
      else sessionStorage.removeItem(storageKey);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A pasted code wins; otherwise the code saved from the secure link fragment (never rendered).
    const value = String(new FormData(event.currentTarget).get("token") ?? "").trim() || token;
    if (!tokenPattern.test(value)) {
      setMessage("Enter the full invitation code.");
      return;
    }
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch("/api/brand-studio/invitations/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: value }),
      });
      const payload = (await response.json()) as {
        message?: string;
        error?: string;
        membership?: AcceptedMembership;
      };
      if (!response.ok || !payload.membership) {
        if (new Set([404, 409, 410]).has(response.status)) {
          sessionStorage.removeItem(storageKey);
          setToken("");
        }
        throw new Error(
          response.status === 401
            ? "Sign in to accept this invitation."
            : payload.error === "INVITATION_EMAIL_MISMATCH"
              ? "Sign in with the invited email address."
              : (payload.message ?? "The invitation could not be accepted."),
        );
      }
      sessionStorage.removeItem(storageKey);
      setToken("");
      setMembership(payload.membership);
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : "The invitation could not be accepted.",
      );
    } finally {
      setWorking(false);
    }
  }

  const bindings = bindDevices(layouts, (tree, set) => {
    const card = tree.section("Channel invitation");
    if (card) {
      set(tree.find(card, "Input")[0], {
        input: { form: FORM_ID, name: "token", label: "Invitation code", autoComplete: "off" },
      });
      for (const button of tree.find(card, "Button")) {
        const label = tree.textIn(button)?.text;
        if (label === "Accept invitation")
          set(button, { submit: FORM_ID, disabled: working, label });
        if (label === "Sign in")
          set(button, { href: `/sign-in?return_to=${encodeURIComponent(returnTo)}` });
      }
    }
    const result = tree.section("Channel access");
    const detail = result && tree.children(result).filter((node) => node.text !== null)[1];
    if (detail && membership)
      set(detail, {
        links: [
          { text: `${membership.channelName} · ${roleLabels[membership.role]} · ` },
          {
            text: "Open Channel Studio",
            href: `/channel-studio?channel=${encodeURIComponent(membership.channelSlug)}`,
          },
        ],
      });
    else if (detail && message) set(detail, { text: message });
    bindFooter(tree, set);
  });

  return (
    <>
      <form id={FORM_ID} onSubmit={accept} hidden />
      {message ? (
        <div className="figmaExactStatus" role="alert">
          {message}
        </div>
      ) : null}
      <FigmaLayoutView layouts={layouts} bindings={bindings} />
    </>
  );
}
