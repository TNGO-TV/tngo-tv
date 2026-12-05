"use client";
import { useClerk } from "@clerk/react";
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
};
// The phone Account frame fills its header mark with the square TNGO icon, not the wordmark.
const TNGO_ICON_FILL = "4a426435756ef511d808464429b81f4a934f2770";
type Member = { name: string; email: string };
type View = Member & { signOut?: () => void; error?: string };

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
    if (card) {
      set(tree.textNamed(card, "Title"), { text: view.name || "TNGO member", cmsText: Boolean(view.name) });
      set(tree.textNamed(card, "Label"), { text: view.email, cmsText: Boolean(view.email) });
    }
    for (const button of tree.find(tree.root, "Button")) {
      const caption = tree.textIn(button);
      const label = caption?.text ?? "";
      if (label === "Sign out") {
        set(button, {
          onClick: () => view.signOut?.(),
          disabled: !view.signOut,
          label: "Sign out",
        });
        if (view.error) set(caption, { text: view.error });
        continue;
      }
      // The frame's Sign in action is already done for a member.
      if (label === "Sign in") {
        set(button, { onClick: () => undefined, disabled: true, label: "Signed in" });
        set(caption, { element: <span className="accountSessionLabel">Signed in</span> });
        continue;
      }
      if (LINKS[label]) set(button, { href: LINKS[label], label });
    }
  });
}
/** /account (Account frames), for a signed-in member only (the page sends visitors to sign in):
 * their name and email, My learning, Bunker, Settings, Orders and Sign out. */
export function AccountFrame({ enabled, member }: { enabled: boolean; member: Member }) {
  return enabled ? (
    <SessionAccountFrame member={member} />
  ) : (
    <FigmaLayoutView layouts={frames} bindings={frameBindings(member)} />
  );
}
function SessionAccountFrame({ member }: { member: Member }) {
  const { signOut } = useClerk(),
    [error, setError] = useState("");
  useEffect(() => {
    const target = billingAccountDestination(window.location.search);
    if (target) window.location.replace(target);
  }, []);
  const view: View = {
    ...member,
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
