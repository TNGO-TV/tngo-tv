"use client";
import { PublicFeed, GuestBanner } from "./social-public";
import { useAuth } from "../account/trigger-session";
import { useEffect, useState } from "react";
import type { SocialProfile } from "../../lib/domain/social";
import { viewportWidth } from "../viewport";
import { nextFocusTarget } from "../watch/tv-focus";
import { useCustomerSessionEnabled } from "../account/account-panel";
import { CommentsScreen, NotificationsScreen, SettingsScreen } from "./community-screens";
import { FlareComposer } from "./flare-composer";
import { MessagesScreen } from "./messages";
import { ICONS, SocialChrome } from "./social-chrome";
import { DataState, SocialLink, socialApi, useSocialData } from "./social-data";
import { BunkerPage, DiscoverPage, FeedPage, ProfilePage, SocialPage } from "./social-pages";
import { ProfileStep, SocialOnboarding, SocialStart } from "./social-start";
import { EmptyState, PageHead } from "./social-ui";
import { StoriesRow, StoryViewer } from "./story-screens";
import { StoryComposer } from "./story-composer";
import { EncryptionExplainer } from "./encryption-explainer";
export { DataState, socialApi, useSocialData } from "./social-data";
export { FlareCard, ReportButton, SocialEmptyTile, SocialModal } from "./social-ui";

function AccountWarnings() {
  const { data, reload } = useSocialData("warnings"),
    [error, setError] = useState("");
  return (
    <>
      {(data?.warnings as Array<{ id: string; message: string }> | undefined)?.map((w) => (
        <aside key={w.id} className="sx-warning" role="status">
          <strong>Account warning</strong>
          <p>{w.message}</p>
          <button
            type="button"
            className="sx-btn ghost sm"
            onClick={async () => {
              try {
                await socialApi("warnings/" + w.id, {});
                reload();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Acknowledge
          </button>
        </aside>
      ))}
      {error && (
        <p className="sx-alert" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
export function SocialApp({
  path,
  landingMember = false,
}: {
  path: string[];
  landingMember?: boolean;
}) {
  const enabled = useCustomerSessionEnabled();
  return enabled ? (
    <AuthenticatedSocialSession path={path} />
  ) : (
    <SocialScreen path={path} session={landingMember ? "member" : "guest"} />
  );
}
function AuthenticatedSocialSession({ path }: { path: string[] }) {
  const { isLoaded, userId } = useAuth();
  return (
    <SocialScreen
      key={userId ?? "guest"}
      path={path}
      session={!isLoaded ? "loading" : userId ? "member" : "guest"}
    />
  );
}
function SocialScreen({
  path,
  session,
}: {
  path: string[];
  session: "loading" | "guest" | "member";
}) {
  const { data, error: profileError, reload } = useSocialData(session === "member" ? "me" : null),
    error = session === "guest" ? "SIGN_IN_REQUIRED" : profileError,
    me = data?.profile as SocialProfile | null | undefined,
    [page, target] = path;
  const active =
    page === "flares" && !target
      ? "Flares"
      : page === "stories"
        ? "Stories"
        : page === "discover"
          ? "Discover"
          : page === "notifications"
            ? "Notifications"
            : page === "bunker"
              ? "Bunker"
              : page === "messages"
                ? "Messages"
                : page === "create"
                  ? "New Flare"
                  : ["profile", "profiles", "settings"].includes(page)
                    ? "Profile"
                    : "Feed";
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.defaultPrevented || viewportWidth() < 1920) return;
      const target = e.target as HTMLElement,
        input = target.closest("input");
      if (input instanceof HTMLInputElement && input.type === "checkbox" && e.key === "Enter") {
        e.preventDefault();
        input.click();
        return;
      }
      if (
        target.closest("textarea,select,[contenteditable]") ||
        (input instanceof HTMLInputElement && !["checkbox", "radio"].includes(input.type))
      )
        return;
      if (input instanceof HTMLInputElement && input.type === "radio" && e.key.startsWith("Arrow"))
        return;
      const focused = document.activeElement as HTMLElement | null;
      if (focused?.closest("dialog")) return;
      if (["GoBack", "BrowserBack", "Backspace"].includes(e.key)) {
        e.preventDefault();
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
          return;
        }
        if (history.length > 1) history.back();
        else location.assign("/social");
        return;
      }
      const directions: Record<string, "left" | "right" | "up" | "down"> = {
          ArrowLeft: "left",
          ArrowRight: "right",
          ArrowUp: "up",
          ArrowDown: "down",
        },
        direction = directions[e.key];
      if (!direction) return;
      const items = Array.from(
        document.querySelectorAll<HTMLElement>(
          '.socialShell a[href],.socialShell button:not(:disabled),.socialShell input[type=checkbox]:not(:disabled),.socialShell input[type=radio]:not(:disabled),.socialShell [tabindex="0"]',
        ),
      ).filter((item) => item.getClientRects().length > 0);
      const next =
        !focused || focused === document.body
          ? items[0]
          : nextFocusTarget(
              focused.getBoundingClientRect(),
              items
                .filter((item) => item !== focused && !focused.contains(item))
                .map((item) => ({ box: item.getBoundingClientRect(), item })),
              direction,
            );
      if (next) {
        e.preventDefault();
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    };
    addEventListener("keydown", listener);
    return () => removeEventListener("keydown", listener);
  }, []);
  const status = error === "PROFILE_REQUIRED" || (data && !me);
  const profileHref = me ? "/social/profiles/" + me.id : "/social/profile";
  if (page === "security" && !target)
    return (
      <SocialChrome active="Feed" profileHref={profileHref} initial={me?.name}>
        <main className="sx socialMain" id="social-main">
          <EncryptionExplainer />
        </main>
      </SocialChrome>
    );
  if (status)
    return (
      <SocialChrome active="Profile" profileHref={profileHref}>
        <SocialStart step={0}>
          <ProfileStep
            reload={reload}
            channels={data?.channels as Array<{ id: string; name: string; type: string }>}
          />
        </SocialStart>
      </SocialChrome>
    );
  const available = me && !["banned", "deleted"].includes(me.status);
  if (available && page === "onboarding")
    return (
      <SocialChrome active="Profile" profileHref={profileHref} initial={me.name}>
        <SocialOnboarding />
      </SocialChrome>
    );
  return (
    <SocialChrome active={active} profileHref={profileHref} initial={me?.name}>
      <main className="sx socialMain" id="social-main">
        {me && <AccountWarnings />}
        {!me && error === "SIGN_IN_REQUIRED" ? (
          <SignedOut path={path} />
        ) : !me ? (
          <DataState error={error} data={data} retry={reload} />
        ) : !available ? (
          <EmptyState
            icon={ICONS.profile}
            title="This account is unavailable"
            text="It has been suspended or deleted. Contact TNGO support if you think this is a mistake."
          />
        ) : !page || (page === "flares" && !target) ? (
          <FeedPage me={me} initialMode={page === "flares" ? "flares" : "discover"} />
        ) : page === "bunker" ? (
          <BunkerPage me={me} />
        ) : page === "discover" ? (
          <DiscoverPage me={me} />
        ) : page === "followers" ? (
          <DiscoverPage me={me} initialMode="followers" />
        ) : page === "profiles" && target ? (
          <ProfilePage key={target} id={target} me={me} />
        ) : page === "profile" ? (
          <ProfilePage key={me.id} id={me.id} me={me} />
        ) : (page === "flares" || page === "comments") && target ? (
          <SocialPage me={me}>
            <CommentsScreen
              key={target}
              targetId={target}
              type={page === "comments" && path[2] === "story" ? "story" : "flare"}
              me={me}
            />
          </SocialPage>
        ) : page === "notifications" ? (
          <SocialPage me={me}>
            <NotificationsScreen />
          </SocialPage>
        ) : page === "messages" ? (
          <MessagesScreen key={target ?? "inbox"} peerId={target} me={me} />
        ) : page === "settings" ? (
          <SocialPage me={me} rail={false}>
            <SettingsScreen />
          </SocialPage>
        ) : page === "create" ? (
          <FlareComposer me={me} />
        ) : page === "stories" && target === "create" ? (
          <StoryComposer me={me} />
        ) : page === "stories" && target ? (
          <StoryViewer key={target} id={target} me={me} />
        ) : page === "stories" ? (
          <SocialPage me={me}>
            <PageHead
              eyebrow="Social"
              title="Stories"
              lead="Short vertical videos from the people you follow."
            />
            <StoriesRow />
          </SocialPage>
        ) : (
          <EmptyState
            icon={ICONS.discover}
            title="Off target"
            text="That part of Social doesn't exist."
            action={
              <SocialLink className="sx-btn primary" href="/social">
                Back to your feed
              </SocialLink>
            }
          />
        )}
      </main>
    </SocialChrome>
  );
}

function SignedOut({ path }: { path: string[] }) {
  return (
    <>
      <PublicFeed path={path} />
      <GuestBanner />
    </>
  );
}
