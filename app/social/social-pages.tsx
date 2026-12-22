"use client";
// Social's pages: Feed, Bunker, Discover and Profile, laid out in one column with a side rail on
// wide screens.
import { useState, type ReactNode } from "react";
import type { BrandFeedFlare, SocialFlare, SocialProfile } from "../../lib/domain/social";
import { CourseFilmRow, type FilmTileCourse } from "../academy/_ui/media";
import { socialResponseError } from "./access-prompts";
import { Icon, ICONS } from "./social-chrome";
import { DataState, SocialLink, socialApi, useSocialData } from "./social-data";
import {
  MoreMenu,
  ReportButton,
  Loading,
  Avatar,
  EmptyState,
  FlareList,
  FlareTile,
  FollowButton,
  PageHead,
  PersonRow,
  SocialEmptyTile,
  SocialModal,
  Tabs,
  typeLabel,
  VerifiedBadge,
} from "./social-ui";
import { DiscoveryRail, usePublicSocial } from "./social-public";
import { StoriesRow } from "./story-screens";
import { chatTitle } from "../../lib/domain/chat-client";
import { useChatSession } from "../../lib/client/chat-session";
import { useAuth } from "../account/trigger-session";
import { TngoE2eeLockIcon } from "../../components/icons/tngo-icons";

/** One page: the main column and, on wide screens, a side rail. */
export function SocialPage({
  me,
  children,
  rail = true,
}: {
  me: SocialProfile;
  children: ReactNode;
  rail?: boolean;
}) {
  return (
    <div className={"sx-page" + (rail ? "" : " full")}>
      <div className="sx-column">{children}</div>
      {rail && (
        <DiscoveryRail>
          <LiveChatPanel me={me.id} />
        </DiscoveryRail>
      )}
    </div>
  );
}

function LiveChatPanel({ me }: { me: string }) {
  const { userId } = useAuth();
  const session = useChatSession(false, userId ?? undefined);
  const chats = session.chats.filter((chat) => chat.preview && chat.state !== "closed");
  const conversations = chats.slice(0, 4);
  const unreadTotal = chats.reduce((sum, chat) => sum + chat.unread, 0);
  return (
    <section className="sx-panel sx-chatWidget" aria-label="Live Chat">
      <div className="sx-chatWidgetHead">
        <h2 className="sx-sectionTitle">
          <Icon size={15}>{ICONS.messages}</Icon>
          Live Chat{unreadTotal > 0 && <span>{unreadTotal}</span>}
        </h2>
        <SocialLink className="sx-railLink" href="/social/messages">
          Open inbox
        </SocialLink>
      </div>
      {session.phase === "starting" ? (
        <Loading />
      ) : conversations.length ? (
        <ul className="sx-chatWidgetList">
          {conversations.map((conv) => (
            <li key={conv.id}>
              <SocialLink className="sx-chatWidgetRow" href={"/social/messages/" + conv.id}>
                <Avatar name={chatTitle(conv, me)} size="sm" />
                <span className="sx-chatWidgetMeta">
                  <strong>{chatTitle(conv, me)}</strong>
                  <small>{conv.preview}</small>
                </span>
                {conv.unread > 0 && <span className="sx-chatWidgetBadge">{conv.unread}</span>}
              </SocialLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sx-quiet">Private chats with people you follow and who follow you back.</p>
      )}
      <SocialLink className="sx-btn primary sm sx-chatWidgetCta" href="/social/messages">
        <Icon size={16}>{ICONS.messages}</Icon>
        {conversations.length ? "Open Live Chat" : "Start a chat"}
      </SocialLink>
    </section>
  );
}

function usePagedFlares(endpoint: string, join = "&") {
  const { data, error, reload } = useSocialData(endpoint),
    [extra, setExtra] = useState<Array<SocialFlare | BrandFeedFlare>>([]),
    [more, setMore] = useState(true),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const first = (data?.items ?? []) as Array<SocialFlare | BrandFeedFlare>,
    items = [
      ...first,
      ...extra.filter((item) => !first.some((existing) => existing.id === item.id)),
    ];
  const loadMore = async () => {
    const last = items.at(-1);
    if (!last || busy) return;
    setBusy(true);
    setFailure("");
    try {
      const response = await fetch(
        "/api/social/" +
          endpoint +
          join +
          "before=" +
          encodeURIComponent(last.created_at) +
          "&beforeId=" +
          encodeURIComponent(last.id),
        { cache: "no-store" },
      );
      const result = (await response.json()) as {
        items: Array<SocialFlare | BrandFeedFlare>;
        error?: string;
      };
      if (!response.ok) throw socialResponseError(response, result.error);
      setExtra((old) => [
        ...old,
        ...result.items.filter((item) => !old.some((existing) => existing.id === item.id)),
      ]);
      setMore(result.items.length === 24);
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return {
    data,
    error,
    reload,
    items,
    canLoadMore: first.length === 24 && more,
    loadMore,
    busy,
    failure,
    reset: () => {
      setExtra([]);
      setMore(true);
    },
  };
}

function LoadMore({
  show,
  busy,
  onClick,
  failure,
}: {
  show: boolean;
  busy: boolean;
  onClick: () => void;
  failure: string;
}) {
  return (
    <>
      {show && (
        <button
          type="button"
          className="sx-btn ghost sx-loadMore"
          disabled={busy}
          onClick={onClick}
        >
          {busy ? "Loading" : "Load more"}
        </button>
      )}
      {failure && (
        <p className="sx-alert" role="alert">
          {failure.replaceAll("_", " ")}
        </p>
      )}
    </>
  );
}

function Composer({ me }: { me: SocialProfile }) {
  return (
    <section className="sx-panel sx-composerPrompt" aria-label="Create a post">
      <Avatar name={me.name} verified={me.verified === 1} />
      <SocialLink className="sx-promptField" href="/social/create">
        Share a build, match update, or flare...
      </SocialLink>
      <div className="sx-promptActions">
        <SocialLink className="sx-btn ghost sm" href="/social/create">
          <Icon size={20}>{ICONS.image}</Icon>Photo
        </SocialLink>
        <SocialLink className="sx-btn ghost sm" href="/social/stories/create">
          <Icon size={20}>{ICONS.video}</Icon>Video
        </SocialLink>
        <SocialLink className="sx-btn ghost sm" href="/social/create">
          <Icon size={20}>{ICONS.add}</Icon>Flare
        </SocialLink>
        <SocialLink className="sx-btn ghost sm" href="/social/create#flare-tags">
          Tag
        </SocialLink>
        <SocialLink className="sx-btn primary sm" href="/social/create">
          Post
        </SocialLink>
      </div>
    </section>
  );
}

export function FeedPage({
  me,
  initialMode = "discover",
}: {
  me: SocialProfile;
  initialMode?: "discover" | "flares";
}) {
  const [mode, setMode] = useState<"following" | "discover" | "brands" | "flares">(initialMode);
  const { flares } = usePublicSocial();
  return (
    <SocialPage me={me}>
      <header className="sp-feedHead">
        <div>
          <p>TNGO SOCIAL</p>
          <h1>Home Feed</h1>
        </div>
        <span>Beyond the broadcast</span>
      </header>
      <SocialLink className="sx-btn ghost" href="/social/security">
        <TngoE2eeLockIcon size={20} /> Privacy explained
      </SocialLink>
      <StoriesRow mode={mode === "following" ? "following" : "discover"} />
      <Tabs
        label="Feed"
        items={[
          ["discover", "For you"],
          ["following", "Following"],
          ["brands", "Brand Channels"],
          ["flares", "Flares"],
        ]}
        value={mode}
        onChange={setMode}
      />
      <Composer me={me} />
      {mode === "brands" ? (
        flares.length ? (
          <FlareList items={flares} />
        ) : (
          <EmptyState
            icon={ICONS.image}
            title="No channel Flares yet"
            text="Published channel posts will appear here."
          />
        )
      ) : (
        <FeedList key={mode} mode={mode === "following" ? "following" : "discover"} />
      )}
    </SocialPage>
  );
}

function FeedList({ mode }: { mode: "following" | "discover" }) {
  const feed = usePagedFlares("feed?mode=" + mode);
  return (
    <>
      <DataState error={feed.error} data={feed.data} retry={feed.reload} />
      {feed.data &&
        (feed.items.length ? (
          <FlareList items={feed.items} />
        ) : mode === "following" ? (
          <EmptyState
            icon={ICONS.discover}
            title="Your feed is quiet"
            text="Follow members, creators, instructors and brands, and their Flares show up here."
            action={
              <SocialLink className="sx-btn primary" href="/social/discover">
                Find people to follow
              </SocialLink>
            }
          />
        ) : (
          <EmptyState
            icon={ICONS.image}
            title="No Flares yet"
            text="Social is brand new. Post the first Flare and set the tone."
            action={
              <SocialLink className="sx-btn primary" href="/social/create">
                Post a Flare
              </SocialLink>
            }
          />
        ))}
      <LoadMore
        show={feed.canLoadMore}
        busy={feed.busy}
        onClick={feed.loadMore}
        failure={feed.failure}
      />
    </>
  );
}

export function BunkerPage({ me }: { me: SocialProfile }) {
  const bunker = useSocialData("bunker");
  const items = (bunker.data?.items ?? []) as SocialFlare[];
  return (
    <SocialPage me={me}>
      <PageHead
        eyebrow="Saved"
        title="Bunker"
        lead="Flares and Stories you've saved. Only you can see your Bunker."
      />
      <StoriesRow mode="bunker" saved />
      <DataState error={bunker.error} data={bunker.data} retry={bunker.reload} />
      {bunker.data &&
        (items.length ? (
          <FlareList items={items} />
        ) : (
          <EmptyState
            icon={ICONS.save}
            title="Nothing saved yet"
            text="Tap the bookmark on any Flare to keep it here."
            action={
              <SocialLink className="sx-btn primary" href="/social">
                Go to your feed
              </SocialLink>
            }
          />
        ))}
    </SocialPage>
  );
}

const PEOPLE_TYPES = [
  ["", "All types"],
  ["viewer", "Members"],
  ["creator", "Creators"],
  ["instructor", "Instructors"],
  ["brand", "Brands"],
] as const;

export function DiscoverPage({
  me,
  initialMode = "discover",
}: {
  me: SocialProfile;
  initialMode?: "discover" | "following" | "followers";
}) {
  const [q, setQ] = useState(""),
    [type, setType] = useState<(typeof PEOPLE_TYPES)[number][0]>(""),
    [mode, setMode] = useState<"discover" | "following" | "followers">(initialMode),
    { data, error, reload } = useSocialData(
      "profiles?q=" + encodeURIComponent(q) + "&type=" + type + "&mode=" + mode,
    );
  const profiles = (data?.profiles ?? []) as Array<SocialProfile & { following?: number }>;
  return (
    <SocialPage me={me}>
      <PageHead
        eyebrow="Discover"
        title="Find your people"
        lead="Members, creators, instructors and brands on TNGO. Follow them to fill your feed."
      >
        <label className="sx-search">
          <Icon size={18}>{ICONS.search}</Icon>
          <span className="sx-srOnly">Search people</span>
          <input
            type="search"
            placeholder="Search by name"
            value={q}
            maxLength={100}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <Tabs
          label="People"
          items={[
            ["discover", "Everyone"],
            ["following", "Following"],
            ["followers", "Followers"],
          ]}
          value={mode}
          onChange={setMode}
        />
        <Tabs label="Type" variant="chips" items={PEOPLE_TYPES} value={type} onChange={setType} />
      </PageHead>
      <DataState error={error} data={data} retry={reload} />
      {data &&
        (profiles.length ? (
          <div className="sx-cards">
            {profiles.map((p) => (
              <PersonCard key={p.id} profile={p} reload={reload} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={ICONS.discover}
            title={
              q
                ? "No one by that name"
                : mode === "following"
                  ? "You don't follow anyone yet"
                  : mode === "followers"
                    ? "No followers yet"
                    : "No one here yet"
            }
            text={
              q
                ? "Check the spelling, or try part of their name."
                : mode === "followers"
                  ? "Post Flares and join conversations. People follow people they see."
                  : "TNGO is invite-only for now, so Social grows as members join."
            }
          />
        ))}
    </SocialPage>
  );
}

function PersonCard({
  profile,
  reload,
}: {
  profile: SocialProfile & { following?: number };
  reload: () => void;
}) {
  return (
    <article className="sx-card">
      <SocialLink className="sx-cardLink" href={"/social/profiles/" + profile.id}>
        <Avatar name={profile.name} size="lg" verified={profile.verified === 1} />
        <strong>
          {profile.name}
          {profile.verified === 1 && <VerifiedBadge />}
        </strong>
        <small className="sx-type" data-type={profile.type}>
          {typeLabel(profile.type)}
        </small>
        {profile.bio && <p>{profile.bio}</p>}
      </SocialLink>
      <FollowButton profile={profile} onChange={() => reload()} />
    </article>
  );
}

function ProfileEditor({
  profile,
  close,
  saved,
}: {
  profile: SocialProfile;
  close: () => void;
  saved: () => void;
}) {
  const [name, setName] = useState(profile.name),
    [bio, setBio] = useState(profile.bio ?? ""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <SocialModal title="Edit profile" close={close}>
      <form
        className="sx-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await socialApi("me", { name, bio, channelId: profile.channel_id || undefined });
            saved();
            close();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="sx-field">
          <span>Display name</span>
          <input
            autoComplete="nickname"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="sx-field">
          <span>Bio</span>
          <textarea
            maxLength={500}
            rows={4}
            value={bio}
            placeholder="What you shoot, what you hunt, what you're into."
            onChange={(e) => setBio(e.target.value)}
          />
          <small>{bio.length} / 500</small>
        </label>
        <div className="sx-formActions">
          <button type="button" className="sx-btn ghost" onClick={close}>
            Cancel
          </button>
          <button disabled={busy} className="sx-btn primary">
            Save profile
          </button>
        </div>
        {error && (
          <p className="sx-alert" role="alert">
            {error.replaceAll("_", " ")}
          </p>
        )}
      </form>
    </SocialModal>
  );
}

type ProfileTab = "flares" | "stories" | "followers" | "following";

export function ProfilePage({ id, me }: { id: string; me: SocialProfile }) {
  const { data, error, reload } = useSocialData("profiles/" + id),
    p = data?.profile as (SocialProfile & { following?: number }) | undefined,
    [tab, setTab] = useState<ProfileTab>("flares"),
    [editing, setEditing] = useState(false);
  const courses = (data?.courses ?? []) as FilmTileCourse[];
  const mine = p?.id === me.id;
  const channelHref =
    p?.channel_slug && p.type !== "viewer"
      ? (p.type === "brand"
          ? "/brands/"
          : p.type === "instructor"
            ? "/instructors/"
            : "/creators/") + p.channel_slug
      : null;
  return (
    <SocialPage me={me} rail={false}>
      <DataState error={error} data={data} retry={reload} />
      {p && (
        <>
          <header className="sx-profile">
            <div className="sx-cover" aria-hidden="true" />
            <div className="sx-profileBody">
              <Avatar name={p.name} size="xl" verified={p.verified === 1} />
              <div className="sx-profileText">
                <p className="sx-eyebrow">{typeLabel(p.type)}</p>
                <h1>
                  {p.name}
                  {p.verified === 1 && <VerifiedBadge />}
                </h1>
                {p.bio ? (
                  <p className="sx-bio">{p.bio}</p>
                ) : (
                  mine && <p className="sx-bio muted">Add a bio so people know who you are.</p>
                )}
                <div className="sx-stats">
                  <span>
                    <strong>{p.flares_count ?? 0}</strong> Flares
                  </span>
                  <button type="button" onClick={() => setTab("followers")}>
                    <strong>{p.followers_count ?? 0}</strong> Followers
                  </button>
                  <button type="button" onClick={() => setTab("following")}>
                    <strong>{p.following_count ?? 0}</strong> Following
                  </button>
                </div>
              </div>
              <div className="sx-profileActions">
                {mine ? (
                  <>
                    <button type="button" className="sx-btn ghost" onClick={() => setEditing(true)}>
                      Edit profile
                    </button>
                    <SocialLink
                      className="sx-btn ghost"
                      href="/social/settings"
                      aria-label="Settings"
                    >
                      <Icon size={18}>{ICONS.settings}</Icon>
                    </SocialLink>
                  </>
                ) : (
                  <>
                    <FollowButton profile={p} onChange={() => reload()} />
                    {p.mutual ? (
                      <SocialLink className="sx-btn ghost sm" href={"/social/messages/" + p.id}>
                        Message
                      </SocialLink>
                    ) : null}
                    <MoreMenu label="More">
                      <ReportButton
                        variant="menu"
                        type="profile"
                        id={p.id}
                        block={async () => {
                          await socialApi("profiles/" + p.id + "/block", { on: true });
                          location.assign("/social");
                        }}
                      />
                    </MoreMenu>
                  </>
                )}
                {channelHref && (
                  <SocialLink className="sx-btn ghost sm" href={channelHref}>
                    {p.type === "brand"
                      ? "Brand channel"
                      : p.type === "creator"
                        ? "Channel"
                        : "Courses"}
                  </SocialLink>
                )}
              </div>
            </div>
            {mine && !p.onboarded && (
              <SocialLink className="sx-nudge" href="/social/onboarding">
                Finish setting up: pick your interests and people to follow
                <Icon size={16}>{ICONS.back}</Icon>
              </SocialLink>
            )}
          </header>
          <Tabs
            label="Profile"
            items={[
              ["flares", "Flares"],
              ["stories", "Stories"],
              ["followers", "Followers"],
              ["following", "Following"],
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === "flares" ? (
            <>
              <ProfileFlares
                key={p.id}
                id={p.id}
                mine={mine}
                initial={(data?.items ?? []) as SocialFlare[]}
              />
              {p.type === "instructor" && (
                <section className="sx-section">
                  <h2 className="sx-sectionTitle">Courses</h2>
                  {courses.length ? (
                    <CourseFilmRow courses={courses} />
                  ) : (
                    <p className="sx-quiet">No courses published yet.</p>
                  )}
                </section>
              )}
            </>
          ) : tab === "stories" ? (
            <ProfileStories key={p.id + tab} id={p.id} />
          ) : (
            <ProfileConnections key={p.id + tab} id={p.id} mode={tab} />
          )}
          {editing && <ProfileEditor profile={p} close={() => setEditing(false)} saved={reload} />}
        </>
      )}
    </SocialPage>
  );
}

function ProfileFlares({
  id,
  initial,
  mine,
}: {
  id: string;
  initial: SocialFlare[];
  mine: boolean;
}) {
  const [extra, setExtra] = useState<SocialFlare[]>([]),
    [more, setMore] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const items = [...initial, ...extra],
    last = items.at(-1);
  if (!items.length)
    return (
      <EmptyState
        icon={ICONS.image}
        title={mine ? "Post your first Flare" : "No Flares yet"}
        text={
          mine
            ? "Flares are picture posts. Show your gear, your range day, your latest build."
            : "When they post, their Flares show up here."
        }
        action={
          mine ? (
            <SocialLink className="sx-btn primary" href="/social/create">
              New Flare
            </SocialLink>
          ) : undefined
        }
      />
    );
  return (
    <>
      <div className="sx-grid">
        {items.map((f) => (
          <FlareTile key={f.id} flare={f} />
        ))}
      </div>
      <LoadMore
        show={initial.length === 24 && more && !!last}
        busy={busy}
        failure={error}
        onClick={async () => {
          if (!last) return;
          setBusy(true);
          try {
            const response = await fetch(
                "/api/social/profiles/" +
                  id +
                  "/flares?before=" +
                  encodeURIComponent(last.created_at) +
                  "&beforeId=" +
                  encodeURIComponent(last.id),
                { cache: "no-store" },
              ),
              result = (await response.json()) as { items: SocialFlare[]; error?: string };
            if (!response.ok) throw socialResponseError(response, result.error);
            setExtra((old) => [
              ...old,
              ...result.items.filter((item) => !items.some((existing) => existing.id === item.id)),
            ]);
            setMore(result.items.length === 24);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

function ProfileStories({ id }: { id: string }) {
  const { data, error, reload } = useSocialData("profiles/" + id + "/media?kind=stories");
  const stories = (data?.stories ?? []) as Array<{ id: string; caption: string; poster: string }>;
  return (
    <>
      <DataState data={data} error={error} retry={reload} />
      {data &&
        (stories.length ? (
          <div className="sx-media stories">
            {stories.map((story) => (
              <SocialLink
                key={story.id}
                href={"/social/stories/" + story.id}
                className="sx-mediaItem"
              >
                {story.poster ? (
                  <img src={story.poster} alt="" loading="lazy" />
                ) : (
                  <SocialEmptyTile shape="story" />
                )}
                {story.caption && <strong>{story.caption}</strong>}
              </SocialLink>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={ICONS.video}
            title="No Stories yet"
            text="Stories are short vertical videos, gone in 24 hours. They show up here once posted."
          />
        ))}
    </>
  );
}

function ProfileConnections({ id, mode }: { id: string; mode: string }) {
  const endpoint = "profiles/" + id + "/connections?mode=" + mode,
    { data, error, reload } = useSocialData(endpoint),
    [extra, setExtra] = useState<SocialProfile[]>([]),
    [next, setNext] = useState<{ name: string; id: string } | null | undefined>(undefined),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false);
  const profiles = [...((data?.profiles ?? []) as SocialProfile[]), ...extra],
    cursor =
      next === undefined ? (data?.next as { name: string; id: string } | null | undefined) : next;
  return (
    <>
      <DataState data={data} error={error} retry={reload} />
      {data &&
        (profiles.length ? (
          <div className="sx-panel sx-people">
            {profiles.map((profile) => (
              <PersonRow
                key={profile.id}
                profile={profile}
                reload={() => {
                  setExtra([]);
                  setNext(undefined);
                  reload();
                }}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={ICONS.profile}
            title={mode === "followers" ? "No followers yet" : "Not following anyone yet"}
            text={
              mode === "followers"
                ? "People who follow this profile show up here."
                : "People this profile follows show up here."
            }
          />
        ))}
      <LoadMore
        show={!!cursor}
        busy={busy}
        failure={failure}
        onClick={async () => {
          if (!cursor) return;
          setBusy(true);
          try {
            const response = await fetch(
                "/api/social/" +
                  endpoint +
                  "&beforeName=" +
                  encodeURIComponent(cursor.name) +
                  "&beforeId=" +
                  encodeURIComponent(cursor.id),
                { cache: "no-store" },
              ),
              result = (await response.json()) as {
                profiles: SocialProfile[];
                next: { name: string; id: string } | null;
                error?: string;
              };
            if (!response.ok) throw socialResponseError(response, result.error);
            setExtra((old) => [
              ...old,
              ...result.profiles.filter(
                (profile) => !profiles.some((existing) => existing.id === profile.id),
              ),
            ]);
            setNext(result.next);
          } catch (e) {
            setFailure((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}
