"use client";
import { useClerk, useUser } from "@clerk/react";
import { useEffect, useState } from "react";
import { billingAccountDestination } from "../../lib/auth/billing-return";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import layouts from "../figma-layouts/data/account.json";

const frames = layouts as unknown as RouteLayouts;
const LINKS: Record<string, string> = {
  "My learning": "/academy/library",
  Bunker: "/social/bunker",
  Settings: "/account/settings",
  Orders: "/account/orders",
  "Sign in": "/sign-in?return_to=%2Faccount",
};
// The phone Account frame fills its header mark with the square TNGO icon, not the wordmark.
const TNGO_ICON_FILL = "4a426435756ef511d808464429b81f4a934f2770";
type View = {
  name?: string;
  email?: string;
  signedIn: boolean;
  loaded: boolean;
  signOut?: () => void;
  error?: string;
};

function frameBindings(view: View) {
  return bindDevices(frames, (tree, set, device) => {
    const styles = frames[device]?.styles ?? [];
    for (const mark of tree.find(tree.root, "TNGO wordmark"))
      if (styles[mark.style]?.fills?.some((fill) => fill.imageHash === TNGO_ICON_FILL))
        set(mark, { image: { src: "/branding/tngo-icon.png", alt: "TNGO", fit: "contain" } });
    const card = tree
      .sections("Account")
      .find((node) =>
        tree.children(node).some((child) => child.text !== null && tree.base(child) === "Title"),
      );
    if (card && view.signedIn) {
      set(tree.textNamed(card, "Title"), { text: view.name || "TNGO member" });
      set(tree.textNamed(card, "Label"), { text: view.email ?? "" });
    }
    if (card && view.loaded && !view.signedIn)
      set(tree.textNamed(card, "Label"), { text: "Signed out" });
    for (const button of tree.find(tree.root, "Button")) {
      const label = tree.textIn(button)?.text ?? "";
      if (label === "Sign out") {
        set(button, {
          onClick: () => view.signOut?.(),
          disabled: !view.signedIn || !view.signOut,
          label: "Sign out",
        });
        if (view.error) set(tree.textIn(button), { text: view.error });
        continue;
      }
      if (label === "Sign in") {
        if (view.signedIn)
          set(button, { onClick: () => undefined, disabled: true, label: "Signed in" });
        else set(button, { href: LINKS[label], label });
        continue;
      }
      if (LINKS[label]) set(button, { href: LINKS[label], label });
    }
  });
}
/** /account (Account frames): the member's name and email, My learning, Bunker, Settings,
 * Orders, Sign in and Sign out. */
export function AccountFrame({ enabled }: { enabled: boolean }) {
  return enabled ? (
    <SessionAccountFrame />
  ) : (
    <FigmaLayoutView layouts={frames} bindings={frameBindings({ signedIn: false, loaded: true })} />
  );
}
function SessionAccountFrame() {
  const { user, isLoaded, isSignedIn } = useUser(),
    { signOut } = useClerk(),
    [error, setError] = useState("");
  useEffect(() => {
    if (isLoaded && isSignedIn) {
      const target = billingAccountDestination(window.location.search);
      if (target) window.location.replace(target);
    }
  }, [isLoaded, isSignedIn]);
  const view: View = {
    loaded: isLoaded,
    signedIn: Boolean(isLoaded && isSignedIn),
    name: user?.fullName ?? user?.firstName ?? user?.username ?? undefined,
    email: user?.primaryEmailAddress?.emailAddress,
    error,
    signOut: () =>
      void signOut({ redirectUrl: "/sign-in" }).catch(() => setError("Sign out unavailable")),
  };
  return (
    <div className="ph-mask">
      <FigmaLayoutView layouts={frames} bindings={frameBindings(view)} />
    </div>
  );
}
