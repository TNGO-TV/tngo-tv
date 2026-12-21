"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { BrandFeedFlare, BrandStory } from "../../lib/domain/social";
import { BrandFollow } from "../brands/brand-follow";
import { FilmPlayer } from "../watch/film-player";
import { useOpenJoin } from "../visitor-navigation";
import { Icon, ICONS } from "./social-chrome";
import { SocialLink } from "./social-data";
import { Avatar, BrandFlareCard, EmptyState, Tabs, VerifiedBadge } from "./social-ui";

export type PublicStory = BrandStory & { endpoint: string };
export type PublicSocialData = {
  flares: BrandFeedFlare[];
  stories: PublicStory[];
  channels: Array<{
    slug: string;
    name: string;
    href: string;
    logo: string;
    surface: "light" | "dark";
  }>;
  unavailable: boolean;
};
const PublicContext = createContext<PublicSocialData>({
  flares: [],
  stories: [],
  channels: [],
  unavailable: false,
});
export function PublicSocialProvider({
  data,
  children,
}: {
  data: PublicSocialData;
  children: ReactNode;
}) {
  return <PublicContext.Provider value={data}>{children}</PublicContext.Provider>;
}
export const usePublicSocial = () => useContext(PublicContext);

export function ChannelAvatar({ slug, name }: { slug: string; name: string }) {
  const channel = usePublicSocial().channels.find((c) => c.slug === slug);
  return channel?.logo ? (
    <span className="sp-logo" data-surface={channel.surface}>
      <img src={channel.logo} alt="" />
    </span>
  ) : (
    <Avatar name={name} verified />
  );
}
export function GuestBanner() {
  return (
    <aside className="sp-join" aria-label="Join the conversation">
      <span>
        <strong>Your people. Your conversation.</strong>
        <small>Sign in to post, follow and connect.</small>
      </span>
      <SocialLink href="/sign-in?return_to=%2Fsocial">Sign in</SocialLink>
      <SocialLink className="sp-joinPrimary" href="/sign-up?return_to=%2Fsocial">
        Join TNGO
      </SocialLink>
    </aside>
  );
}

export function DiscoveryRail({ children }: { children?: ReactNode } = {}) {
  const { channels, flares, stories } = usePublicSocial();
  const [query, setQuery] = useState("");
  const match = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const featuredSlugs = ["berger-bullets", "pof-usa", "archon-firearms", "proof-research"];
  const visibleChannels = query.trim()
    ? channels.filter((c) => match(c.name))
    : featuredSlugs.flatMap((slug) => channels.filter((c) => c.slug === slug));
  return (
    <aside className="sx-rail" aria-label="Discover on TNGO">
      <label className="sp-search">
        <Icon size={24}>{ICONS.search}</Icon>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Social"
          aria-label="Search Social"
        />
      </label>
      <section className="sp-discovery">
        <h2>{query ? "Search results" : "Featured channels"}</h2>
        <p>From the broadcast, into the conversation.</p>
        <div className="sp-channelList">
          {visibleChannels.map((channel) => (
            <div className="sp-channel" key={channel.slug}>
              <SocialLink href={channel.href}>
                <ChannelAvatar slug={channel.slug} name={channel.name} />
                <span>
                  <strong>{channel.name}</strong>
                  <small>
                    Official channel <VerifiedBadge />
                  </small>
                </span>
              </SocialLink>
              <BrandFollow slug={channel.slug} />
            </div>
          ))}
        </div>
        {!visibleChannels.length && (
          <p>No channels {query ? "match your search." : "available yet."}</p>
        )}
      </section>
      <section className="sp-discovery">
        <h2>{query ? "Flares" : "Latest Flares"}</h2>
        {flares
          .filter((f) => match(f.caption + f.channel.name))
          .slice(0, 3)
          .map((f) => (
            <SocialLink
              className="sp-trend"
              data-member-action="flare"
              key={f.id}
              href={"/social?flare=" + encodeURIComponent(f.id)}
            >
              <strong>{f.channel.name}</strong>
              <span>{f.caption}</span>
            </SocialLink>
          ))}
        {!flares.length && <p>Published channel Flares will appear here.</p>}
      </section>
      <section className="sp-discovery">
        <h2>On air & upcoming</h2>
        <p>Explore the latest broadcasts and channel Stories.</p>
        <SocialLink className="sp-broadcastLink" href="/watch">
          Open Watch <Icon size={20}>{ICONS.video}</Icon>
        </SocialLink>
        {stories.slice(0, 2).map((s) => (
          <SocialLink
            className="sp-trend"
            data-member-action="story"
            key={s.id}
            href={"/social?story=" + encodeURIComponent(s.id)}
          >
            <strong>{s.name}</strong>
            <span>{s.caption}</span>
          </SocialLink>
        ))}
      </section>
      {children}
    </aside>
  );
}

export function PublicFeed({ path }: { path: string[] }) {
  const openJoin = useOpenJoin();
  const { flares, unavailable } = usePublicSocial();
  const [mode, setMode] = useState<"discover" | "following" | "brands" | "flares">("discover");
  const [query, setQuery] = useState("");
  const privatePage =
    [
      "messages",
      "notifications",
      "profile",
      "profiles",
      "settings",
      "bunker",
      "create",
      "comments",
    ].includes(path[0]) || path[1] === "create";
  return (
    <div className="sx-page">
      <div className="sx-column">
        <header className="sp-feedHead">
          <div>
            <p>TNGO SOCIAL</p>
            <h1>
              {path[0] === "discover"
                ? "Explore"
                : path[0] === "stories"
                  ? "Stories"
                  : path[0] === "flares"
                    ? "Flares"
                    : "Home Feed"}
            </h1>
          </div>
          <span>Beyond the broadcast</span>
        </header>
        {privatePage && (
          <div className="sp-access">
            <strong>Join the conversation</strong>
            <p>
              Sign in to open your {path[0] === "create" ? "composer" : "member space"}. Explore
              public channel posts below.
            </p>
            <SocialLink
              href={"/sign-in?return_to=" + encodeURIComponent("/social/" + path.join("/"))}
            >
              Sign in
            </SocialLink>
          </div>
        )}
        <PublicStories />
        <Tabs
          label="Feed"
          items={[
            ["discover", "For you"],
            ["following", "Following"],
            ["brands", "Brand Channels"],
            ["flares", "Flares"],
          ]}
          value={mode}
          onChange={(next) => (next === "following" && openJoin ? openJoin() : setMode(next))}
        />
        {path[0] === "discover" && (
          <label className="sp-search">
            <Icon size={24}>{ICONS.search}</Icon>
            <input
              value={query}
              type="search"
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search public Flares"
              aria-label="Search public Flares"
            />
          </label>
        )}
        {mode === "following" ? (
          <EmptyState
            icon={ICONS.profile}
            title="Make this feed yours"
            text="Sign in to see the people and channels you follow."
            action={
              <SocialLink className="sx-btn primary" href="/sign-in?return_to=%2Fsocial">
                Sign in
              </SocialLink>
            }
          />
        ) : (
          <>
            {unavailable && (
              <div className="sp-access" role="alert">
                Some public posts could not be loaded.{" "}
                <button type="button" onClick={() => location.reload()}>
                  Try again
                </button>
              </div>
            )}
            <div className="sx-feed socialFeed">
              {flares
                .filter((f) =>
                  (f.caption + f.channel.name).toLowerCase().includes(query.toLowerCase()),
                )
                .map((f) => (
                  <BrandFlareCard key={f.id} flare={f} />
                ))}
            </div>
            {!flares.length && !unavailable && (
              <EmptyState
                icon={ICONS.image}
                title="The conversation starts here"
                text="Live public Brand Flares will appear here as channels publish."
              />
            )}
            {query &&
              !flares.some((f) =>
                (f.caption + f.channel.name).toLowerCase().includes(query.toLowerCase()),
              ) && <p className="sx-quiet">No public Flares match your search.</p>}
          </>
        )}
      </div>
      <DiscoveryRail />
    </div>
  );
}

export function PublicStories({
  includeCreate = false,
  embedded = false,
}: {
  includeCreate?: boolean;
  embedded?: boolean;
}) {
  const openJoin = useOpenJoin();
  const { stories, flares } = usePublicSocial();
  const [selected, setSelected] = useState<number | null>(null);
  const entries: ViewerEntry[] = [
    ...stories.map((s) => ({
      id: s.id,
      name: s.name,
      caption: s.caption,
      image: s.poster,
      endpoint: s.endpoint,
      kind: "story" as const,
    })),
    ...flares.map((f) => ({
      id: f.id,
      name: f.channel.name,
      caption: f.caption,
      image: f.image.src,
      kind: "flare" as const,
    })),
  ];
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("story") ?? params.get("flare");
    if (id) {
      const index = entries.findIndex((e) => e.id === id);
      if (index >= 0) {
        // A shared Flare or Story link asks a visitor to join, as pressing it does.
        const frame = requestAnimationFrame(() => (openJoin ? openJoin() : setSelected(index)));
        return () => cancelAnimationFrame(frame);
      }
    }
    // The published collection is the stable server snapshot for this navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stories, flares, openJoin]);
  return (
    <section className="sp-stories" data-embedded={embedded} aria-label="Public Stories and Flares">
      <div className="sp-storyTrack">
        {includeCreate && (
          <SocialLink className="sp-story" href="/social/stories/create">
            <span className="sp-storyRing">
              <Icon size={24}>{ICONS.add}</Icon>
            </span>
            <span>Your Story</span>
          </SocialLink>
        )}
        {entries.map((entry, i) => (
          <button
            className="sp-story"
            type="button"
            data-member-action={entry.kind}
            key={entry.kind + entry.id}
            onClick={() => setSelected(i)}
            aria-label={`Open ${entry.name} ${entry.kind === "story" ? "Story" : "Flare"}`}
          >
            <span className="sp-storyRing">
              {entry.image ? (
                <img src={entry.image} alt="" />
              ) : (
                <Icon size={24}>{ICONS.video}</Icon>
              )}
            </span>
            <span>{entry.name}</span>
          </button>
        ))}
        {!entries.length && !embedded && (
          <p>No public Stories yet. Check back for the next broadcast.</p>
        )}
      </div>
      {selected !== null && entries[selected] && (
        <PublicViewer entries={entries} initial={selected} close={() => setSelected(null)} />
      )}
    </section>
  );
}
export type ViewerEntry = {
  id: string;
  name: string;
  caption: string;
  image: string;
  kind: "story" | "flare";
  endpoint?: string;
};
export function PublicViewer({
  entries,
  initial = 0,
  bodyClassName = "",
  close,
}: {
  entries: ViewerEntry[];
  initial?: number;
  bodyClassName?: string;
  close: () => void;
}) {
  const openJoin = useOpenJoin();
  const [index, setIndex] = useState(initial),
    [progress, setProgress] = useState(0),
    [paused, setPaused] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    media = useRef<HTMLVideoElement | null>(null),
    gesture = useRef<{ x: number; y: number; at: number } | null>(null);
  const entry = entries[index];
  const move = (delta: number) => {
    const next = index + delta;
    if (next < 0 || next >= entries.length) close();
    else {
      setIndex(next);
      setProgress(0);
    }
  };
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  useEffect(() => {
    if (paused || entry.kind === "story") return;
    const timer = window.setInterval(() => setProgress((value) => Math.min(1, value + 0.01)), 70);
    return () => clearInterval(timer);
  }, [index, paused, entry.kind]);
  useEffect(() => {
    if (progress < 1) return;
    const timer = setTimeout(() => {
      if (index < entries.length - 1) {
        setIndex(index + 1);
        setProgress(0);
      } else close();
    }, 0);
    return () => clearTimeout(timer);
  }, [progress, index, entries.length, close]);
  useEffect(() => {
    const node = dialog.current;
    const update = (event: Event) => {
      const video = event.target;
      if (video instanceof HTMLVideoElement) {
        media.current = video;
        if (video.duration > 0) setProgress(video.currentTime / video.duration);
      }
    };
    node?.addEventListener("timeupdate", update, true);
    return () => node?.removeEventListener("timeupdate", update, true);
  }, [index]);
  const hold = (value: boolean) => {
    setPaused(value);
    if (value) media.current?.pause();
    else if (media.current) void media.current.play().catch(() => {});
  };
  return (
    <dialog
      ref={dialog}
      className="sp-viewer"
      onClose={close}
      aria-label={`${entry.name} ${entry.kind}`}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          move(1);
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          move(-1);
        }
      }}
    >
      <div className={"sp-viewerBody " + bodyClassName}>
        <div className="sp-progress" aria-label="Playback progress">
          {entries.map((e, i) => (
            <progress key={e.id} max={1} value={i < index ? 1 : i === index ? progress : 0} />
          ))}
        </div>
        <header className="sp-viewerHead">
          <Avatar name={entry.name} verified />
          <strong>{entry.name}</strong>
          <button
            type="button"
            aria-label={paused ? "Resume" : "Pause"}
            onClick={() => hold(!paused)}
          >
            {paused ? "Play" : "Pause"}
          </button>
          <button type="button" aria-label="Close viewer" onClick={close}>
            <Icon size={24}>{ICONS.close}</Icon>
          </button>
        </header>
        <div
          className="sp-viewerMedia"
          onContextMenu={(e) => e.preventDefault()}
          data-kind={entry.kind}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("button,a,input")) return;
            gesture.current = { x: e.clientX, y: e.clientY, at: Date.now() };
            e.currentTarget.setPointerCapture(e.pointerId);
            hold(true);
          }}
          onPointerUp={(e) => {
            const start = gesture.current;
            gesture.current = null;
            hold(false);
            if (!start) return;
            const dx = e.clientX - start.x,
              dy = e.clientY - start.y;
            if (Math.abs(dx) > 50 || Math.abs(dy) > 60)
              move((Math.abs(dx) > Math.abs(dy) ? dx : dy) < 0 ? 1 : -1);
            else if (Date.now() - start.at < 250)
              move(
                e.clientX <
                  e.currentTarget.getBoundingClientRect().left + e.currentTarget.clientWidth / 2
                  ? -1
                  : 1,
              );
          }}
          onPointerCancel={() => {
            gesture.current = null;
            hold(false);
          }}
        >
          {entry.endpoint && openJoin ? (
            <div className="sp-storyAccess">
              {entry.image && <img src={entry.image} alt={entry.caption} draggable={false} />}
              <div>
                <p>This Story is for members.</p>
                <button type="button" className="sx-btn primary" onClick={openJoin}>
                  Sign in to watch
                </button>
              </div>
            </div>
          ) : entry.endpoint ? (
            <FilmPlayer
              className="sp-storyPlayer"
              key={entry.id}
              title={entry.caption || entry.name}
              endpoint={entry.endpoint}
              poster={entry.image}
              startOnMount
            />
          ) : (
            <img src={entry.image} alt={entry.caption} draggable={false} />
          )}
        </div>
        <p className="sp-viewerCaption">{entry.caption}</p>
        <div className="sp-viewerNav">
          <button type="button" onClick={() => move(-1)} aria-label="Previous post">
            <Icon size={24}>{ICONS.back}</Icon>
          </button>
          <span>
            {index + 1} / {entries.length}
          </span>
          <button type="button" onClick={() => move(1)} aria-label="Next post">
            <Icon size={24}>
              <path d="M9 5 16 12l-7 7" />
            </Icon>
          </button>
        </div>
      </div>
    </dialog>
  );
}
