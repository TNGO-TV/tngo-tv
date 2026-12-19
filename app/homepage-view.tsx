"use client";

import React from "react";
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

const FOUNDING_BRAND_SHOWCASE = [
  {
    slug: "berger-bullets",
    name: "Berger Bullets",
    tag: "PRECISION BALLISTICS",
    href: "/brands/berger-bullets",
    fallbackImage: "/branding/channels/berger-bullets/hero.webp",
    fallbackAlt: "Berger Bullets official channel on TNGO.TV",
  },
  {
    slug: "pof-usa",
    name: "POF USA",
    tag: "MANUFACTURER CHANNEL",
    href: "/brands/pof-usa",
    fallbackImage: "/homepage/channel-brands-poster.webp",
    fallbackAlt: "POF USA official channel on TNGO.TV",
  },
  {
    slug: "archon-firearms",
    name: "Archon Firearms",
    tag: "MANUFACTURER CHANNEL",
    href: "/brands/archon-firearms",
    fallbackImage: "/homepage/films-poster.webp",
    fallbackAlt: "Archon Firearms official channel on TNGO.TV",
  },
  {
    slug: "proof-research",
    name: "PROOF Research",
    tag: "BARREL ENGINEERING",
    href: "/brands/proof-research",
    fallbackImage: "/news/launch/proof-research-pxt-barrels.webp",
    fallbackAlt: "PROOF Research official channel on TNGO.TV",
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

const STORE_SPECS = [
  { label: "LIVE DROPS", value: "Broadcast-linked releases" },
  { label: "TNGO COLLABS", value: "Limited partner editions" },
  { label: "MEMBER ACCESS", value: "Discounts & Loyalty Points" },
] as const;

const NEWS_DESKS = [
  {
    title: "Sport Shooting",
    desc: "Competition coverage across PRS, NRL, 3-Gun, IPSC, and Clay Shooting.",
    href: "/news?category=sport",
  },
  {
    title: "Brand Spotlight",
    desc: "New product launches, technical field testing, and engineering dispatches.",
    href: "/news?category=products",
  },
  {
    title: "Industry Watch",
    desc: "Trade show reporting, manufacturing updates, and policy briefs.",
    href: "/news?category=industry",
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
      className={fit === "cover" ? "homeFlaresMedia" : "h-full w-full object-contain"}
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
          className={fit === "cover" ? "homeFlaresMedia" : "h-full w-full object-contain"}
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
    slot: "shop-showcase",
    image: "/branding/channels/berger-bullets/flare-1.webp",
    muxPlaybackId: null,
    width: 1920,
    height: 1080,
    title: "TNGO Store",
    alt: "TNGO Store precision gear and partner collabs",
    href: "/shop",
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
    slot: "flares",
    image: "/homepage/tab-flare.webp",
    muxPlaybackId: null,
    width: 1080,
    height: 1350,
    title: "POF USA Flare",
    alt: "POF USA Phoenix 9mm Flare photo post on TNGO Social",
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
  brands?: readonly HomepageBrandSummary[];
  preview?: boolean;
}) {
  // Members never see "Join TNGO": the session cookie is read after hydration.
  const signedIn = React.useSyncExternalStore(
    subscribeCustomerSession,
    hasCustomerSession,
    () => false,
  );
  const [socialTab, setSocialTab] = React.useState<"posts" | "stories">("posts");
  const [activeReaction, setActiveReaction] = React.useState<"hit" | "miss" | null>(null);
  const [flipped, setFlipped] = React.useState(false);
  const [bunkered, setBunkered] = React.useState(false);
  const phoneSwipeRef = React.useRef<{ id: number; x: number; y: number } | null>(null);

  function onPhonePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (event.target instanceof Element && event.target.closest("a, button")) return;
    phoneSwipeRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function onPhonePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = phoneSwipeRef.current;
    phoneSwipeRef.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
      setSocialTab(dx < 0 ? "stories" : "posts");
    }
  }

  function onPhoneKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setSocialTab("stories");
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setSocialTab("posts");
    }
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
  const storeRecord = d1SlotMap.get("shop-showcase") ?? defaultSlotMap.get("shop-showcase");
  const appScreenRecord = d1SlotMap.get("app-screen");

  const appDownloadSlots = (["app-icon", "app-store", "google-play"] as const)
    .map((slot) => d1SlotMap.get(slot))
    .filter((item): item is HomeMediaRecord => Boolean(item && item.href));

  const heroTitleCustom = heroRecord?.title || customSectionTitle(heroSection, "Card wheel");
  const heroKicker = heroSection?.label?.trim() || "TNGO.TV · INDEPENDENT BROADCAST NETWORK";
  const heroIntro =
    heroSection?.text?.trim() ||
    "Live sport shooting broadcasts, founding manufacturer channels, and independent industry coverage.";

  const liveBrandsBySlug = new Map((props.brands ?? []).map((brand) => [brand.slug, brand]));
  const feed = props.news ?? emptyHomeNewsFeed();
  const events = props.events ?? [];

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
              <p className="homeHeroKicker">{heroKicker}</p>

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
                <Link prefetch={false} href="/shop" className="tv-btn-ghost">
                  Shop Now
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 1B. LIVE BROADCASTS STAGE (FITS ONE WIDESCREEN LAPTOP VIEWPORT WITH ZERO SCROLL) */}
        <LiveBroadcastTrailer record={d1SlotMap.get("live-broadcast-trailer")} mode="home" />

        {/* 2. NOW STREAMING — FOUNDING BRANDS & ORIGINALS */}
        <section id="channels" className="homeBand homeBandPanel">
          <div className="tv-container">
            <div className="homeBandHead">
              <div>
                <h2 className="homeBandTitle">
                  {customSectionTitle(brandsSection, "Brands") ||
                    "Now Streaming — Founding Brands & Originals"}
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
              </div>
            </div>

            <div className="homeStreamGrid">
              {FOUNDING_BRAND_SHOWCASE.map((brand) => {
                const live = liveBrandsBySlug.get(brand.slug);
                const href = live?.channelPath || brand.href;
                const d1BrandArt =
                  brand.slug === "pof-usa" &&
                  channelBrandsRecord?.image &&
                  !isDirectVideoUrl(channelBrandsRecord.image)
                    ? channelBrandsRecord.image
                    : undefined;
                const imgSrc = d1BrandArt || live?.hero?.image || brand.fallbackImage;
                const imgAlt = live?.hero?.alt || brand.fallbackAlt;
                return (
                  <Link key={brand.slug} prefetch={false} href={href} className="homeStreamCard">
                    <div>
                      <div className="homeStreamFrame">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={imgSrc} alt={imgAlt} loading="lazy" className="homeStreamImg" />
                      </div>
                      <div className="homeStreamBody">
                        <span className="homeStreamTag">{brand.tag}</span>
                        <h3 className="homeStreamName">{live?.name || brand.name}</h3>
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

            <div className="homeOriginalsBar">
              <p className="homeOriginalsCopy">
                <strong className="text-white">TNGO Feature Originals:</strong> Widescreen broadcast
                films, factory tours, and match coverage streaming on demand.
              </p>
              <Link prefetch={false} href="/watch" className="tv-btn-ghost !min-h-[38px] !text-sm">
                Browse All Films →
              </Link>
            </div>
          </div>
        </section>

        {/* 2B. TNGO SOCIAL PLATFORM INTERACTIVE SHOWCASE (RESTORED FROM 4bf60161) */}
        <section id="flares-app" className="homeBand homeBandInk">
          <div className="tv-container">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-6">
                <p className="homeFlaresEyebrow">TNGO SOCIAL PLATFORM</p>
                <h2 className="homeFlaresTitle">Flares and Stories</h2>
                <p className="homeFlaresCopy">
                  Social has two formats, <strong className="text-white">Flares</strong> for photos
                  and <strong className="text-white">Stories</strong> for vertical video.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3">
                  {SOCIAL_ACTIONS.map((act) => (
                    <div key={act.name} className="homeFlaresActionCard">
                      <div className="homeFlaresActionHead">
                        <span className="homeFlaresActionName">
                          <span className="homeFlaresActionBadge" aria-hidden="true">
                            <TngoActionIcon kind={act.kind} size={15} />
                          </span>
                          {act.name}
                        </span>
                        <span className="homeFlaresActionMeaning">{act.meaning}</span>
                      </div>
                      <p className="homeFlaresActionDesc">{act.desc}</p>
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
                  <div className="homeFlaresDeviceBar">
                    <span className="homeFlaresDeviceBrand">TNGO SOCIAL</span>
                    <span className="homeFlaresDeviceFormat">
                      {socialTab === "stories" ? "STORIES · 9:16" : "FLARES · 4:5"}
                    </span>
                  </div>

                  <div
                    className="homeFlaresTabs"
                    role="tablist"
                    aria-label="Switch between Flares and Stories"
                    onKeyDown={onPhoneKeyDown}
                  >
                    <button
                      type="button"
                      id="flares-tab-posts"
                      role="tab"
                      aria-selected={socialTab === "posts"}
                      aria-controls="flares-phone-panel"
                      onClick={() => setSocialTab("posts")}
                      className="homeFlaresTab"
                    >
                      Posts (Flares)
                    </button>
                    <button
                      type="button"
                      id="flares-tab-stories"
                      role="tab"
                      aria-selected={socialTab === "stories"}
                      aria-controls="flares-phone-panel"
                      onClick={() => setSocialTab("stories")}
                      className="homeFlaresTab"
                    >
                      Stories (Video)
                    </button>
                  </div>

                  <div
                    id="flares-phone-panel"
                    role="tabpanel"
                    aria-labelledby={
                      socialTab === "stories" ? "flares-tab-stories" : "flares-tab-posts"
                    }
                  >
                    {socialTab === "stories" ? (
                      /* Full-bleed Archon Firearms 9:16 vertical Story video with overlaid right-rail actions */
                      <div className="homeFlaresMediaFrame aspect-[9/16]">
                        {/* Story 3-segment progress bars */}
                        <div
                          className="pointer-events-none absolute inset-x-3 top-3 z-20 grid grid-cols-3 gap-1.5"
                          aria-hidden="true"
                        >
                          <span className="h-0.5 rounded-full bg-tv-lime" />
                          <span className="h-0.5 rounded-full bg-white/35" />
                          <span className="h-0.5 rounded-full bg-white/35" />
                        </div>

                        <SlotVisual
                          record={
                            d1SlotMap.get("stories") ??
                            appScreenRecord ??
                            defaultSlotMap.get("stories-mobile")
                          }
                          videoSrc={d1SlotMap.has("stories") ? undefined : STORIES_MOBILE_VIDEO}
                          fallbackLabel="Archon Firearms vertical 9:16 Story on TNGO Social"
                          aspectClass="aspect-[9/16]"
                          fit="cover"
                          showControls={false}
                        />

                        {/* Overlaid right-rail vertical Hit / Miss / Flip / Bunker icon stack */}
                        <div className="homeFlaresRail" aria-label="Story actions">
                          <button
                            type="button"
                            aria-pressed={activeReaction === "hit"}
                            onClick={() =>
                              setActiveReaction((prev) => (prev === "hit" ? null : "hit"))
                            }
                            className={
                              activeReaction === "hit"
                                ? "homeFlaresRailBtn homeFlaresRailBtnLime"
                                : "homeFlaresRailBtn"
                            }
                          >
                            <TngoActionIcon kind="hit" size={18} />
                            <span className="text-xs font-bold">Hit</span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={activeReaction === "miss"}
                            onClick={() =>
                              setActiveReaction((prev) => (prev === "miss" ? null : "miss"))
                            }
                            className={
                              activeReaction === "miss"
                                ? "homeFlaresRailBtn homeFlaresRailBtnLight"
                                : "homeFlaresRailBtn"
                            }
                          >
                            <TngoActionIcon kind="miss" size={18} />
                            <span className="text-xs font-bold">Miss</span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={flipped}
                            onClick={() => setFlipped((prev) => !prev)}
                            className={
                              flipped
                                ? "homeFlaresRailBtn homeFlaresRailBtnLime"
                                : "homeFlaresRailBtn"
                            }
                          >
                            <TngoActionIcon kind="flip" size={18} />
                            <span className="text-xs font-bold">
                              {flipped ? "Flipped" : "Flip"}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={bunkered}
                            onClick={() => setBunkered((prev) => !prev)}
                            className={
                              bunkered
                                ? "homeFlaresRailBtn homeFlaresRailBtnLime"
                                : "homeFlaresRailBtn"
                            }
                          >
                            <TngoActionIcon kind="bunker" size={18} />
                            <span className="text-xs font-bold">
                              {bunkered ? "Saved" : "Bunker"}
                            </span>
                          </button>
                        </div>

                        {/* Matte bottom Story caption strip */}
                        <div className="homeFlaresStoryCaption">
                          <span className="homeFlaresCaptionEyebrow">STORIES · VERTICAL VIDEO</span>
                          <p className="homeFlaresCaptionCopy">
                            Vertical video updates from range sessions, matches, and workshops.
                          </p>
                        </div>
                      </div>
                    ) : (
                      /* Full-bleed POF USA 4:5 Flare post with interactive Hit / Miss / Flip / Bunker bar */
                      <>
                        <div className="homeFlaresMediaFrame aspect-[4/5]">
                          <SlotVisual
                            record={slotMap.get("flares") ?? appScreenRecord}
                            fallbackLabel="POF USA Flare photo post"
                            aspectClass="aspect-[4/5]"
                            fit="cover"
                          />
                        </div>
                        <div className="homeFlaresPostMeta">
                          <span className="homeFlaresCaptionEyebrow">FLARES · PHOTO POSTS</span>
                          <p className="homeFlaresCaptionCopy">
                            Static photo posts for builds, optics, target groups, and range logs.
                          </p>
                        </div>

                        <div className="homeFlaresActionBar" aria-label="Flare post actions">
                          <button
                            type="button"
                            aria-pressed={activeReaction === "hit"}
                            onClick={() =>
                              setActiveReaction((prev) => (prev === "hit" ? null : "hit"))
                            }
                            className={
                              activeReaction === "hit"
                                ? "homeFlaresActionBtn homeFlaresActionBtnActive"
                                : "homeFlaresActionBtn"
                            }
                          >
                            <TngoActionIcon kind="hit" size={16} />
                            <span className="text-xs font-bold">Hit</span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={activeReaction === "miss"}
                            onClick={() =>
                              setActiveReaction((prev) => (prev === "miss" ? null : "miss"))
                            }
                            className={
                              activeReaction === "miss"
                                ? "homeFlaresActionBtn homeFlaresActionBtnMutedActive"
                                : "homeFlaresActionBtn"
                            }
                          >
                            <TngoActionIcon kind="miss" size={16} />
                            <span className="text-xs font-bold">Miss</span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={flipped}
                            onClick={() => setFlipped((prev) => !prev)}
                            className={
                              flipped
                                ? "homeFlaresActionBtn homeFlaresActionBtnTextActive"
                                : "homeFlaresActionBtn"
                            }
                          >
                            <TngoActionIcon kind="flip" size={16} />
                            <span className="text-xs font-bold">
                              {flipped ? "Flipped" : "Flip"}
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-pressed={bunkered}
                            onClick={() => setBunkered((prev) => !prev)}
                            className={
                              bunkered
                                ? "homeFlaresActionBtn homeFlaresActionBtnTextActive"
                                : "homeFlaresActionBtn"
                            }
                          >
                            <TngoActionIcon kind="bunker" size={16} />
                            <span className="text-xs font-bold">
                              {bunkered ? "Bunkered" : "Bunker"}
                            </span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. LIVE SHOPPING & TNGO STORE */}
        <section id="shop" className="homeBand homeBandInk">
          <div className="tv-container">
            <div className="homeStorePanel">
              <div className="homeStoreContent">
                <h2 className="homeBandTitle">Live Shopping &amp; TNGO Store</h2>
                <p className="m-0 max-w-xl text-sm leading-relaxed text-tv-muted">
                  Precision gear, TNGO partner collabs, and live broadcast drops—open to every
                  shooter with Member Discounts and Loyalty Points on every purchase.
                </p>

                <div className="homeStoreSpecs">
                  {STORE_SPECS.map((spec) => (
                    <div key={spec.label} className="homeStoreSpec">
                      <span className="homeStoreSpecLabel">{spec.label}</span>
                      <span className="homeStoreSpecValue">{spec.value}</span>
                    </div>
                  ))}
                </div>

                <div className="homeBandActions">
                  <Link prefetch={false} href="/shop" className="tv-btn-lime">
                    Shop Now
                  </Link>
                  <Link prefetch={false} href="/shop" className="tv-btn-ghost">
                    Explore TNGO Store
                  </Link>
                </div>
              </div>

              <div className="homeStoreVisual">
                <SlotVisual
                  record={storeRecord}
                  fallbackLabel="TNGO Store"
                  aspectClass="h-full w-full"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 4. LATEST NEWS — SPACIOUS 2-COLUMN EDITORIAL SHOWCASE */}
        <section id="news" className="homeBand homeBandPanel homeNewsBand">
          <div className="tv-container">
            <div className="homeBandHead">
              <div>
                <p className="homeBandEyebrow">{newsSection?.label?.trim() || "TNGO NEWSROOM"}</p>
                <h2 className="homeBandTitle">
                  {customSectionTitle(newsSection, "News") || "LATEST NEWS"}
                </h2>
              </div>
              <div className="homeDeskLinks">
                <Link prefetch={false} href="/news?category=sport" className="homeDeskLink">
                  Sport Shooting
                </Link>
                <Link prefetch={false} href="/news?category=products" className="homeDeskLink">
                  Product Spotlights
                </Link>
                <Link prefetch={false} href="/news?category=industry" className="homeDeskLink">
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
              const sideStories: HomeNewsStory[] = [proofStory, ...feedStories.slice(0, 2)];

              return (
                <>
                  <div className="homeNewsGrid">
                    {/* LEFT COLUMN: Lead Editorial Feature — Austin Buschman */}
                    <article className="homeNewsLead">
                      <Link
                        prefetch={false}
                        href="/news/austin-buschman-2026-prs-champion-profile"
                        className="homeNewsLeadMedia"
                      >
                        {introRecord?.image ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={introRecord.image}
                            srcSet={introRecord.srcSet ?? `${introRecord.image} 1x`}
                            alt={
                              introRecord.alt ||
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
                        <Link
                          prefetch={false}
                          href="/news/austin-buschman-2026-prs-champion-profile"
                        >
                          Austin Buschman: The Left-Handed Engineer Who Ran the Table
                        </Link>
                      </h3>
                      <p className="homeNewsLeadDate">
                        DEC 17, 2026 · PLAYER SPOTLIGHT · 2026 PRS CHAMPION
                      </p>
                      <p className="homeNewsLeadCopy">
                        A perfect 500-point season, a second Golden Bullet, and a third straight
                        IPRF world title—from a shooter who relearned the rifle on his weak side.
                      </p>
                      <div className="homeNewsLeadActions">
                        <Link
                          prefetch={false}
                          href="/news/austin-buschman-2026-prs-champion-profile"
                          className="tv-btn-lime"
                        >
                          Read Article
                        </Link>
                      </div>
                    </article>

                    {/* RIGHT COLUMN: 3 Spacious Stacked Editorial Rows (Zero Duplicates) */}
                    <div className="homeNewsStack">
                      {sideStories.map((story) => (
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
        <section id="sporting-calendar" className="homeBand homeBandInk">
          <div className="tv-container">
            <CalendarShowcase mode="home" />

            {events.length > 0 ? (
              <div className="mt-8 border-t border-tv-line pt-6">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-lg font-bold tracking-tight text-white">
                    Additional Studio Fixtures
                  </h3>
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

        {/* 5B. TNGO ACADEMY COMPACT ACTION BAND */}
        <section id="academy" className="homeBand homeBandPanel">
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

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {ACADEMY_TRACKS.map((track) => (
                <Link
                  key={track.slug}
                  prefetch={false}
                  href={`/academy/${track.slug}`}
                  className="edCard flex flex-col justify-between border border-tv-line bg-tv-ink transition-colors hover:border-tv-lime"
                >
                  <div>
                    <SlotVisual
                      record={slotMap.get(track.slot)}
                      fallbackLabel={track.title.toUpperCase()}
                    />
                    <div className="p-4">
                      <h3 className="text-sm font-bold text-white">{track.title}</h3>
                    </div>
                  </div>
                  <div className="border-t border-tv-line px-4 py-2.5">
                    <span className="text-sm font-semibold text-tv-lime">Explore →</span>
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
