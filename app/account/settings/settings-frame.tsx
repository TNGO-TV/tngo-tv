"use client";
import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";
import { SettingsExtras, useAccountSettings } from "./settings-panel";
import layouts from "../../figma-layouts/data/account--settings.json";

const frames = layouts as unknown as RouteLayouts;

/** /account/settings (frames 193:766 family). Email address and Password open the account
 * manager; Email notifications and Private profile are live; Save changes and Sign out act.
 * The settings the frame has no layer for follow in its open space below. */
export function SettingsFrame({ enabled }: { enabled: boolean }) {
  return enabled ? <ConnectedSettings /> : <SettingsView settings={null} />;
}
function ConnectedSettings() {
  const settings = useAccountSettings();
  return <SettingsView settings={settings} />;
}
function SettingsView({ settings }: { settings: ReturnType<typeof useAccountSettings> | null }) {
  const { user, isLoaded, isSignedIn, data, busy, notice } = settings ?? {};
  const bindings = bindDevices(frames, (tree, set) => {
    const row = (name: string) =>
      tree
        .descendants(tree.root)
        .find((node: LayoutNode) => node.text === null && node.name === name);
    const field = (name: string) => {
      const container = row(name);
      return container ? tree.find(container, "Input")[0] : undefined;
    };
    const box = (name: string) => {
      const container = row(name);
      return container ? tree.find(container, "Checkbox")[0] : undefined;
    };
    const signedIn = settings && isLoaded && isSignedIn && user;
    set(field("Email address"), {
      element: (
        <button
          type="button"
          className="settingsFrameField"
          onClick={settings?.manageProfile}
          disabled={!signedIn}
        >
          {signedIn
            ? (user.primaryEmailAddress?.emailAddress ?? "Email address")
            : "Sign in to see your email"}
        </button>
      ),
    });
    set(field("Password"), {
      element: (
        <button
          type="button"
          className="settingsFrameField"
          onClick={settings?.manageProfile}
          disabled={!signedIn}
        >
          {signedIn ? "Change password" : "••••••••"}
        </button>
      ),
    });
    set(box("Email notifications"), {
      element: (
        <input
          type="checkbox"
          className="settingsFrameCheck"
          aria-label="Email notifications"
          checked={data?.notifications.email === true}
          disabled={!data || busy}
          onChange={(event) => {
            const on = event.target.checked;
            settings?.preferences((value) => ({
              ...value,
              notifications: { ...value.notifications, email: on },
            }));
          }}
        />
      ),
    });
    set(box("Private profile"), {
      element: (
        <input
          type="checkbox"
          className="settingsFrameCheck"
          aria-label="Private profile"
          checked={data?.privacy === "private"}
          disabled={!data || busy}
          onChange={(event) => {
            const privacy = event.target.checked ? "private" : "public";
            settings?.preferences((value) => ({ ...value, privacy }));
          }}
        />
      ),
    });
    for (const button of tree.find(tree.root, "Button")) {
      const label = tree.textIn(button)?.text;
      if (label === "Save changes")
        set(button, { onClick: () => void settings?.save(), disabled: !data || busy, label });
      if (label === "Sign out") {
        if (!signedIn) set(tree.textIn(button), { text: "Sign in" });
        set(
          button,
          signedIn
            ? { onClick: settings.signOutNow, label }
            : { href: "/sign-in?return_to=%2Faccount%2Fsettings", label: "Sign in" },
        );
      }
    }
    const space = tree.descendants(tree.root).find((node: LayoutNode) => node.name === "Space");
    if (space && signedIn)
      set(space, {
        element: (
          <section
            className="settingsFrameExtras"
            aria-label="Additional account settings"
            tabIndex={0}
          >
            <SettingsExtras settings={settings} />
          </section>
        ),
      });
    bindFooter(tree, set);
  });
  const status = !settings
    ? "Account access is unavailable."
    : notice || (isLoaded && isSignedIn && !data ? "Loading settings…" : "");
  return (
    <>
      {status ? (
        <div className="figmaExactStatus" role="status">
          {status}
          {notice && !data ? (
            <button type="button" onClick={settings?.retry}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
      <FigmaLayoutView layouts={frames} bindings={bindings} />
    </>
  );
}
