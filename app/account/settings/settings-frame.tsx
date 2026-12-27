"use client";
import { PageHead } from "../../ui/page-head";
import { SettingsExtras, useAccountSettings } from "./settings-panel";

/** /account/settings: email and password open the account manager; email notifications and
 * private profile are live; Save changes and Sign out act. The rest of the settings follow. */
export function SettingsFrame({ enabled }: { enabled: boolean }) {
  return enabled ? <ConnectedSettings /> : <SettingsView settings={null} />;
}
function ConnectedSettings() {
  const settings = useAccountSettings();
  return <SettingsView settings={settings} />;
}
function SettingsView({ settings }: { settings: ReturnType<typeof useAccountSettings> | null }) {
  const { user, isLoaded, isSignedIn, data, busy, notice, pendingBroadenConfirm } = settings ?? {};
  const signedIn = settings && isLoaded && isSignedIn && user;
  const status = !settings
    ? "Account access is unavailable."
    : notice || (isLoaded && isSignedIn && !data ? "Loading settings…" : "");
  const runAction = (action: "email" | "password") => {
    if (settings?.manageAccountAction) settings.manageAccountAction(action);
    else settings?.manageProfile();
  };
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        narrow
        crumbs={[{ label: "Account", href: "/account" }, { label: "Settings" }]}
        eyebrow="Member account"
        title="Settings"
      />
      <section className="tv-section">
        <div className="tv-container tv-container--narrow grid gap-6">
          {status ? (
            <p
              className="tv-status flex flex-wrap items-center justify-between gap-3"
              role="status"
            >
              {status}
              {notice && (!data || notice.includes("Reload")) ? (
                <button type="button" className="tv-btn-ghost" onClick={settings?.retry}>
                  {data ? "Reload settings" : "Retry"}
                </button>
              ) : null}
            </p>
          ) : null}
          <div className="tv-panel tv-form">
            <div className="tv-pair">
              <div className="tv-field">
                Email address
                <button
                  type="button"
                  className="tv-input text-left"
                  onClick={() => runAction("email")}
                  disabled={!signedIn}
                >
                  {signedIn
                    ? (user.primaryEmailAddress?.emailAddress ?? "Email address")
                    : "Sign in to see your email"}
                </button>
              </div>
              <div className="tv-field">
                Password
                <button
                  type="button"
                  className="tv-input text-left"
                  onClick={() => runAction("password")}
                  disabled={!signedIn}
                >
                  {signedIn ? "Change password" : "••••••••"}
                </button>
              </div>
            </div>
            <label className="tv-check">
              <input
                type="checkbox"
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
              <span>Email notifications</span>
            </label>
            <label className="tv-check">
              <input
                type="checkbox"
                checked={data?.privacy === "private"}
                disabled={!data || busy}
                onChange={(event) => {
                  const privacy = event.target.checked ? "private" : "public";
                  settings?.preferences((value) => ({ ...value, privacy }));
                }}
              />
              <span>Private profile</span>
            </label>
            <div className="tv-actions">
              {pendingBroadenConfirm ? (
                <button
                  type="button"
                  className="tv-btn-lime"
                  onClick={() => void settings?.save(undefined, { confirmBroadenVisibility: true })}
                  disabled={!data || busy}
                >
                  Confirm public profile
                </button>
              ) : (
                <button
                  type="button"
                  className="tv-btn-lime"
                  onClick={() => void settings?.save()}
                  disabled={!data || busy}
                >
                  Save changes
                </button>
              )}
              {signedIn ? (
                <button type="button" className="tv-btn-ghost" onClick={settings.signOutNow}>
                  Sign out
                </button>
              ) : (
                <a className="tv-btn-ghost" href="/sign-in?return_to=%2Faccount%2Fsettings">
                  Sign in
                </a>
              )}
            </div>
          </div>
          {signedIn ? (
            <section aria-label="Additional account settings">
              <SettingsExtras settings={settings} />
            </section>
          ) : null}
        </div>
      </section>
    </main>
  );
}
