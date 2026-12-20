"use client";
import { accountSubjectScope } from "../../../lib/domain/account-scope";
import { clearAccountBrowserE2eeData } from "../../../lib/client/account-e2ee-cleanup";
import { AccountSessions } from "./account-sessions";
import { useTrigger, useUser } from "../trigger-session";
import { useEffect, useRef, useState, type FormEvent } from "react";
import "../../invite/invite.css";
import "./settings.css";
type Preferences = {
  scope: string;
  privacy: string;
  comments: string;
  notifications: Record<string, boolean>;
  blocks: { id: string; name: string }[];
};
type Profile = { name: string; bio: string };
type Snapshot = {
  userId: string;
  preferences: Preferences;
  saved: Preferences;
  profile: Profile | null;
  bio: string;
  savedBio: string;
  socialAvailable: boolean;
};
type Operation = { userId: string; id: string };
const notificationLabels = [
  ["follow", "Follows"],
  ["comment", "Comments"],
  ["reply", "Replies"],
  ["hit", "Hits"],
  ["flip", "Flips"],
  ["email", "Email notifications"],
  ["upload", "Upload published"],
  ["course", "Course receipt"],
] as const;
function Choices({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange?: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="settingsChoice" disabled={disabled}>
      <legend>{label}</legend>
      <div>
        {options.map(([key, text]) => (
          <button
            data-tv-focus=""
            type="button"
            aria-pressed={value === key}
            key={key}
            onClick={() => onChange?.(key)}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
/** Account settings state and actions (preferences, profile bio, blocks, deletion). */
export function useAccountSettings() {
  const { user, isLoaded, isSignedIn } = useUser(),
    { openUserProfile, signOut } = useTrigger();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [notice, setNotice] = useState<{ userId: string; text: string } | null>(null),
    [operation, setOperation] = useState<Operation | null>(null),
    [confirmation, setConfirmation] = useState<{ userId: string; value: string } | null>(null),
    [showBlocks, setShowBlocks] = useState(false),
    [refresh, setRefresh] = useState(0);
  const deletionDialog = useRef<HTMLDialogElement>(null),
    userId = user?.id ?? "",
    current = snapshot?.userId === userId ? snapshot : null,
    data = current?.preferences ?? null,
    busy = operation?.userId === userId,
    confirm = confirmation?.userId === userId ? confirmation.value : "";
  useEffect(() => {
    if (!isSignedIn || !userId) return;
    const controller = new AbortController(),
      dialog = deletionDialog.current;
    const preferences = fetch("/api/account/preferences", {
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw Error("Settings unavailable.");
      return response.json() as Promise<Preferences>;
    });
    const profile = fetch("/api/social/me", { cache: "no-store", signal: controller.signal }).then(
      async (response) => {
        if (!response.ok) throw Error("Profile unavailable.");
        return response.json() as Promise<{ profile: Profile | null }>;
      },
    );
    void Promise.allSettled([preferences, profile])
      .then(async ([prefs, social]) => {
        if (controller.signal.aborted) return;
        if (prefs.status === "rejected") {
          setNotice({ userId, text: "Settings unavailable." });
          return;
        }
        if (prefs.value.scope !== (await accountSubjectScope(userId))) {
          setNotice({ userId, text: "Reload your account." });
          return;
        }
        if (controller.signal.aborted) return;
        const account = social.status === "fulfilled" ? social.value.profile : null,
          bio = account?.bio ?? "";
        setSnapshot({
          userId,
          preferences: prefs.value,
          saved: prefs.value,
          profile: account,
          bio,
          savedBio: bio,
          socialAvailable: social.status === "fulfilled",
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setNotice({ userId, text: "Settings unavailable." });
      });
    return () => {
      controller.abort();
      dialog?.close();
    };
  }, [isSignedIn, userId, refresh]);
  function preferences(change: (value: Preferences) => Preferences) {
    setSnapshot((value) =>
      value?.userId === userId ? { ...value, preferences: change(value.preferences) } : value,
    );
  }
  function manageProfile() {
    try {
      openUserProfile();
    } catch {
      setNotice({ userId, text: "Profile settings unavailable." });
    }
  }
  function begin() {
    const token = { userId, id: crypto.randomUUID() };
    setOperation(token);
    setNotice(null);
    return token;
  }
  function finish(token: Operation) {
    setOperation((value) => (value === token ? null : value));
  }
  function headers() {
    return { "content-type": "application/json", "x-tngo-account-scope": data?.scope ?? "" };
  }
  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!current || !data || busy) return;
    const token = begin();
    try {
      const response = await fetch("/api/account/preferences", {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify(data),
      });
      if (!response.ok)
        throw Error(response.status === 409 ? "Reload your account." : "Settings unavailable.");
      let profile = current.profile;
      const name = user?.fullName ?? user?.username ?? profile?.name ?? "";
      if (
        current.socialAvailable &&
        (current.bio !== current.savedBio || (profile && name !== profile.name))
      ) {
        if (!name.trim()) throw Error("Add your name first.");
        const saved = await fetch("/api/account/profile", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ name, bio: current.bio }),
        });
        if (!saved.ok) throw Error("Profile update unavailable.");
        profile = ((await saved.json()) as { profile: Profile }).profile;
      }
      setSnapshot((value) =>
        value?.userId === token.userId
          ? { ...value, saved: data, savedBio: current.bio, profile }
          : value,
      );
      setNotice({ userId: token.userId, text: "Changes saved." });
    } catch (error) {
      setNotice({
        userId: token.userId,
        text: error instanceof Error ? error.message : "Settings unavailable.",
      });
    } finally {
      finish(token);
    }
  }
  async function unblock(id: string) {
    if (!data || busy) return;
    const token = begin();
    try {
      const response = await fetch("/api/account/preferences", {
        method: "PATCH",
        headers: headers(),
        body: JSON.stringify({ unblock: id }),
      });
      if (!response.ok) throw Error("Update unavailable.");
      setSnapshot((value) =>
        value?.userId === token.userId
          ? {
              ...value,
              preferences: {
                ...value.preferences,
                blocks: value.preferences.blocks.filter((block) => block.id !== id),
              },
              saved: {
                ...value.saved,
                blocks: value.saved.blocks.filter((block) => block.id !== id),
              },
            }
          : value,
      );
    } catch {
      setNotice({ userId: token.userId, text: "Update unavailable." });
    } finally {
      finish(token);
    }
  }
  async function remove(event: FormEvent) {
    event.preventDefault();
    if (!data || confirm !== "DELETE" || busy) return;
    const token = begin();
    try {
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ confirm }),
      });
      if (!response.ok)
        throw Error(
          response.status === 409 ? "Reload your account." : "Account deletion unavailable.",
        );
      const result = (await response.json()) as { deleted?: boolean; pending?: boolean };
      if (result.deleted !== true && result.pending !== true)
        throw Error("Account deletion was not confirmed.");
      await clearAccountBrowserE2eeData(token.userId);
      if (result.deleted) {
        try {
          await signOut({ redirectUrl: "/" });
        } catch {
          window.location.assign("/");
        }
      } else setNotice({ userId: token.userId, text: "Account disabled. Deletion pending." });
    } catch (error) {
      setNotice({
        userId: token.userId,
        text: error instanceof Error ? error.message : "Account deletion unavailable.",
      });
    } finally {
      finish(token);
    }
  }
  function cancel() {
    setSnapshot((value) =>
      value?.userId === userId
        ? { ...value, preferences: value.saved, bio: value.savedBio }
        : value,
    );
  }
  function signOutNow() {
    void signOut({ redirectUrl: "/sign-in" }).catch(() =>
      setNotice({ userId, text: "Sign out unavailable." }),
    );
  }
  function setBio(bio: string) {
    setSnapshot((value) => (value?.userId === userId ? { ...value, bio } : value));
  }
  function openDeletion() {
    setConfirmation({ userId, value: "" });
    deletionDialog.current?.showModal();
  }
  return {
    user,
    isLoaded,
    isSignedIn,
    userId,
    current,
    data,
    busy,
    confirm,
    notice: notice?.userId === userId ? notice.text : "",
    showBlocks,
    setShowBlocks,
    deletionDialog,
    setConfirmation,
    preferences,
    manageProfile,
    save,
    unblock,
    remove,
    cancel,
    signOutNow,
    setBio,
    openDeletion,
    retry: () => setRefresh((value) => value + 1),
  };
}
export type AccountSettings = ReturnType<typeof useAccountSettings>;

/** The settings the approved frame has no layer for: profile, two-step sign-in, privacy detail,
 * each notification, blocked accounts, data download and account deletion. */
export function SettingsExtras({ settings }: { settings: AccountSettings }) {
  const {
    user,
    current,
    data,
    busy,
    confirm,
    notice,
    showBlocks,
    setShowBlocks,
    deletionDialog,
    setConfirmation,
    userId,
    preferences,
    manageProfile,
    unblock,
    remove,
    setBio,
    openDeletion,
  } = settings;
  if (!user) return null;
  return (
    <div className="settingsExtras">
      <fieldset className="settingsColumns" disabled={busy}>
        <section className="settingsSection ph-mask" aria-labelledby="settings-account">
          <h2 id="settings-account">Account</h2>
          <div className="settingsIdentity">
            <span
              className="invitationIcon"
              style={{ maskImage: "url(/branding/foundations/account.png)" }}
              aria-hidden="true"
            />
            <div>
              <strong>{user.fullName ?? user.username ?? "TNGO member"}</strong>
              <span>{user.primaryEmailAddress?.emailAddress}</span>
            </div>
          </div>
          <button
            data-tv-focus=""
            type="button"
            className="settingsSecondary"
            onClick={manageProfile}
          >
            Name, username and photo
          </button>
          <label className="settingsField">
            Bio
            <textarea
              data-tv-focus=""
              rows={2}
              maxLength={500}
              value={current?.bio ?? ""}
              disabled={!current?.socialAvailable}
              onChange={(event) => setBio(event.target.value)}
            />
          </label>
          <h3>Two-step sign-in</h3>
          <label className="settingsField">
            Authenticator
            <input readOnly value={"Managed by Trigger"} />
          </label>
          <button
            data-tv-focus=""
            type="button"
            className="settingsSecondary"
            onClick={manageProfile}
          >
            {"Account security"}
          </button>
          <AccountSessions key={userId} accountId={userId} />
          <button
            data-tv-focus=""
            type="button"
            className="settingsOutline"
            disabled={!data}
            onClick={openDeletion}
          >
            Delete account
          </button>
        </section>
        <section className="settingsSection" aria-labelledby="settings-privacy">
          <h2 id="settings-privacy">Privacy</h2>
          <Choices
            label="Comments"
            value={data?.comments ?? ""}
            options={[
              ["everyone", "Everyone"],
              ["followers", "Followers"],
            ]}
            disabled={!data}
            onChange={(comments) => preferences((value) => ({ ...value, comments }))}
          />
          <Choices
            label="Messages"
            value="everyone"
            options={[
              ["everyone", "Everyone"],
              ["following", "Following"],
            ]}
            disabled
          />
          <button
            data-tv-focus=""
            type="button"
            className="settingsSecondary"
            disabled={!data}
            aria-expanded={showBlocks}
            onClick={() => setShowBlocks((value) => !value)}
          >
            Blocked accounts
          </button>
          {showBlocks && (
            <div className="settingsBlocks">
              {data?.blocks.map((account) => (
                <article key={account.id}>
                  <span>{account.name}</span>
                  <button
                    data-tv-focus=""
                    type="button"
                    disabled={busy}
                    onClick={() => void unblock(account.id)}
                  >
                    Unblock
                  </button>
                </article>
              ))}
            </div>
          )}
          <a data-tv-focus="" className="settingsSecondary" href="/api/account/export">
            Download data
          </a>
        </section>
        <section className="settingsSection" aria-labelledby="settings-notifications">
          <h2 id="settings-notifications">Notifications</h2>
          {notificationLabels
            .filter(([key]) => key !== "email")
            .map(([key, label]) => (
              <Choices
                key={key}
                label={label}
                value={data ? String(data.notifications[key] === true) : ""}
                options={[
                  ["true", "On"],
                  ["false", "Off"],
                ]}
                disabled={!data}
                onChange={(enabled) =>
                  preferences((value) => ({
                    ...value,
                    notifications: { ...value.notifications, [key]: enabled === "true" },
                  }))
                }
              />
            ))}
          <Choices
            label="Messages"
            value="true"
            options={[
              ["true", "On"],
              ["false", "Off"],
            ]}
            disabled
          />
        </section>
      </fieldset>
      <dialog
        ref={deletionDialog}
        className="settingsDelete"
        aria-labelledby="delete-account-heading"
      >
        <form onSubmit={remove}>
          <h2 id="delete-account-heading">Delete account</h2>
          <label className="settingsField">
            Type DELETE
            <input
              data-tv-focus=""
              autoComplete="off"
              value={confirm}
              onChange={(event) => setConfirmation({ userId, value: event.target.value })}
              maxLength={6}
            />
          </label>
          <div className="settingsActions">
            <button data-tv-focus="" disabled={busy || confirm !== "DELETE" || !data}>
              Delete account
            </button>
            <button data-tv-focus="" type="button" onClick={() => deletionDialog.current?.close()}>
              Cancel
            </button>
          </div>
          {notice && <p role="status">{notice}</p>}
        </form>
      </dialog>
    </div>
  );
}
