"use client";

import React from "react";
import { useCardCarousel } from "./ui/use-card-carousel";
import { Glyph } from "./ui/glyph";
import Link from "./visitor-navigation";
import { visibleHomeMedia, type HomeMediaRecord } from "../lib/domain/home-editorial";
import { emptyHomeNewsFeed, type HomeNewsFeed, type HomeNewsStory } from "../lib/domain/home-news";
import type { CalendarEvent } from "../lib/domain/calendar";
import type { HomepageContent } from "../lib/domain/homepage";
import { FilmPlayer } from "./homepage/film-player";
import { AgeGateBoundary } from "./age-gate";
import { CalendarShowcase } from "./calendar/calendar-showcase";
import { LiveBroadcastTrailer, isDirectVideoUrl } from "./homepage/live-broadcast-trailer";
import { TngoActionIcon, type TngoActionKind } from "./ui/tngo-action-icons";
import { hasCustomerSession, subscribeCustomerSession } from "../lib/client/customer-session";
import "./editorial/editorial.css";
import "./homepage/home-redesign.css";

export type HomepageBrandSummary = {
  slug: string;
  name: string;
  channelPath: string;
  hero?: {
    image?: string;
    alt?: string;
  };
};

const ACADEMY_TRACKS = [
  {
    slug: "firearms-101",
    slot: "academy-firearms-101",
    title: "Firearms 101",
  },
  {
    slug: "sport-shooting",
    slot: "academy-sport-shooting",
    title: "Sport Shooting",
  },
  {
    slug: "skills-and-training",
    slot: "academy-skills-and-training",
    title: "Skills & Training",
  },
  {
    slug: "advanced-skills",
    slot: "academy-advanced-skills",
    title: "Advanced Skills",
  },
  {
    slug: "gunsmith",
    slot: "academy-gunsmith",
    title: "Gunsmith",
  },
] as const;

const NEWS_DESKS = [
  {
    title: "Sport Shooting",
    desc: "Competition coverage across PRS, NRL, 3-Gun, IPSC, and Clay Shooting.",
    href: "/news#sport",
  },
  {
    title: "Brand Spotlight",
    desc: "New product launches, technical field testing, and engineering dispatches.",
    href: "/news#brand-spotlight",
  },
  {
    title: "Industry Watch",
    desc: "Trade show reporting, manufacturing updates, and policy briefs.",
    href: "/news#industry-watch",
  },
] as const;

function formatDate(iso: string): string {
  if (!iso) return "";
  const parsed = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed
    .toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    })
    .toUpperCase();
}

const SOCIAL_ACTIONS: readonly TngoActionKind[] = ["hit", "miss", "flip", "bunker"];
const PHONE_TABS = ["Flares", "Stories", "Chat"] as const;
const PRIVACY = [
  {
    title: "True Privacy",
    text: "Private 1-on-1 DMs and Squad chats are locked on your device before they leave it, and open only on the devices of the people you write to. The locks are built to hold against quantum computers too (MLS with ML-KEM-768 and ML-DSA-44).",
    more: "TNGO cannot read your private messages, and your chat history stays on your own devices. Our servers only pass on sealed messages, and delete each one once every device has it, or after 14 days.",
  },
  {
    title: "User Safety",
    text: "Verify anyone’s cryptographic safety fingerprint, set disappearing timers (24h or 7d), and if you ever report an abusive message, only the single message you explicitly choose is shared with moderation — never the rest of your chat.",
  },
  {
    title: "Offsite Encryption",
    text: "Your email and contact number are never stored in our social database and are never visible to moderators, support staff, or general employees — they’re encrypted at rest in an isolated offsite vault.",
  },
  {
    title: "Zero Tracking",
    text: "No trackers, scraping or location tracking. TNGO is built to the privacy standards expected by our customers and governments alike.",
    more: "No ad trackers, no contact-list scraping, no background location tracking, no Android cloud backup of your private keys, and real in-app account deletion that deletes your keys.",
  },
];

function brandPriority(brand: HomepageBrandSummary) {
  const rank = ["pof", "keltec", "archon", "mdt"].findIndex((prefix) =>
    [brand.slug, brand.name].some((value) =>
      value
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "")
        .startsWith(prefix),
    ),
  );
  return rank < 0 ? 4 : rank;
}

function PrivacyTabs() {
  const [active, select] = React.useState(0);
  return (
    <>
      <div className="homePrivacyTabs" role="group" aria-label="Social privacy">
        {PRIVACY.map(({ title }, index) => (
          <button
            key={title}
            type="button"
            aria-pressed={active === index}
            aria-controls={"privacy-" + index}
            onClick={() => select(index)}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="homePrivacyPanels">
        {PRIVACY.map(({ title, text, more }, index) => (
          <div key={title} id={"privacy-" + index} aria-hidden={active !== index}>
            <p>{text}</p>
            {more && <p>{more}</p>}
          </div>
        ))}
      </div>
    </>
  );
}

function ChatPreview() {
  const [answered, setAnswered] = React.useState(false);
  return (
    <div className="homeChat">
      <strong>Range Squad</strong>
      <span className="homeChatNotice">
        Only this Squad can read these end-to-end encrypted messages.
      </span>
      <span className="homeChatBubble">Who’s going to Ghost Hunter?</span>
      <span className="homeChatBubble homeChatSent">I’ll be at Gunsite on Friday.</span>
      <span className="homeChatBubble">Meet at the range?</span>
      {answered && (
        <span className="homeChatBubble homeChatSent" aria-live="polite">
          See you there!
        </span>
      )}
      <button type="button" onClick={() => setAnswered(!answered)}>
        {answered ? "Reset chat" : "Reply · See you there!"}
      </button>
    </div>
  );
}

const STORIES_MOBILE_VIDEO = "/homepage/stories-mobile.mp4";

function LazyAutoplayVideo({
  src,
  poster,
  label,
  fit = "contain",
  showControls = true,
}: {
  src: string;
  poster?: string;
  label: string;
  fit?: "contain" | "cover";
  showControls?: boolean;
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [activated, setActivated] = React.useState(false);

  React.useEffect(() => {
    const el = videoRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setActivated(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting) {
          setActivated(true);
          if (el.paused) void el.play().catch(() => {});
        } else if (!el.paused) {
          el.pause();
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [src]);

  return (
    <video
      ref={videoRef}
      key={src}
      src={activated ? src : undefined}
      poster={poster}
      autoPlay={activated}
      muted
      loop
      playsInline
      controls={showControls}
      preload={activated ? "metadata" : "none"}
      aria-label={label}
      className={fit === "cover" ? "h-full w-full object-cover" : "homeFlaresMedia"}
    />
  );
}

function SlotVisual({
  record,
  videoSrc,
  fallbackLabel,
  aspectClass = "aspect-video",
  priority = false,
  fit = "contain",
  showControls = true,
}: {
  record?: HomeMediaRecord;
  videoSrc?: string;
  fallbackLabel: string;
  aspectClass?: string;
  priority?: boolean;
  fit?: "contain" | "cover";
  showControls?: boolean;
}) {
  if (record?.playbackEndpoint) {
    return (
      <div className={`relative ${aspectClass} overflow-hidden bg-tv-ink`}>
        <FilmPlayer
          title={record.title || fallbackLabel}
          endpoint={record.playbackEndpoint}
          poster={record.image || undefined}
          priorityPoster={priority}
        />
      </div>
    );
  }
  const directVideoSrc =
    videoSrc || (record?.image && isDirectVideoUrl(record.image) ? record.image : undefined);
  const posterImage = record?.image && !isDirectVideoUrl(record.image) ? record.image : undefined;
  if (directVideoSrc) {
    return (
      <div className={`relative ${aspectClass} overflow-hidden bg-tv-ink`}>
        <LazyAutoplayVideo
          src={directVideoSrc}
          poster={posterImage}
          label={record?.alt || record?.title || fallbackLabel}
          fit={fit}
          showControls={showControls}
        />
      </div>
    );
  }
  if (posterImage) {
    return (
      <div className={`relative ${aspectClass} overflow-hidden bg-tv-ink`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={posterImage}
          srcSet={record?.srcSet ?? `${posterImage} 1x`}
          alt={record?.alt || record?.title || fallbackLabel}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          draggable={false}
          className={fit === "cover" ? "h-full w-full object-cover" : "homeFlaresMedia"}
        />
      </div>
    );
  }
  return (
    <div
      className={`homeCardBackdrop relative ${aspectClass} overflow-hidden`}
      aria-hidden="true"
    />
  );
}

function NewsStoryRow({ story }: { story: HomeNewsStory }) {
  return (
    <article className="homeNewsRow">
      <Link prefetch={false} href={story.href} className="homeNewsThumb">
        {story.image ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={story.image}
            srcSet={story.srcSet ?? `${story.image} 1x`}
            alt={story.alt || story.headline}
            loading="lazy"
            className="homeNewsThumbImg"
          />
        ) : (
          <div className="homeCardBackdrop h-full w-full" aria-hidden="true" />
        )}
      </Link>
      <div className="homeNewsRowBody">
        <h3 className="homeNewsRowTitle">
          <Link prefetch={false} href={story.href}>
            {story.headline}
          </Link>
        </h3>
        <p className="homeNewsRowDate">{formatDate(story.date)}</p>
        {story.blurb ? <p className="homeNewsRowExcerpt">{story.blurb}</p> : null}
      </div>
    </article>
  );
}

function customSectionTitle(
  section: HomepageContent["sections"][number] | undefined,
  defaultName: string,
): string {
  const value = section?.title?.trim() ?? "";
  if (!value || value === defaultName) return "";
  return value;
}

function sectionImageRecord(
  slot: string,
  section: HomepageContent["sections"][number] | undefined,
): HomeMediaRecord | undefined {
  const src = section?.image?.src?.trim();
  if (!src) return undefined;
  return {
    slot,
    image: src,
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: section?.title?.trim() || "",
    alt: section?.image?.alt?.trim() || section?.title?.trim() || slot,
    href: "",
    published: 1,
  };
}

const DEFAULT_HOME_MEDIA: readonly HomeMediaRecord[] = [
  {
    slot: "hero",
    image: "/homepage/hero.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "",
    alt: "TNGO.TV — Built for Independence. Built for Freedom. Built for Shooters.",
    href: "/watch",
    published: 1,
  },
  {
    slot: "intro",
    image: "/news/launch/austin-buschman-2026-prs-champion.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "",
    alt: "Austin Buschman — 2026 PRS Champion Player Spotlight",
    href: "/news/austin-buschman-2026-prs-champion-profile",
    published: 1,
  },
  {
    slot: "product-spotlight",
    image: "/news/launch/proof-research-pxt-barrels.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Product Spotlight",
    alt: "PROOF Research PXT Barrel Technology on TNGO.TV",
    href: "/news/proof-research-pxt-barrels",
    published: 1,
  },
  {
    slot: "academy-firearms-101",
    image: "/homepage/academy-firearms-101.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Firearms 101",
    alt: "TNGO TV Firearms 101",
    href: "",
    published: 1,
  },
  {
    slot: "academy-skills-and-training",
    image: "/homepage/academy-skills-and-training.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Skills & Training",
    alt: "Instructor in safety glasses holding cartridges at a range bench with three rifles",
    href: "",
    published: 1,
  },
  {
    slot: "academy-sport-shooting",
    image: "/homepage/academy-sport-shooting.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Sport Shooting",
    alt: "Woman in ear and eye protection aiming a carbine on an outdoor range",
    href: "",
    published: 1,
  },
  {
    slot: "academy-advanced-skills",
    image: "/homepage/academy-advanced-skills.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Advanced Skills",
    alt: "TNGO TV Advance Skills and Training",
    href: "",
    published: 1,
  },
  {
    slot: "flares",
    image: "/homepage/pof-flare.webp",
    muxPlaybackId: null,
    width: 1080,
    height: 1350,
    title: "POF USA Flare",
    alt: "POF USA Revolution Flare on TNGO Social",
    href: "/social",
    published: 1,
  },
  {
    slot: "stories-mobile",
    image: "/homepage/stories-mobile-poster.webp",
    muxPlaybackId: null,
    width: 1080,
    height: 1920,
    title: "Archon Firearms Story",
    alt: "Archon Firearms vertical 9:16 Story on TNGO Social",
    href: "/social",
    published: 1,
  },
  {
    slot: "academy-gunsmith",
    image: "/homepage/academy-gunsmith.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Gunsmith",
    alt: "Carbine on a workbench in front of tool drawers and screwdrivers",
    href: "",
    published: 1,
  },
];

export function HomepageView(props: {
  content: HomepageContent;
  media?: readonly HomeMediaRecord[];
  news?: HomeNewsFeed;
  events?: readonly CalendarEvent[];
  brands?: readonly HomepageBrandSummary[];
  preview?: boolean;
}) {
  // Members never see "Join TNGO": the session cookie is read after hydration.
  const signedIn = React.useSyncExternalStore(
    subscribeCustomerSession,
    hasCustomerSession,
    () => false,
  );
  const [socialTab, setSocialTab] = React.useState(0);
  const [reactions, setReactions] = React.useState(() =>
    PHONE_TABS.map(() => ({ hit: false, miss: false, flip: false, bunker: false })),
  );
  function toggleAction(kind: TngoActionKind) {
    setReactions((previous) =>
      previous.map((state, index) => {
        if (index !== socialTab) return state;
        const updated = { ...state, [kind]: !state[kind] };
        if (kind === "hit") updated.miss = false;
        if (kind === "miss") updated.hit = false;
        return updated;
      }),
    );
  }

  const phoneSwipeRef = React.useRef<{ id: number; x: number; y: number } | null>(null);

  function onPhonePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (event.target instanceof Element && event.target.closest("a, button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    phoneSwipeRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function onPhonePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = phoneSwipeRef.current;
    phoneSwipeRef.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
      setSocialTab((index) => (index + (dx < 0 ? 1 : -1) + PHONE_TABS.length) % PHONE_TABS.length);
    }
  }

  function onPhoneKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
    );
    const currentIndex = tabs.indexOf(event.target as HTMLButtonElement);
    if (currentIndex < 0) return;
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (currentIndex + direction + tabs.length) % tabs.length;
    setSocialTab(nextIndex);
    tabs[nextIndex].focus();
  }

  const sectionById = new Map((props.content?.sections ?? []).map((sec) => [sec.id, sec]));
  const heroSection = sectionById.get("hero");
  const brandsSection = sectionById.get("brands");
  const academySection = sectionById.get("academy");
  const eventsSection = sectionById.get("events");
  const newsSection = sectionById.get("news");

  const visibleMedia = visibleHomeMedia(props.media ?? []);
  const d1SlotMap = new Map(visibleMedia.map((item) => [item.slot, item]));
  const defaultSlotMap = new Map(DEFAULT_HOME_MEDIA.map((item) => [item.slot, item]));
  const slotMap = new Map<string, HomeMediaRecord>([...defaultSlotMap, ...d1SlotMap]);

  const heroRecord =
    d1SlotMap.get("hero") ?? sectionImageRecord("hero", heroSection) ?? defaultSlotMap.get("hero");
  const introRecord =
    d1SlotMap.get("intro") ??
    sectionImageRecord("intro", eventsSection) ??
    defaultSlotMap.get("intro");
  const productSpotlightRecord =
    d1SlotMap.get("product-spotlight") ?? defaultSlotMap.get("product-spotlight");
  const channelBrandsRecord = d1SlotMap.get("channel-brands");
  const appScreenRecord = d1SlotMap.get("app-screen");

  const appDownloadSlots = (["app-icon", "app-store", "google-play"] as const)
    .map((slot) => d1SlotMap.get(slot))
    .filter((item): item is HomeMediaRecord => Boolean(item && item.href));

  const heroTitleCustom = heroRecord?.title || customSectionTitle(heroSection, "Card wheel");
  const heroKicker = heroSection?.label?.trim();
  const heroIntro =
    heroSection?.text?.trim() ||
    "Live sport shooting broadcasts, official Brand Channels, and independent industry coverage.";

  const publishedBrands = (props.brands ?? [])
    .filter((brand) => brand.slug !== "proof-research")
    .sort((a, b) => brandPriority(a) - brandPriority(b));
  const brands = useCardCarousel(publishedBrands.length);
  const feed = props.news ?? emptyHomeNewsFeed();
  const events = (props.events ?? []).filter((event) => /^2027-0[12]-/.test(event.date));

  return (
    <div id="home-exact" className="tv-surface">
      <AgeGateBoundary />

      <main id="main-content">
        {/* 1. FULL-BLEED CINEMATIC HERO (MATCHES /WATCH BROADCAST QUALITY) */}
        <section className="edHomeHero homeHeroBand" aria-label="TNGO TV">
          {heroRecord ? (
            <div className="homeHeroBackdrop" aria-hidden="true">
              {heroRecord.playbackEndpoint || isDirectVideoUrl(heroRecord.image) ? (
                <SlotVisual
                  record={heroRecord}
                  fallbackLabel="TNGO Broadcast Feature"
                  aspectClass="h-full w-full"
                  priority
                />
              ) : heroRecord.image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={heroRecord.image}
                  srcSet={heroRecord.srcSet ?? `${heroRecord.image} 1x`}
                  alt=""
                  loading="eager"
                  fetchPriority="high"
                  className="homeHeroBackdropImg"
                />
              ) : null}
              <div className="homeHeroScrim" />
            </div>
          ) : null}

          <div className="tv-container">
            <div className="homeHeroInner">
              {heroKicker && <p className="homeHeroKicker">{heroKicker}</p>}

              <h1 className="homeHeroTitle">
                {heroTitleCustom ? (
                  heroTitleCustom.split(/\r?\n/).map((line, idx, all) => (
                    <span
                      key={`${line}-${idx}`}
                      className={
                        idx === all.length - 1 && all.length > 1 ? "block homeHeroAccent" : "block"
                      }
                    >
                      {line}
                    </span>
                  ))
                ) : (
                  <>
                    <span className="block">Built for Independence.</span>
                    <span className="block">Built for Freedom.</span>
                    <span className="block homeHeroAccent">Built for Shooters.</span>
                  </>
                )}
              </h1>

              <p className="homeHeroCopy">{heroIntro}</p>

              <div className="homeHeroActions">
                {signedIn ? null : (
                  <Link prefetch={false} href="/sign-up" className="tv-btn-lime">
                    Join TNGO
                  </Link>
                )}
                <Link
                  prefetch={false}
                  href="/watch"
                  className={signedIn ? "tv-btn-lime" : "tv-btn-ghost"}
                >
                  Watch Now
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="homeIntro homeBandLight" aria-label="About TNGO">
          <div className="tv-container homeIntroGrid">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/homepage/intro.webp"
              alt="Watching TNGO TV on a laptop at a worksite"
              width={1440}
              height={960}
            />
            <div>
              <p>
                <strong>TNGO</strong> (pronounced TANG-goh, US IPA: /ˈtæŋɡoʊ/) is a multi-year
                project culminating in what will become the largest dedicated firearms, hunting and
                adventure media platform in the world.
              </p>
              <p>
                Designed and engineered to be completely independent, with multiple servers, backup
                servers, security protocols and more to prevent any form of collusion by current
                social media conglomerates to stifle the rights and independence of lawfully armed
                citizens across the world.
              </p>
            </div>
          </div>
        </section>
        {/* 1B. LIVE BROADCASTS STAGE (FITS ONE WIDESCREEN LAPTOP VIEWPORT WITH ZERO SCROLL) */}
        <LiveBroadcastTrailer record={d1SlotMap.get("live-broadcast-trailer")} mode="home" />

        {/* 2B. TNGO SOCIAL PLATFORM INTERACTIVE SHOWCASE */}
        <section id="flares-app" className="homeBand homeBandLight">
          <div className="tv-container">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-6">
                <h2 className="homeBandTitle">TNGO Social</h2>
                <p className="homeFlaresCopy">
                  Streaming on demand, live broadcasts and live shopping on the one side with
                  Flares, Stories, a fully serviced online store and Encrypted Chat on the other.
                </p>
                <p className="homeFlaresCopy">
                  <strong>This is TNGO.</strong>
                </p>
                <PrivacyTabs />
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link prefetch={false} href="/social" className="tv-btn-lime">
                    Open TNGO Social
                  </Link>
                  {!signedIn && (
                    <span className="homeSignupDate">Sign up from 1 February 2027</span>
                  )}
                </div>

                {appDownloadSlots.length > 0 ? (
                  <div className="homeAppBadges mt-6">
                    {appDownloadSlots.map((badge) => (
                      <Link
                        key={badge.slot}
                        prefetch={false}
                        href={badge.href}
                        section="homepage"
                        data-slot={badge.slot}
                      >
                        {badge.image ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={badge.image}
                            alt={badge.alt || badge.title || badge.slot}
                            className="h-full w-auto object-contain"
                          />
                        ) : (
                          <span className="tv-btn-ghost">{badge.title || badge.slot}</span>
                        )}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* Interactive Social Phone Preview — realistic flagship phone hardware mockup */}
              <div className="lg:col-span-6">
                <div className="homeFlaresDeviceWrap">
                  <div
                    className="homeFlaresDevice select-none"
                    role="region"
                    aria-label="Interactive TNGO Social phone preview"
                    onDragStart={(event) => event.preventDefault()}
                    onPointerDown={onPhonePointerDown}
                    onPointerUp={onPhonePointerUp}
                    onPointerCancel={() => {
                      phoneSwipeRef.current = null;
                    }}
                  >
                    <span className="homeFlaresHwBtn homeFlaresHwMute" aria-hidden="true" />
                    <span className="homeFlaresHwBtn homeFlaresHwVolUp" aria-hidden="true" />
                    <span className="homeFlaresHwBtn homeFlaresHwVolDown" aria-hidden="true" />
                    <span className="homeFlaresHwBtn homeFlaresHwPower" aria-hidden="true" />

                    <div className="homeFlaresScreen">
                      <div className="homeFlaresStatusBar" aria-hidden="true">
                        <span className="homeFlaresStatusTime">9:41</span>
                        <span className="homeFlaresIsland">
                          <span className="homeFlaresCamera" />
                        </span>
                        <span className="homeFlaresStatusIcons">
                          <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor">
                            <rect x="0" y="7" width="2.5" height="4" rx="0.8" />
                            <rect x="4" y="5" width="2.5" height="6" rx="0.8" />
                            <rect x="8" y="2.5" width="2.5" height="8.5" rx="0.8" />
                            <rect x="12" y="0" width="2.5" height="11" rx="0.8" />
                          </svg>
                          <svg width="22" height="11" viewBox="0 0 22 11" fill="none">
                            <rect
                              x="0.75"
                              y="0.75"
                              width="18"
                              height="9.5"
                              rx="2.5"
                              stroke="currentColor"
                              strokeWidth="1.2"
                            />
                            <rect x="2.5" y="2.5" width="14.5" height="6" rx="1.2" fill="#C6D92C" />
                            <path
                              d="M20.2 3.6V7.4"
                              stroke="currentColor"
                              strokeWidth="1.4"
                              strokeLinecap="round"
                            />
                          </svg>
                        </span>
                      </div>

                      <div
                        className="homeFlaresTabs"
                        role="tablist"
                        aria-label="TNGO Social"
                        onKeyDown={onPhoneKeyDown}
                      >
                        {PHONE_TABS.map((name, i) => (
                          <button
                            key={name}
                            type="button"
                            role="tab"
                            id={"phone-" + name}
                            aria-controls="flares-phone-panel"
                            aria-selected={socialTab === i}
                            tabIndex={socialTab === i ? 0 : -1}
                            onClick={() => setSocialTab(i)}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                      <div
                        className="homePhonePanel"
                        id="flares-phone-panel"
                        role="tabpanel"
                        aria-labelledby={"phone-" + PHONE_TABS[socialTab]}
                      >
                        {socialTab === 2 ? (
                          <ChatPreview />
                        ) : (
                          <>
                            {socialTab === 0 ? (
                              <div className="homeFlarePost">
                                <strong>POF USA</strong>
                                <SlotVisual
                                  record={slotMap.get("flares")}
                                  aspectClass="aspect-[4/5]"
                                  fallbackLabel="POF USA Flare"
                                />
                              </div>
                            ) : (
                              <SlotVisual
                                record={
                                  d1SlotMap.get("stories") ??
                                  appScreenRecord ??
                                  defaultSlotMap.get("stories-mobile")
                                }
                                videoSrc={
                                  d1SlotMap.has("stories") ? undefined : STORIES_MOBILE_VIDEO
                                }
                                fallbackLabel="Archon Firearms Story"
                                aspectClass="h-full w-full"
                                showControls={true}
                              />
                            )}
                            <div className="homeFlaresActionBar">
                              {SOCIAL_ACTIONS.map((kind) => {
                                const active = reactions[socialTab][kind];
                                return (
                                  <button
                                    key={kind}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => toggleAction(kind)}
                                  >
                                    <TngoActionIcon size={18} kind={kind} active={active} />
                                    {kind}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                      <div className="homeFlaresHomeIndicator" aria-hidden="true">
                        <span className="homeFlaresHomePill" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Brand channels */}
        <section id="channels" className="homeBand homeBandPanel">
          <div className="tv-container">
            <div className="homeBandHead">
              <div>
                <h2 className="homeBandTitle">
                  {customSectionTitle(brandsSection, "Brands") || "Brand Channels Begin Loading"}
                </h2>
              </div>
              <div className="homeBandActions">
                <Link prefetch={false} href="/watch" className="tv-btn-lime !min-h-[40px] !text-sm">
                  Watch Originals
                </Link>
                <Link
                  prefetch={false}
                  href="/brands"
                  className="tv-btn-ghost !min-h-[40px] !text-sm"
                >
                  All Brand Channels
                </Link>
                {brands.last > 0 && (
                  <div className="homeBrandControls">
                    <button
                      type="button"
                      aria-label="Previous brand"
                      disabled={brands.first === 0}
                      onClick={() => brands.move(-1)}
                    >
                      <Glyph name="left" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next brand"
                      disabled={brands.first === brands.last}
                      onClick={() => brands.move(1)}
                    >
                      <Glyph name="right" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div {...brands.rail} className="tv-cardRow homeStreamGrid" aria-label="Brand Channels">
              {publishedBrands.map((brand, index) => {
                const imgSrc =
                  brand.slug === "pof-usa" &&
                  channelBrandsRecord?.image &&
                  !isDirectVideoUrl(channelBrandsRecord.image)
                    ? channelBrandsRecord.image
                    : brand.hero?.image;
                const imgAlt = brand.hero?.alt || `${brand.name} Brand Channel`;
                return (
                  <Link
                    key={brand.slug}
                    prefetch={false}
                    href={brand.channelPath}
                    className="homeStreamCard"
                    inert={brands.outside(index)}
                  >
                    <div>
                      <div className="homeStreamFrame">
                        {imgSrc ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={imgSrc} alt={imgAlt} loading="lazy" className="homeStreamImg" />
                        ) : (
                          <div className="homeCardBackdrop h-full" aria-hidden="true" />
                        )}
                      </div>
                      <div className="homeStreamBody">
                        <span className="homeStreamTag">BRAND CHANNEL</span>
                        <h3 className="homeStreamName">{brand.name}</h3>
                      </div>
                    </div>
                    <span className="homeStreamCta">
                      <span>Open Channel</span>
                      <span aria-hidden="true">→</span>
                    </span>
                  </Link>
                );
              })}
            </div>

            {publishedBrands.length === 0 ? (
              <p className="homeChannelEmpty">
                Approved Brand Channels will appear here when published.
              </p>
            ) : null}
          </div>
        </section>

        {/* Latest news */}
        <section id="news" className="homeBand homeBandLight homeNewsBand">
          <div className="tv-container">
            <div className="homeBandHead">
              <div>
                <h2 className="homeBandTitle">
                  {customSectionTitle(newsSection, "News") || "LATEST NEWS"}
                </h2>
              </div>
              <div className="homeDeskLinks">
                <Link prefetch={false} href="/news#monday-muse" className="homeDeskLink">
                  Monday Muse
                </Link>
                <Link prefetch={false} href="/news#sport" className="homeDeskLink">
                  Sport Shooting
                </Link>
                <Link prefetch={false} href="/news#brand-spotlight" className="homeDeskLink">
                  Product Spotlights
                </Link>
                <Link prefetch={false} href="/news#industry-watch" className="homeDeskLink">
                  Industry Watch
                </Link>
                <Link prefetch={false} href="/news" className="tv-btn-ghost !min-h-[36px] !text-sm">
                  View All News
                </Link>
              </div>
            </div>

            {(() => {
              const proofStory: HomeNewsStory = {
                slug: "proof-research-pxt-barrels",
                series: "products",
                headline:
                  "PROOF Research PXT Barrels: What Exponential Twist Rifling Actually Does",
                blurb:
                  "Extreme progressive gain-twist rifling, a multi-radius land profile, and a U.S. Army DEVCOM CRADA for 80,000+ psi barrels—what testing proves and what still needs proof.",
                date: "2026-12-17",
                href: "/news/proof-research-pxt-barrels",
                image:
                  productSpotlightRecord?.image || "/news/launch/proof-research-pxt-barrels.webp",
                srcSet: productSpotlightRecord?.srcSet,
                alt: productSpotlightRecord?.alt || "PROOF Research PXT Barrels",
              };
              const feedStories = [...(feed.lead ? [feed.lead] : []), ...feed.side].filter(
                (story) =>
                  story.slug !== "austin-buschman-2026-prs-champion-profile" &&
                  story.slug !== "proof-research-pxt-barrels",
              );
              const lead = feedStories[0];
              const sideStories: HomeNewsStory[] = [proofStory, ...feedStories.slice(1, 3)];
              if (lead)
                sideStories.splice(1, 0, {
                  slug: "austin-buschman-2026-prs-champion-profile",
                  series: "sport",
                  headline: "Austin Buschman: The Left-Handed Engineer Who Ran the Table",
                  date: "2026-12-17",
                  href: "/news/austin-buschman-2026-prs-champion-profile",
                  image: introRecord?.image ?? null,
                  alt: introRecord?.alt || "Austin Buschman",
                });
              const leadImage = lead ? lead.image : introRecord?.image;
              const leadHref = lead?.href ?? "/news/austin-buschman-2026-prs-champion-profile";

              return (
                <>
                  <div className="homeNewsGrid">
                    {/* LEFT COLUMN: Lead Editorial Feature */}
                    <article className="homeNewsLead">
                      <Link prefetch={false} href={leadHref} className="homeNewsLeadMedia">
                        {leadImage ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={leadImage}
                            srcSet={lead ? lead.srcSet : introRecord?.srcSet}
                            alt={
                              lead?.alt ||
                              introRecord?.alt ||
                              "Austin Buschman — 2026 PRS Champion shooting left-handed"
                            }
                            loading="lazy"
                            className="homeNewsLeadImg"
                          />
                        ) : (
                          <div className="homeCardBackdrop h-full w-full" aria-hidden="true" />
                        )}
                      </Link>
                      <h3 className="homeNewsLeadTitle">
                        <Link prefetch={false} href={leadHref}>
                          {lead?.headline ??
                            "Austin Buschman: The Left-Handed Engineer Who Ran the Table"}
                        </Link>
                      </h3>
                      <p className="homeNewsLeadDate">
                        {lead
                          ? formatDate(lead.date) +
                            (lead.series === "monday-muse" ? " · MONDAY MUSE" : "")
                          : "DEC 17, 2026 · PLAYER SPOTLIGHT · 2026 PRS CHAMPION"}
                      </p>
                      <p className="homeNewsLeadCopy">
                        {lead
                          ? lead.blurb
                          : "A perfect 500-point season, a second Golden Bullet, and a third straight IPRF world title—from a shooter who relearned the rifle on his weak side."}
                      </p>
                      <div className="homeNewsLeadActions">
                        <Link prefetch={false} href={leadHref} className="tv-btn-lime">
                          Read Article
                        </Link>
                      </div>
                    </article>

                    {/* RIGHT COLUMN: 3 Spacious Stacked Editorial Rows (Zero Duplicates) */}
                    <div className="homeNewsStack">
                      {sideStories.slice(0, 3).map((story) => (
                        <NewsStoryRow key={story.slug} story={story} />
                      ))}
                    </div>
                  </div>

                  {feedStories.length === 0 ? (
                    <div className="mt-10 grid grid-cols-1 gap-4 border-t border-tv-line pt-8 md:grid-cols-3">
                      {NEWS_DESKS.map((desk) => (
                        <Link
                          key={desk.title}
                          prefetch={false}
                          href={desk.href}
                          section="homepage"
                          className="flex flex-col justify-between border border-tv-line bg-tv-ink p-5 transition-colors hover:border-tv-lime"
                        >
                          <div>
                            <h3 className="mt-1.5 text-base font-bold text-white">{desk.title}</h3>
                            <p className="mt-1.5 text-sm leading-relaxed text-tv-muted">
                              {desk.desc}
                            </p>
                          </div>
                          <span className="mt-4 text-sm font-semibold text-tv-lime">
                            Open Desk →
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </>
              );
            })()}
          </div>
        </section>

        {/* 5A. 2027 SPORTING CALENDAR */}
        <section id="sporting-calendar" className="homeBand tv-surface-light tv-bleedContainer">
          <div className="tv-container">
            <CalendarShowcase mode="home" />

            {events.length > 0 ? (
              <div className="mt-8 border-t border-tv-line pt-6">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-lg font-bold tracking-tight text-white">More events</h3>
                  <span className="text-sm text-tv-lime">{events.length}</span>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {events.slice(0, 3).map((ev) => (
                    <article
                      key={ev.id}
                      className="flex flex-col justify-between border border-tv-line bg-tv-panel"
                    >
                      <div>
                        <div className="relative aspect-video overflow-hidden border-b border-tv-line bg-tv-ink">
                          {ev.image ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={ev.image}
                              alt={ev.name}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <div className="homeCardBackdrop h-full w-full" aria-hidden="true" />
                          )}
                        </div>
                        <div className="p-4">
                          <p className="text-sm font-semibold text-tv-lime">
                            {formatDate(ev.date)}
                            {ev.discipline ? ` · ${ev.discipline.toUpperCase()}` : ""}
                          </p>
                          <h4 className="mt-1.5 text-base font-bold leading-snug text-white">
                            {ev.name}
                          </h4>
                          {ev.location ? (
                            <p className="mt-1 text-sm text-tv-muted">{ev.location}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className="border-t border-tv-line px-4 py-3">
                        <Link
                          prefetch={false}
                          href={ev.registrationUrl || ev.link || `/calendar/${ev.id}`}
                          section="homepage"
                          linkType={ev.registrationUrl ? "event_registration" : "org_website"}
                          entityId={ev.registrationUrl ? ev.id : undefined}
                          entityName={ev.registrationUrl ? ev.name : undefined}
                          className="tv-btn-lime w-full !min-h-[40px] !text-sm"
                        >
                          View Event
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* 5B. TNGO ACADEMY COMPACT ACTION BAND — PURE CRISP WHITE, ZERO GREY TILES */}
        <section id="academy" className="homeBand homeBandLight">
          <div className="tv-container">
            <div className="homeBandHead">
              <div>
                <h2 className="homeBandTitle">
                  {customSectionTitle(academySection, "Academy") || "TNGO Academy"}
                </h2>
              </div>
              <div className="homeBandActions">
                <Link
                  prefetch={false}
                  href="/academy"
                  className="tv-btn-lime !min-h-[40px] !text-sm"
                >
                  Explore Courses
                </Link>
                <Link
                  prefetch={false}
                  href="/academy/teach"
                  className="tv-btn-ghost !min-h-[40px] !text-sm"
                >
                  Be an Instructor
                </Link>
              </div>
            </div>

            <div className="homeAcademyGrid">
              {ACADEMY_TRACKS.map((track) => (
                <Link
                  key={track.slug}
                  prefetch={false}
                  href={`/academy/${track.slug}`}
                  className="homeAcademyCard"
                >
                  <div className="homeAcademyMedia">
                    <SlotVisual
                      record={slotMap.get(track.slot)}
                      fallbackLabel={track.title.toUpperCase()}
                      fit="cover"
                    />
                  </div>
                  <div className="homeAcademyBody">
                    <h3 className="homeAcademyTitle">{track.title}</h3>
                    <span className="homeAcademyCta">Explore track →</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
