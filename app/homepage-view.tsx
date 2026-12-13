"use client";

import React from "react";
import Link from "./visitor-navigation";
import { visibleHomeMedia, type HomeMediaRecord } from "../lib/domain/home-editorial";
import { emptyHomeNewsFeed, type HomeNewsFeed, type HomeNewsStory } from "../lib/domain/home-news";
import type { CalendarEvent } from "../lib/domain/calendar";
import type { HomepageContent } from "../lib/domain/homepage";
import { FilmPlayer } from "./homepage/film-player";
import { AgeGateBoundary } from "./age-gate";
import { TngoActionIcon, type TngoActionKind } from "./ui/tngo-action-icons";
import { CalendarShowcase } from "./calendar/calendar-showcase";
import { LiveBroadcastTrailer, isDirectVideoUrl } from "./homepage/live-broadcast-trailer";
import { SocialMultiDeviceStage } from "./homepage/social-multi-device-stage";
import { hasCustomerSession, subscribeCustomerSession } from "../lib/client/customer-session";
import "./editorial/editorial.css";
import "./homepage/home-redesign.css";

const ECOSYSTEM_PILLARS = [
  {
    id: "academy",
    code: "01",
    slot: "channel-academy",
    name: "TNGO Academy",
    tagline: "Academy categories",
    headline: "Explore the Academy",
    description: "Browse Academy categories or apply to teach.",
    ctaLabel: "Explore TNGO Academy",
    ctaHref: "/academy",
  },
  {
    id: "creators",
    code: "02",
    slot: "channel-creators",
    name: "Creators",
    tagline: "Creator information",
    headline: "Creators on TNGO",
    description: "Find information about joining TNGO as a creator.",
    ctaLabel: "Explore Creators",
    ctaHref: "/creators",
  },
  {
    id: "social",
    code: "03",
    slot: "channel-social",
    name: "TNGO Social Platform",
    tagline: "Social & TV screen interaction",
    headline: "Social Built for the Big Screen",
    description:
      "React with Hit, Miss, Flip, and Bunker from your phone while watching on TV. Companion feeds, creator threads, and brand drops synced across every screen.",
    ctaLabel: "Explore TNGO Social",
    ctaHref: "/social",
  },
  {
    id: "brands",
    code: "04",
    slot: "channel-brands",
    name: "For Brands",
    tagline: "Manufacturer channels",
    headline: "Find a brand",
    description: "Browse manufacturer channels and their films.",
    ctaLabel: "Explore For Brands",
    ctaHref: "/brands",
  },
] as const;

const FORMATS = [
  {
    key: "films",
    slot: "films",
    code: "01",
    title: "Films",
    meta: "Widescreen Broadcast",
    body: "Browse full-length films on Watch.",
    href: "/watch",
    cta: "Watch Films",
  },
  {
    key: "stories",
    slot: "stories",
    code: "02",
    title: "Stories",
    meta: "Vertical Video",
    body: "Rapid full-screen vertical video dispatches straight from the range bay, match stage, or workshop.",
    href: "/social/stories",
    cta: "Stories on Social",
  },
  {
    key: "flares",
    slot: "flares",
    code: "03",
    title: "Flares",
    meta: "Photo Posts Only",
    body: "High-resolution static photo posts for rifle builds, target groups, and field logs—kept separate from video.",
    href: "/social",
    cta: "Open Social",
  },
] as const;

const SOCIAL_ACTIONS: ReadonlyArray<{
  kind: TngoActionKind;
  name: string;
  meaning: string;
  desc: string;
}> = [
  { kind: "hit", name: "Hit", meaning: "Like", desc: "For a Like" },
  { kind: "miss", name: "Miss", meaning: "Dislike", desc: "For a dud" },
  { kind: "flip", name: "Flip", meaning: "Share", desc: "Share" },
  { kind: "bunker", name: "Bunker", meaning: "Save", desc: "Save for later" },
];

const OPPORTUNITIES = [
  {
    slot: "opportunity-brands",
    code: "01",
    title: "For Brands",
    body: "Explore the manufacturer channel directory.",
    href: "/brands",
    cta: "Open Brands",
  },
  {
    slot: "opportunity-creators",
    code: "02",
    title: "For Creators",
    body: "Find information about joining TNGO as a creator.",
    href: "/creators",
    cta: "Join as Creator",
  },
  {
    slot: "opportunity-advertise",
    code: "03",
    title: "Advertise",
    body: "Contact TNGO about advertising.",
    href: "/advertise",
    cta: "View Advertising",
  },
] as const;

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

function LazyAutoplayVideo({
  src,
  poster,
  label,
}: {
  src: string;
  poster?: string;
  label: string;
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
      controls
      preload={activated ? "metadata" : "none"}
      aria-label={label}
      className="h-full w-full object-contain"
    />
  );
}

function SlotVisual({
  record,
  videoSrc,
  fallbackLabel,
  aspectClass = "aspect-video",
  priority = false,
}: {
  record?: HomeMediaRecord;
  videoSrc?: string;
  fallbackLabel: string;
  aspectClass?: string;
  priority?: boolean;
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
      <div className={`relative ${aspectClass} overflow-hidden bg-[#080A09]`}>
        <LazyAutoplayVideo
          src={directVideoSrc}
          poster={posterImage}
          label={record?.alt || record?.title || fallbackLabel}
        />
      </div>
    );
  }
  if (record?.image) {
    return (
      <div className={`relative ${aspectClass} overflow-hidden bg-[#080A09]`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={record.image}
          srcSet={record.srcSet ?? `${record.image} 1x`}
          alt={record.alt || record.title || fallbackLabel}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          className="h-full w-full object-contain"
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

function NewsStoryCard({ story, compact = false }: { story: HomeNewsStory; compact?: boolean }) {
  if (compact) {
    return (
      <article className="grid grid-cols-1 gap-4 py-5 first:pt-0 last:pb-0 sm:grid-cols-[196px_1fr] sm:items-start">
        <Link
          prefetch={false}
          href={story.href}
          className="block overflow-hidden border border-tv-line bg-tv-panel"
        >
          {story.image ? (
            <div className="aspect-video overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={story.image}
                srcSet={story.srcSet ?? `${story.image} 1x`}
                alt={story.alt || story.headline}
                loading="lazy"
                className="h-full w-full object-cover object-center"
              />
            </div>
          ) : (
            <div className="homeCardBackdrop aspect-video" aria-hidden="true" />
          )}
        </Link>
        <div className="min-w-0">
          <Link
            prefetch={false}
            href={story.href}
            className="text-base font-bold leading-snug text-white transition-colors hover:text-tv-lime"
          >
            {story.headline}
          </Link>
          <p className="tv-mono mt-1.5 text-[11px] font-semibold text-tv-lime">
            {formatDate(story.date)}
          </p>
        </div>
      </article>
    );
  }
  return (
    <article className="flex flex-col border border-tv-line bg-tv-panel">
      <Link prefetch={false} href={story.href} className="block overflow-hidden">
        {story.image ? (
          <div className="aspect-video overflow-hidden bg-tv-ink">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={story.image}
              srcSet={story.srcSet ?? `${story.image} 1x`}
              alt={story.alt || story.headline}
              loading="lazy"
              className="h-full w-full object-cover object-center"
            />
          </div>
        ) : (
          <div className="homeCardBackdrop aspect-video" aria-hidden="true" />
        )}
      </Link>
      <div className="p-4">
        <p className="tv-mono text-[11px] font-semibold text-tv-lime">{formatDate(story.date)}</p>
        <Link
          prefetch={false}
          href={story.href}
          className="mt-1.5 block text-base font-bold leading-snug text-white transition-colors hover:text-tv-lime"
        >
          {story.headline}
        </Link>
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

const DEFAULT_HOME_VIDEOS: Readonly<Record<string, string>> = {
  "channel-academy": "/homepage/channel-academy.mp4",
  "channel-brands": "/homepage/channel-brands.mp4",
  "channel-creators": "/homepage/channel-creators.mp4",
  films: "/homepage/films.mp4",
  stories: "/homepage/stories.mp4",
  "stories-mobile": "/homepage/stories-mobile.mp4",
};

const DEFAULT_HOME_MEDIA: readonly HomeMediaRecord[] = [
  {
    slot: "hero",
    image: "/homepage/hero.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "",
    alt: "TNGO.TV Independent Broadcast Network",
    href: "",
    published: 1,
  },
  {
    slot: "intro",
    image: "/homepage/featured-athlete.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "",
    alt: "TNGO Featured Athlete",
    href: "",
    published: 1,
  },
  {
    slot: "product-spotlight",
    image: "/homepage/product-spotlight.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Product Spotlight",
    alt: "TNGO Product Spotlight",
    href: "",
    published: 1,
  },
  {
    slot: "films",
    image: "/homepage/films-poster.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Films",
    alt: "TNGO Widescreen Film",
    href: "",
    published: 1,
  },
  {
    slot: "stories",
    image: "/homepage/stories-poster.webp",
    muxPlaybackId: null,
    width: 1080,
    height: 1920,
    title: "Stories",
    alt: "ARCHON Firearms TNGO Story",
    href: "",
    published: 1,
  },
  {
    slot: "stories-mobile",
    image: "/homepage/stories-mobile-poster.webp",
    muxPlaybackId: null,
    width: 1080,
    height: 1920,
    title: "Stories",
    alt: "TNGO TV Home Story Mobile View",
    href: "",
    published: 1,
  },
  {
    slot: "format-flares",
    image: "/homepage/tab-flare.webp",
    muxPlaybackId: null,
    width: 1080,
    height: 1350,
    title: "Flares",
    alt: "TNGO TV Tab Flare",
    href: "",
    published: 1,
  },
  {
    slot: "flares",
    image: "/homepage/flares.webp",
    muxPlaybackId: null,
    width: 1080,
    height: 1350,
    title: "Flares",
    alt: "TNGO Homepage Flare",
    href: "",
    published: 1,
  },
  {
    slot: "channel-academy",
    image: "/homepage/channel-academy-poster.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "TNGO Academy",
    alt: "TNGO Academy Tab",
    href: "",
    published: 1,
  },
  {
    slot: "channel-brands",
    image: "/homepage/channel-brands-poster.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "For Brands",
    alt: "TNGO Brand Tab",
    href: "",
    published: 1,
  },
  {
    slot: "channel-creators",
    image: "/homepage/channel-creators-poster.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Creators",
    alt: "TNGO Creators Tab",
    href: "",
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
    alt: "TNGO TV Skills",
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
    alt: "TNGO TV Sport Shooting",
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
    slot: "academy-gunsmith",
    image: "/homepage/academy-gunsmith.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "Gunsmith",
    alt: "TNGO TV Gunsmith",
    href: "",
    published: 1,
  },
];

export function HomepageView(props: {
  content: HomepageContent;
  media?: readonly HomeMediaRecord[];
  news?: HomeNewsFeed;
  events?: readonly CalendarEvent[];
  preview?: boolean;
}) {
  // Members never see "Join TNGO": the session cookie is read after hydration.
  const signedIn = React.useSyncExternalStore(
    subscribeCustomerSession,
    hasCustomerSession,
    () => false,
  );
  const [activePillarId, setActivePillarId] = React.useState<string>(ECOSYSTEM_PILLARS[0].id);
  const [socialTab, setSocialTab] = React.useState<"posts" | "stories">("posts");
  const [activeReaction, setActiveReaction] = React.useState<"hit" | "miss" | null>(null);
  const [flipped, setFlipped] = React.useState(false);
  const [bunkered, setBunkered] = React.useState(false);

  const sectionById = new Map((props.content?.sections ?? []).map((sec) => [sec.id, sec]));
  const heroSection = sectionById.get("hero");
  const brandsSection = sectionById.get("brands");
  const academySection = sectionById.get("academy");
  const creatorsSection = sectionById.get("creators");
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
  const brandSpotlightRecord =
    d1SlotMap.get("product-spotlight") ??
    d1SlotMap.get("channel-brands") ??
    sectionImageRecord("channel-brands", brandsSection) ??
    defaultSlotMap.get("product-spotlight");
  const appScreenRecord = d1SlotMap.get("app-screen");
  const appDownloadSlots = (["app-icon", "app-store", "google-play"] as const)
    .map((slot) => d1SlotMap.get(slot))
    .filter((item): item is HomeMediaRecord => Boolean(item && item.href));

  const heroTitleCustom = heroRecord?.title || customSectionTitle(heroSection, "Card wheel");
  const heroKicker = heroSection?.label?.trim() || "TNGO.TV · INDEPENDENT BROADCAST NETWORK";
  const heroIntro =
    heroSection?.text?.trim() || "Watch films and explore brand channels on TNGO TV.";

  const feed = props.news ?? emptyHomeNewsFeed();
  const events = props.events ?? [];
  const pillarSectionMap: Record<string, HomepageContent["sections"][number] | undefined> = {
    academy: academySection,
    creators: creatorsSection,
    brands: brandsSection,
  };
  const activePillar =
    ECOSYSTEM_PILLARS.find((p) => p.id === activePillarId) ?? ECOSYSTEM_PILLARS[0];
  const activePillarSection = pillarSectionMap[activePillar.id];
  const activePillarMedia =
    d1SlotMap.get(activePillar.slot) ??
    sectionImageRecord(activePillar.slot, activePillarSection) ??
    defaultSlotMap.get(activePillar.slot);
  const activePillarHeadline =
    customSectionTitle(
      activePillarSection,
      activePillar.id === "academy"
        ? "Academy"
        : activePillar.id === "creators"
          ? "Creators"
          : "Brands",
    ) || activePillar.headline;
  const activePillarDescription = activePillarSection?.text?.trim() || activePillar.description;

  const categoryRows = [
    { id: "sport" as const, title: "Sport", sponsored: false },
    { id: "brand-spotlight" as const, title: "Brand Spotlight", sponsored: true },
    { id: "industry-watch" as const, title: "Industry Watch", sponsored: false },
  ];

  return (
    <div id="home-exact" className="tv-surface">
      <AgeGateBoundary />

      <main id="main-content">
        {/* 1. OPENING HERO — compact balanced hero on mobile using the same hero image, full widescreen stage on desktop */}
        <section className="edHomeHero py-4 sm:py-8 lg:py-10">
          <div className="tv-container">
            <div className="homeStageBackdrop relative overflow-hidden border border-tv-line">
              <div className="relative flex min-h-[300px] flex-col justify-end p-5 sm:min-h-[540px] sm:p-10 lg:min-h-[600px] lg:p-14">
                {heroRecord?.playbackEndpoint ? (
                  <div className="absolute inset-0 z-0">
                    <FilmPlayer
                      title={heroRecord.title || "TNGO.TV"}
                      endpoint={heroRecord.playbackEndpoint}
                      poster={heroRecord.image || undefined}
                      priorityPoster
                    />
                  </div>
                ) : heroRecord?.image ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={heroRecord.image}
                      srcSet={heroRecord.srcSet ?? `${heroRecord.image} 1x`}
                      alt={heroRecord.alt || "TNGO.TV Independent Broadcast Network"}
                      fetchPriority="high"
                      className="absolute inset-0 z-0 h-full w-full object-cover object-center"
                    />
                  </>
                ) : (
                  <svg
                    className="pointer-events-none absolute inset-0 z-0 h-full w-full opacity-50"
                    viewBox="0 0 1280 720"
                    preserveAspectRatio="xMidYMid slice"
                    aria-hidden="true"
                  >
                    <g fill="none" stroke="#262A30" strokeWidth="1.2">
                      <circle cx="960" cy="340" r="260" />
                      <circle cx="960" cy="340" r="180" strokeDasharray="4 8" />
                      <circle cx="960" cy="340" r="96" stroke="#C8E600" strokeOpacity="0.45" />
                      <line x1="620" y1="340" x2="1280" y2="340" />
                      <line x1="960" y1="40" x2="960" y2="660" />
                    </g>
                  </svg>
                )}

                <div
                  className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-tv-ink/95 via-tv-ink/75 to-tv-ink/20"
                  aria-hidden="true"
                />
                <div
                  className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-t from-tv-ink/90 via-transparent to-tv-ink/30"
                  aria-hidden="true"
                />

                <div className="relative z-10 max-w-4xl">
                  <div className="tv-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-tv-lime">
                    <span className="h-2 w-2 rounded-full bg-tv-lime" aria-hidden="true" />
                    <span>{heroKicker}</span>
                  </div>

                  <h1 className="mt-3 text-4xl font-bold leading-[1.03] tracking-[-0.03em] text-white sm:text-6xl lg:text-[72px]">
                    {heroTitleCustom ? (
                      heroTitleCustom.split(/\r?\n/).map((line, idx, all) => (
                        <span
                          key={`${line}-${idx}`}
                          className={
                            idx === all.length - 1 && all.length > 1
                              ? "block text-tv-lime"
                              : "block"
                          }
                        >
                          {line}
                        </span>
                      ))
                    ) : (
                      <>
                        <span className="block">Built for Independence.</span>
                        <span className="block">Built For Freedom,</span>
                        <span className="block text-tv-lime">Built for Shooters.</span>
                      </>
                    )}
                  </h1>

                  <p className="mt-5 max-w-xl text-base leading-relaxed text-[#E5E7EB] sm:text-lg">
                    {heroIntro}
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-3">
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
                    <Link prefetch={false} href="/brands" className="tv-btn-ghost">
                      Official Brands
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. FEATURED SHOOTER & PRODUCT SPOTLIGHT */}
        <section id="about" className="border-t border-tv-line bg-tv-ink py-14 lg:py-16">
          <div className="tv-container">
            <div className="border-b border-tv-line pb-5">
              <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                SPOTLIGHTS
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {introRecord?.title || "The range, the workshop, the field. On screen."}
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Featured Shooter */}
              <article className="flex flex-col justify-between border border-tv-line bg-tv-panel">
                <div>
                  <SlotVisual record={introRecord} fallbackLabel="FEATURED SHOOTER" />
                  <div className="p-6">
                    <span className="tv-mono text-xs font-semibold text-tv-lime">
                      FEATURED SHOOTER
                    </span>
                    <h3 className="mt-2 text-2xl font-bold tracking-tight text-white">
                      Competitors, Builders &amp; Field Marksmen
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-tv-muted">
                      Explore TNGO Social and the sporting calendar.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-tv-line px-6 py-4">
                  <Link
                    prefetch={false}
                    href="/social"
                    className="tv-btn-lime !min-h-[40px] !text-xs"
                  >
                    Follow on Social
                  </Link>
                  <Link
                    prefetch={false}
                    href="/calendar"
                    className="tv-btn-ghost !min-h-[40px] !text-xs"
                  >
                    Match Schedule
                  </Link>
                </div>
              </article>

              {/* Product Spotlight */}
              <article className="flex flex-col justify-between border border-tv-line bg-tv-panel">
                <div>
                  <SlotVisual record={brandSpotlightRecord} fallbackLabel="PRODUCT SPOTLIGHT" />
                  <div className="p-6">
                    <span className="tv-mono text-xs font-semibold text-tv-lime">
                      {brandsSection?.label?.trim() || "PRODUCT SPOTLIGHT"}
                    </span>
                    <h3 className="mt-2 text-2xl font-bold tracking-tight text-white">
                      {customSectionTitle(brandsSection, "Brands") ||
                        "Official Manufacturer Hardware & Gear"}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-tv-muted">
                      {brandsSection?.text?.trim() ||
                        "Explore manufacturer channels in the brand directory."}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-tv-line px-6 py-4">
                  <Link
                    prefetch={false}
                    href="/brands"
                    className="tv-btn-lime !min-h-[40px] !text-xs"
                  >
                    Explore Brands
                  </Link>
                  <Link
                    prefetch={false}
                    href="/watch"
                    className="tv-btn-ghost !min-h-[40px] !text-xs"
                  >
                    Watch Brand Films
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 3. LATEST NEWS (BKFC-Structured 2-Column Broadcast Newsroom Wired to D1) */}
        <section id="news" className="border-t border-tv-line bg-tv-ink py-14 lg:py-16">
          <div className="tv-container">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-5">
              <div>
                <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                  {newsSection?.label?.trim() || "TNGO NEWSROOM"}
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {customSectionTitle(newsSection, "News") || "LATEST NEWS"}
                </h2>
              </div>
              <Link prefetch={false} href="/news" className="tv-btn-ghost !min-h-[40px] !text-xs">
                VIEW ALL NEWS
              </Link>
            </div>

            {feed.lead ? (
              <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
                {/* Left: Lead Feature Story */}
                <article className="lg:col-span-6">
                  <Link
                    prefetch={false}
                    href={feed.lead.href}
                    className="block overflow-hidden border border-tv-line bg-tv-panel"
                  >
                    {feed.lead.image ? (
                      <div className="aspect-video overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={feed.lead.image}
                          srcSet={feed.lead.srcSet ?? `${feed.lead.image} 1x`}
                          alt={feed.lead.alt || feed.lead.headline}
                          className="h-full w-full object-cover object-center"
                        />
                      </div>
                    ) : (
                      <div className="homeCardBackdrop aspect-video" aria-hidden="true" />
                    )}
                  </Link>
                  <h3 className="mt-5 text-xl font-bold leading-snug text-white sm:text-2xl">
                    <Link
                      prefetch={false}
                      href={feed.lead.href}
                      className="text-white transition-colors hover:text-tv-lime"
                    >
                      {feed.lead.headline}
                    </Link>
                  </h3>
                  <p className="tv-mono mt-2 text-xs font-semibold text-tv-lime">
                    {formatDate(feed.lead.date)}
                  </p>
                  <div className="mt-4">
                    <Link
                      prefetch={false}
                      href={feed.lead.href}
                      className="tv-btn-lime !min-h-[40px] !text-xs"
                    >
                      READ ARTICLE
                    </Link>
                  </div>
                </article>

                {/* Right: Compact Side-Rail Articles */}
                <div className="flex flex-col lg:col-span-6">
                  {feed.side.slice(0, 4).map((story) => (
                    <div key={story.slug} className="border-t border-tv-line first:border-t-0">
                      <NewsStoryCard story={story} compact />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="border border-tv-line bg-tv-panel p-6 lg:col-span-6">
                  <div
                    className="homeCardBackdrop aspect-video border border-tv-line"
                    aria-hidden="true"
                  />
                  <p className="tv-mono mt-4 text-xs font-semibold text-tv-lime">
                    INDEPENDENT REPORTING
                  </p>
                  <h3 className="mt-1.5 text-xl font-bold text-white">
                    Shooting Sports, Competition &amp; Industry News
                  </h3>
                  <p className="mt-2 text-sm text-tv-muted">
                    Browse published articles in the newsroom.
                  </p>
                  <div className="mt-4">
                    <Link
                      prefetch={false}
                      href="/news"
                      className="tv-btn-lime !min-h-[40px] !text-xs"
                    >
                      OPEN NEWSROOM
                    </Link>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-4 lg:col-span-6">
                  {[
                    [
                      "Sport",
                      "Competition results, PRS, NRL, 3-Gun, IPSC & Clay Shooting",
                      "/news#sport",
                    ],
                    [
                      "Brand Spotlight",
                      "New product launches and manufacturer field notes",
                      "/news#brand-spotlight",
                    ],
                    [
                      "Industry Watch",
                      "Trade show dispatches, engineering & policy updates",
                      "/news#industry-watch",
                    ],
                  ].map(([title, desc, href]) => (
                    <Link
                      key={title}
                      prefetch={false}
                      href={href}
                      section="homepage"
                      className="flex flex-col justify-center border border-tv-line bg-tv-panel p-5 transition-colors hover:border-tv-lime"
                    >
                      <span className="tv-mono text-xs font-semibold text-tv-lime">
                        {title.toUpperCase()}
                      </span>
                      <span className="mt-1 text-base font-bold text-white">{title}</span>
                      <span className="mt-1 text-xs text-tv-muted">{desc}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Category rows: a row with no published articles is not drawn. */}
            {categoryRows.map((row) => {
              const rowStories = (feed.categories[row.id] ?? []).slice(0, 3);
              if (rowStories.length === 0) return null;
              return (
                <div key={row.id} className="mt-12 border-t border-tv-line pt-8">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-xl font-bold text-white">{row.title}</h3>
                      {row.sponsored ? (
                        <span className="inline-flex items-center gap-2 border border-tv-line bg-tv-panel px-2.5 py-1 text-[11px] text-tv-muted">
                          <span>Sponsored by</span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/sponsors/shotbonus/shotbonus-lockup.png"
                            alt="ShotBonus"
                            width={84}
                            height={20}
                            className="h-4 w-auto"
                          />
                        </span>
                      ) : null}
                    </div>
                    <Link
                      prefetch={false}
                      href={`/news#${row.id}`}
                      className="tv-mono text-xs font-semibold text-tv-lime hover:text-white"
                    >
                      More →
                    </Link>
                  </div>
                  <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
                    {rowStories.map((story) => (
                      <NewsStoryCard key={story.slug} story={story} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3B. LIVE BROADCASTS TRAILER SHOWCASE */}
        <LiveBroadcastTrailer record={d1SlotMap.get("live-broadcast-trailer")} mode="home" />

        {/* 4. EVENT CALENDAR — Sponsored by Shot Bonus (Jan–Feb 2027 BETA Launch Window) */}
        <section
          id="sporting-calendar"
          className="border-t border-tv-line bg-tv-panel py-14 lg:py-16"
        >
          <div className="tv-container">
            <CalendarShowcase mode="home" />

            {events.length > 0 ? (
              <div className="mt-10 border-t border-tv-line pt-8">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-lg font-bold tracking-tight text-white">
                    Additional Studio Fixtures
                  </h3>
                  <span className="tv-mono text-xs text-tv-lime">{events.length}</span>
                </div>
                <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {events.slice(0, 3).map((ev) => (
                    <article
                      key={ev.id}
                      className="flex flex-col justify-between border border-tv-line bg-tv-ink"
                    >
                      <div>
                        <div className="relative aspect-video overflow-hidden border-b border-tv-line bg-tv-panel">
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
                        <div className="p-5">
                          <p className="tv-mono text-xs font-semibold text-tv-lime">
                            {formatDate(ev.date)}
                            {ev.discipline ? ` · ${ev.discipline.toUpperCase()}` : ""}
                          </p>
                          <h4 className="mt-1.5 text-lg font-bold leading-snug text-white">
                            {ev.name}
                          </h4>
                          {ev.location ? (
                            <p className="mt-1.5 text-xs text-tv-muted">{ev.location}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className="border-t border-tv-line px-5 py-4">
                        <Link
                          prefetch={false}
                          href={ev.registrationUrl || ev.link || `/calendar/${ev.id}`}
                          section="homepage"
                          linkType={ev.registrationUrl ? "event_registration" : "org_website"}
                          entityId={ev.registrationUrl ? ev.id : undefined}
                          entityName={ev.registrationUrl ? ev.name : undefined}
                          className="tv-btn-lime w-full !min-h-[40px] !text-xs"
                        >
                          VIEW EVENT
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* 5. INTERACTIVE 4-PILLAR ECOSYSTEM SWITCHBOARD */}
        <section id="channels" className="border-t border-tv-line bg-tv-ink py-14 lg:py-16">
          <div className="tv-container">
            <div className="flex flex-col gap-3 border-b border-tv-line pb-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                  EXPLORE THE TNGO ECOSYSTEM
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Explore TNGO TV
                </h2>
              </div>
              <p className="max-w-md text-sm text-tv-muted">
                Select any pillar to explore how Academy, Creators, TNGO Social, and Official Brand
                Channels work together inside one independent network.
              </p>
            </div>

            <div className="grid grid-cols-1 border-b border-tv-line lg:grid-cols-12">
              <div
                role="tablist"
                aria-label="TNGO ecosystem pillars"
                className="flex overflow-x-auto border-b border-tv-line lg:col-span-5 lg:flex-col lg:overflow-visible lg:border-b-0 lg:border-r"
              >
                {ECOSYSTEM_PILLARS.map((pillar) => {
                  const selected = pillar.id === activePillar.id;
                  return (
                    <button
                      key={pillar.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActivePillarId(pillar.id)}
                      className="homeEcoTab shrink-0 border-r border-tv-line px-5 py-4 text-tv-muted hover:bg-tv-panel/70 hover:text-white lg:w-full lg:border-b lg:border-r-0 lg:px-6 lg:py-5 last:border-b-0 last:border-r-0"
                    >
                      <span
                        className={`tv-mono block text-xs font-semibold ${
                          selected ? "text-tv-lime" : "text-tv-subdued"
                        }`}
                      >
                        {pillar.code}
                      </span>
                      <span className="mt-1 block text-lg font-bold text-inherit lg:text-xl">
                        {pillar.name}
                      </span>
                      <span className="mt-1 hidden text-xs text-tv-muted lg:block">
                        {pillar.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="p-6 sm:p-8 lg:col-span-7">
                {activePillar.slot === "channel-social" &&
                !d1SlotMap.has("channel-social") &&
                !activePillarMedia ? (
                  <SocialMultiDeviceStage />
                ) : (
                  <SlotVisual
                    record={activePillarMedia}
                    videoSrc={
                      d1SlotMap.has(activePillar.slot)
                        ? undefined
                        : DEFAULT_HOME_VIDEOS[activePillar.slot]
                    }
                    fallbackLabel={`${activePillar.code} · ${activePillar.name.toUpperCase()}`}
                  />
                )}
                <div className="mt-5">
                  <span className="tv-mono text-xs font-semibold text-tv-lime">
                    {activePillar.code} / {activePillar.name}
                  </span>
                  <h3 className="mt-1.5 text-2xl font-bold text-white">{activePillarHeadline}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-tv-muted">
                    {activePillarDescription}
                  </p>
                </div>

                <div className="mt-6 border-t border-tv-line pt-5">
                  <Link prefetch={false} href={activePillar.ctaHref} className="tv-btn-lime">
                    {activePillar.ctaLabel}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. THREE FORMATS (Films · Stories · Flares) */}
        <section id="how-it-works" className="border-t border-tv-line bg-tv-panel py-14 lg:py-16">
          <div className="tv-container">
            <div className="border-b border-tv-line pb-5">
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Films, Stories, and Flares
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {FORMATS.map((fmt) => {
                const ratioConfig =
                  fmt.key === "stories"
                    ? { aspectClass: "aspect-[9/16]", frameClass: "w-[175px]", badge: "9:16" }
                    : fmt.key === "flares"
                      ? { aspectClass: "aspect-[4/5]", frameClass: "w-[235px]", badge: "4:5" }
                      : { aspectClass: "aspect-video", frameClass: "w-full", badge: "16:9" };
                const fmtRecord =
                  fmt.key === "flares"
                    ? (d1SlotMap.get("flares") ?? defaultSlotMap.get("format-flares"))
                    : slotMap.get(fmt.slot);
                return (
                  <article
                    key={fmt.key}
                    className={`edHomeFormat-${fmt.key} flex flex-col justify-between border border-tv-line bg-tv-ink`}
                  >
                    <div>
                      <div className="relative flex min-h-[330px] items-center justify-center border-b border-tv-line bg-[#080A09] p-5">
                        <span className="tv-mono absolute top-3 right-3 z-10 rounded border border-tv-line bg-tv-ink/90 px-2 py-0.5 text-[10px] font-bold text-tv-lime">
                          {ratioConfig.badge}
                        </span>
                        <div className={`mx-auto ${ratioConfig.frameClass}`}>
                          <SlotVisual
                            record={fmtRecord}
                            videoSrc={
                              d1SlotMap.has(fmt.slot) ? undefined : DEFAULT_HOME_VIDEOS[fmt.slot]
                            }
                            fallbackLabel={fmt.title.toUpperCase()}
                            aspectClass={ratioConfig.aspectClass}
                          />
                        </div>
                      </div>
                      <div className="p-5">
                        <div className="flex items-center justify-between">
                          <span className="tv-mono text-xs font-semibold text-tv-lime">
                            {fmt.code}
                          </span>
                          <span className="tv-mono text-xs text-tv-muted">{fmt.meta}</span>
                        </div>
                        <h3 className="mt-2 text-xl font-bold text-white">{fmt.title}</h3>
                        <p className="mt-2 text-sm leading-relaxed text-tv-muted">{fmt.body}</p>
                      </div>
                    </div>
                    <div className="border-t border-tv-line px-5 py-4">
                      <Link
                        prefetch={false}
                        href={fmt.href}
                        section="homepage"
                        className="tv-mono text-xs font-semibold text-tv-lime hover:text-white"
                      >
                        {fmt.cta} →
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. TNGO SOCIAL PLATFORM INTERACTIVE SHOWCASE */}
        <section id="flares-app" className="border-t border-tv-line bg-tv-ink py-14 lg:py-16">
          <div className="tv-container">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-6">
                <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                  TNGO SOCIAL PLATFORM
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Flares and Stories
                </h2>
                <p className="mt-3 text-base leading-relaxed text-tv-muted">
                  Social has two formats, <strong className="text-white">Flares</strong> for photos
                  and <strong className="text-white">Stories</strong> for vertical video.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3">
                  {SOCIAL_ACTIONS.map((act) => (
                    <div key={act.name} className="border border-tv-line bg-tv-panel p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-white">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-tv-lime/35 bg-tv-lime/10 text-tv-lime">
                            <TngoActionIcon kind={act.kind} size={15} />
                          </span>
                          {act.name}
                        </span>
                        <span className="tv-mono text-[11px] font-semibold text-tv-lime">
                          {act.meaning}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-tv-muted">{act.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link prefetch={false} href="/social" className="tv-btn-lime">
                    Open TNGO Social
                  </Link>
                  <Link prefetch={false} href="/sign-up" className="tv-btn-ghost">
                    Claim Your @Handle
                  </Link>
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

              {/* Interactive Social Phone Preview — matches real Flares & Stories mobile UI */}
              <div className="lg:col-span-6">
                <div className="mx-auto max-w-[360px] overflow-hidden rounded-[26px] border-2 border-[#363C45] bg-tv-panel shadow-2xl">
                  <div className="flex items-center justify-between border-b border-tv-line bg-tv-ink px-4 py-2.5">
                    <span className="tv-mono text-xs font-bold text-white">TNGO SOCIAL</span>
                    <span className="tv-mono text-[11px] text-tv-muted">
                      {socialTab === "stories" ? "STORIES · 9:16" : "FLARES · 4:5"}
                    </span>
                  </div>

                  <div
                    className="grid grid-cols-2 border-b border-tv-line bg-tv-ink"
                    role="tablist"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={socialTab === "posts"}
                      onClick={() => setSocialTab("posts")}
                      className={`min-h-[38px] border-b-2 text-xs font-semibold ${
                        socialTab === "posts"
                          ? "border-tv-lime text-white"
                          : "border-transparent text-tv-muted"
                      }`}
                    >
                      Posts (Flares)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={socialTab === "stories"}
                      onClick={() => setSocialTab("stories")}
                      className={`min-h-[38px] border-b-2 text-xs font-semibold ${
                        socialTab === "stories"
                          ? "border-tv-lime text-white"
                          : "border-transparent text-tv-muted"
                      }`}
                    >
                      Stories (Video)
                    </button>
                  </div>

                  {socialTab === "stories" ? (
                    /* Authentic Vertical Stories Player View with overlaid right-rail action icons */
                    <div className="relative bg-tv-ink">
                      {/* Story progress bars */}
                      <div
                        className="pointer-events-none absolute inset-x-3 top-3 z-20 grid grid-cols-3 gap-1.5"
                        aria-hidden="true"
                      >
                        <span className="h-0.5 rounded-full bg-tv-lime" />
                        <span className="h-0.5 rounded-full bg-white/30" />
                        <span className="h-0.5 rounded-full bg-white/30" />
                      </div>

                      <SlotVisual
                        record={
                          d1SlotMap.get("stories") ??
                          appScreenRecord ??
                          defaultSlotMap.get("stories-mobile")
                        }
                        videoSrc={
                          d1SlotMap.has("stories")
                            ? undefined
                            : DEFAULT_HOME_VIDEOS["stories-mobile"]
                        }
                        fallbackLabel="TNGO TV Home Story Mobile View"
                        aspectClass="aspect-[9/16]"
                      />

                      {/* Right-rail Stories vertical icon stack */}
                      <div
                        className="absolute right-3 bottom-16 z-20 flex flex-col items-center gap-2.5"
                        aria-label="Story actions"
                      >
                        <button
                          type="button"
                          aria-pressed={activeReaction === "hit"}
                          onClick={() =>
                            setActiveReaction((prev) => (prev === "hit" ? null : "hit"))
                          }
                          className={`flex flex-col items-center gap-0.5 rounded-full p-2 backdrop-blur-md transition ${
                            activeReaction === "hit"
                              ? "bg-tv-lime text-tv-ink"
                              : "bg-black/65 text-white hover:text-tv-lime"
                          }`}
                        >
                          <TngoActionIcon kind="hit" size={18} />
                          <span className="tv-mono text-[9px] font-bold">Hit</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={activeReaction === "miss"}
                          onClick={() =>
                            setActiveReaction((prev) => (prev === "miss" ? null : "miss"))
                          }
                          className={`flex flex-col items-center gap-0.5 rounded-full p-2 backdrop-blur-md transition ${
                            activeReaction === "miss"
                              ? "bg-white text-tv-ink"
                              : "bg-black/65 text-white hover:text-tv-lime"
                          }`}
                        >
                          <TngoActionIcon kind="miss" size={18} />
                          <span className="tv-mono text-[9px] font-bold">Miss</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={flipped}
                          onClick={() => setFlipped((prev) => !prev)}
                          className={`flex flex-col items-center gap-0.5 rounded-full p-2 backdrop-blur-md transition ${
                            flipped
                              ? "bg-tv-lime text-tv-ink"
                              : "bg-black/65 text-white hover:text-tv-lime"
                          }`}
                        >
                          <TngoActionIcon kind="flip" size={18} />
                          <span className="tv-mono text-[9px] font-bold">
                            {flipped ? "Flipped" : "Flip"}
                          </span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={bunkered}
                          onClick={() => setBunkered((prev) => !prev)}
                          className={`flex flex-col items-center gap-0.5 rounded-full p-2 backdrop-blur-md transition ${
                            bunkered
                              ? "bg-tv-lime text-tv-ink"
                              : "bg-black/65 text-white hover:text-tv-lime"
                          }`}
                        >
                          <TngoActionIcon kind="bunker" size={18} />
                          <span className="tv-mono text-[9px] font-bold">
                            {bunkered ? "Saved" : "Bunker"}
                          </span>
                        </button>
                      </div>

                      {/* Bottom Story caption gradient */}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-4 pr-16">
                        <span className="tv-mono text-[10px] font-bold tracking-wider text-tv-lime">
                          STORIES · VERTICAL VIDEO
                        </span>
                        <p className="mt-1 text-xs leading-snug text-white/90">
                          Vertical video updates from range sessions, matches, and workshops.
                        </p>
                      </div>
                    </div>
                  ) : (
                    /* Flares Photo Post View with custom SVG icon action bar */
                    <>
                      <div className="p-3">
                        <SlotVisual
                          record={slotMap.get("flares") ?? appScreenRecord}
                          fallbackLabel="Flares photo post"
                          aspectClass="aspect-[4/5]"
                        />
                        <div className="mt-2.5 flex items-center justify-between gap-2">
                          <span className="tv-mono text-[11px] font-semibold text-tv-lime">
                            FLARES · PHOTO POSTS
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-tv-muted">
                          Static photo posts for builds, optics, target groups, and range logs.
                        </p>
                      </div>

                      <div className="grid grid-cols-4 gap-1 border-t border-tv-line bg-tv-ink p-2">
                        <button
                          type="button"
                          aria-pressed={activeReaction === "hit"}
                          onClick={() =>
                            setActiveReaction((prev) => (prev === "hit" ? null : "hit"))
                          }
                          className={`tv-mono flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-semibold ${
                            activeReaction === "hit"
                              ? "bg-tv-lime text-tv-ink"
                              : "text-tv-muted hover:text-white"
                          }`}
                        >
                          <TngoActionIcon kind="hit" size={16} />
                          <span>Hit</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={activeReaction === "miss"}
                          onClick={() =>
                            setActiveReaction((prev) => (prev === "miss" ? null : "miss"))
                          }
                          className={`tv-mono flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-semibold ${
                            activeReaction === "miss"
                              ? "bg-tv-line text-white"
                              : "text-tv-muted hover:text-white"
                          }`}
                        >
                          <TngoActionIcon kind="miss" size={16} />
                          <span>Miss</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={flipped}
                          onClick={() => setFlipped((prev) => !prev)}
                          className={`tv-mono flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-semibold ${
                            flipped ? "text-tv-lime" : "text-tv-muted hover:text-white"
                          }`}
                        >
                          <TngoActionIcon kind="flip" size={16} />
                          <span>{flipped ? "Flipped" : "Flip"}</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={bunkered}
                          onClick={() => setBunkered((prev) => !prev)}
                          className={`tv-mono flex min-h-[40px] flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-semibold ${
                            bunkered ? "text-tv-lime" : "text-tv-muted hover:text-white"
                          }`}
                        >
                          <TngoActionIcon kind="bunker" size={16} />
                          <span>{bunkered ? "Bunkered" : "Bunker"}</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 8. PARTNER OPPORTUNITIES */}
        <section id="opportunities" className="border-t border-tv-line bg-tv-panel py-14 lg:py-16">
          <div className="tv-container">
            <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Work with TNGO
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {OPPORTUNITIES.map((opp) => (
                <article
                  key={opp.code}
                  className="edOpportunity flex flex-col justify-between border border-tv-line bg-tv-ink"
                >
                  <div>
                    <SlotVisual
                      record={slotMap.get(opp.slot)}
                      fallbackLabel={opp.title.toUpperCase()}
                    />
                    <div className="p-5">
                      <span className="tv-mono text-xs font-semibold text-tv-lime">{opp.code}</span>
                      <h3 className="mt-1.5 text-xl font-bold text-white">{opp.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-tv-muted">{opp.body}</p>
                    </div>
                  </div>
                  <div className="border-t border-tv-line px-5 py-4">
                    <Link
                      prefetch={false}
                      href={opp.href}
                      section="homepage"
                      className="tv-mono text-xs font-semibold text-tv-lime hover:text-white"
                    >
                      {opp.cta} →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 9. TNGO ACADEMY TRACKS */}
        <section id="academy" className="border-t border-tv-line bg-tv-ink py-14 lg:py-16">
          <div className="tv-container">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-5">
              <div>
                <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                  {academySection?.label?.trim() || "TNGO ACADEMY"}
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {customSectionTitle(academySection, "Academy") || "Academy categories"}
                </h2>
              </div>
              <Link
                prefetch={false}
                href="/academy"
                className="tv-btn-ghost !min-h-[40px] !text-xs"
              >
                OPEN ACADEMY
              </Link>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
              {ACADEMY_TRACKS.map((track) => (
                <Link
                  key={track.slug}
                  prefetch={false}
                  href={`/academy/${track.slug}`}
                  className="edCard flex flex-col justify-between border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
                >
                  <div>
                    <SlotVisual
                      record={slotMap.get(track.slot)}
                      fallbackLabel={track.title.toUpperCase()}
                    />
                    <div className="p-4">
                      <h3 className="text-base font-bold text-white">{track.title}</h3>
                    </div>
                  </div>
                  <div className="border-t border-tv-line px-4 py-3">
                    <span className="tv-mono text-[11px] font-semibold text-tv-lime">
                      Explore →
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 10. PLATFORM INTEGRITY & JOIN TNGO CTA */}
        <section className="edJoin border-t border-tv-line bg-tv-panel py-14 lg:py-16">
          <div className="tv-container">
            <div className="grid grid-cols-1 gap-8 border border-tv-line bg-tv-ink p-7 lg:grid-cols-12 lg:items-center lg:p-10">
              <div className="lg:col-span-7">
                <p className="tv-mono text-xs font-semibold tracking-wider text-tv-lime">
                  PLATFORM INTEGRITY
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Accountability, Freedom of Expression &amp; Privacy
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-tv-muted">
                  Membership is by invitation. Read the{" "}
                  <Link prefetch={false} href="/legal/privacy">
                    privacy policy
                  </Link>{" "}
                  for details about how TNGO handles personal information.
                </p>
              </div>
              <div className="flex flex-col gap-3 lg:col-span-5 lg:items-end">
                {signedIn ? null : (
                  <Link prefetch={false} href="/sign-up" className="tv-btn-lime w-full sm:w-auto">
                    Join TNGO Now
                  </Link>
                )}
                <Link prefetch={false} href="/enquire" className="tv-btn-ghost w-full sm:w-auto">
                  Contact TNGO Team
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
