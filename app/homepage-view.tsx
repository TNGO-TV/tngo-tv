"use client";

import React from "react";
import { useViewport } from "./device-hint";
import Link from "./figma-layouts/visitor-navigation";
import { visibleHomeMedia, type HomeMediaRecord } from "../lib/domain/home-editorial";
import { emptyHomeNewsFeed, type HomeNewsFeed, type HomeNewsStory } from "../lib/domain/home-news";
import type { CalendarEvent } from "../lib/domain/calendar";
import type { HomepageContent } from "../lib/domain/homepage";
import { FilmPlayer } from "./homepage/film-player";
import { EditorialHeader } from "./editorial/public-shell";
import "./homepage/home-redesign.css";

type HomeContentNode = { id: string; parent: string | null; name: string; text: string | null };
export type HomeBinding = { media?: HomeMediaRecord; text?: string; href?: string };

const routes: Record<string, string> = {
  Home: "/",
  Watch: "/watch",
  Brands: "/brands",
  Creators: "/creators",
  Academy: "/academy",
  News: "/news",
  Flares: "/watch?tab=flares#watch-flares",
  Stories: "/watch/short-form",
  Films: "/watch",
  "Sign in": "/sign-in",
  "Join TNGO": "/sign-up",
  Advertise: "/advertise",
  Contact: "/enquire",
};

/** Legacy D1 slot-binding helper retained for device-frame binding contracts. */
export function homeBindings(
  nodes: HomeContentNode[],
  media: readonly HomeMediaRecord[],
  feed: HomeNewsFeed = emptyHomeNewsFeed(),
  events: readonly CalendarEvent[] = [],
) {
  const result = new Map<string, HomeBinding>();
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const kids = (node: HomeContentNode) => nodes.filter((child) => child.parent === node.id);
  const descendants = (node: HomeContentNode): HomeContentNode[] => [
    node,
    ...kids(node).flatMap(descendants),
  ];
  const ancestors = (node: HomeContentNode): HomeContentNode[] =>
    node.parent ? [byId.get(node.parent)!, ...ancestors(byId.get(node.parent)!)] : [];
  const records = new Map(visibleHomeMedia(media).map((item) => [item.slot, item]));
  function bindMedia(node: HomeContentNode, slot: string) {
    const item = records.get(slot);
    if (item) result.set(node.id, { media: item, href: item.href || undefined });
  }
  for (const node of nodes) {
    const chain = ancestors(node);
    const section = chain.find((parent) => /^\d/.test(parent.name));
    const parent = chain[0];
    if (/^1 · Hero/.test(node.name)) {
      const slot = node.id.startsWith("78:") ? "hero-phone" : "hero";
      bindMedia(node, slot);
      const title = records.get(slot)?.title;
      if (title)
        for (const child of descendants(node))
          if (child.text === "Headline") result.set(child.id, { text: title });
    }
    if (node.text === "Headline" && section?.name.startsWith("2 ·") && records.get("intro")?.title)
      result.set(node.id, { text: records.get("intro")!.title });
    if (node.name === "App screen") bindMedia(node, "app-screen");
    if (section?.name.startsWith("3 ·") && node.name === "Button" && routes[parent?.name ?? ""])
      result.set(node.id, { href: routes[parent.name] });
    if (
      section?.name.startsWith("5 ·") &&
      node.text === null &&
      ["Hit", "Miss", "Flip", "Bunker"].includes(node.name)
    )
      result.set(node.id, { href: routes.Flares });
    if (node.name !== "Media slot") continue;
    if (section?.name.startsWith("2 ·")) bindMedia(node, "intro");
    if (section?.name.startsWith("3 ·")) bindMedia(node, `channel-${parent.name.toLowerCase()}`);
    if (section?.name.startsWith("4 ·")) bindMedia(node, parent.name.toLowerCase());
    if (section?.name.startsWith("7 ·"))
      bindMedia(node, `opportunity-${parent.name.toLowerCase()}`);
    if (section?.name.startsWith("8 ·")) {
      const slug = parent.name.toLowerCase().replaceAll(" ", "-");
      bindMedia(node, `academy-${slug}`);
    }
    if (parent?.name === "App") {
      const index = kids(parent)
        .filter((child) => child.name === "Media slot")
        .indexOf(node);
      bindMedia(node, ["app-icon", "app-store", "google-play"][index]);
    }
  }
  const newsSection = nodes.find((node) => /^6 · News/.test(node.name));
  if (newsSection)
    for (const node of descendants(newsSection)) {
      const chain = ancestors(node);
      if (node.name === "Row header") {
        const title = descendants(node).find((child) => child.name === "Title")?.text;
        const anchors: Record<string, string> = {
          News: "feature",
          Sport: "sport",
          "Brand Spotlight": "brand-spotlight",
          "Industry Watch": "industry-watch",
        };
        const more = kids(node).find((child) => child.name === "More");
        if (title && anchors[title] && more)
          result.set(more.id, { href: `/news#${anchors[title]}` });
      }
      let story;
      if (node.name === "Feature" || (node.name === "Tile" && node.parent === newsSection.id))
        story = feed.lead;
      if (
        node.name === "Item" &&
        (node.parent === newsSection.id || chain.some((parent) => parent.name.startsWith("Latest")))
      )
        story =
          feed.side[
            kids(byId.get(node.parent!)!)
              .filter((child) => child.name === "Item")
              .indexOf(node)
          ];
      if (node.name === "Tile") {
        const row = chain.find((parent) => / row$| · swipe →$/.test(parent.name));
        const category = row?.name
          .replace(/ row$| · swipe →$/, "")
          .toLowerCase()
          .replaceAll(" ", "-") as keyof HomeNewsFeed["categories"];
        if (row && feed.categories[category])
          story =
            feed.categories[category][
              kids(row)
                .filter((child) => child.name === "Tile")
                .indexOf(node)
            ];
      }
      if (!story) continue;
      result.set(node.id, { href: story.href });
      for (const child of descendants(node)) {
        if (child.name === "Media" || child.name === "Media slot") {
          if (story.image)
            result.set(child.id, {
              media: {
                slot: "news",
                image: story.image,
                srcSet: story.srcSet,
                muxPlaybackId: null,
                width: 1920,
                height: 1080,
                title: story.headline,
                alt: story.alt,
                href: story.href,
                published: 1,
              },
            });
        } else if (child.text === "Title") result.set(child.id, { text: story.headline });
        else if (child.text === "Label") result.set(child.id, { text: story.date });
      }
    }
  const months = [...new Set(events.map((event) => event.date.slice(0, 7)))].slice(0, 3);
  const monthStrip = nodes.find((node) => node.name === "Months");
  if (monthStrip)
    kids(monthStrip).forEach((tab, index) => {
      const label = descendants(tab).find(
        (child) => child.text === "Month" || child.text === "All",
      );
      if (!label) return;
      const date = new Date();
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth() + index);
      const month = months[index] ?? date.toISOString().slice(0, 7);
      result.set(tab.id, { href: label.text === "All" ? "/calendar" : `/calendar?month=${month}` });
      if (label.text !== "All" && events.length && months[index])
        result.set(label.id, {
          text: new Date(month + "-01T12:00:00Z").toLocaleDateString("en-GB", {
            month: "short",
            timeZone: "UTC",
          }),
        });
    });
  const feature = events.find(
    (event) =>
      event.image &&
      event.imageWidth &&
      event.imageHeight &&
      Math.abs(event.imageWidth / event.imageHeight - 16 / 9) < 0.002,
  );
  const featureNode = nodes.find((node) => node.name === "Next event");
  if (feature && featureNode) {
    const candidate = visibleHomeMedia([
      {
        slot: "calendar-feature",
        image: feature.image,
        muxPlaybackId: null,
        width: feature.imageWidth!,
        height: feature.imageHeight!,
        title: feature.name,
        alt: feature.name,
        href: feature.link,
        published: feature.published,
      },
    ])[0];
    if (candidate) {
      result.set(featureNode.id, { href: feature.link || `/calendar/${feature.id}` });
      for (const child of descendants(featureNode))
        if (child.name === "Media slot") result.set(child.id, { media: candidate });
    }
  }
  const eventRows = nodes.filter((node) => node.name === "Event row");
  eventRows.forEach((row, index) => {
    const event = events[index];
    if (!event) return;
    result.set(row.id, { href: event.link || `/calendar/${event.id}` });
    for (const child of descendants(row)) {
      if (child.text === "Title") result.set(child.id, { text: event.name });
      if (child.text === "Label")
        result.set(child.id, {
          text: [event.discipline, event.location].filter(Boolean).join(" · "),
        });
      if (child.text === "DD") result.set(child.id, { text: event.date.slice(8, 10) });
      if (child.text === "MON")
        result.set(child.id, {
          text: new Date(`${event.date}T12:00:00Z`)
            .toLocaleString("en-ZA", { month: "short", timeZone: "UTC" })
            .toUpperCase(),
        });
    }
  });
  return result;
}

const NAV_ITEMS = [
  { label: "Home", href: "/" },
  { label: "Watch", href: "/watch" },
  { label: "Brands", href: "/brands" },
  { label: "Academy", href: "/academy" },
  { label: "Creators", href: "/creators" },
  { label: "Social", href: "/social" },
  { label: "News", href: "/news" },
  { label: "Advertise", href: "/advertise" },
  { label: "Contact", href: "/enquire" },
] as const;

const ECOSYSTEM_PILLARS = [
  {
    id: "academy",
    code: "01",
    slot: "channel-academy",
    name: "TNGO Academy",
    tagline: "Structured marksmanship courses, Firearms 101, and interactive training",
    headline: "Structured Training That Raises the Standard of Ownership",
    description:
      "Unlock permanent, searchable courses built with certified range faculty—from Firearms 101 fundamentals to positional precision rifle, pistol mechanics, and gunsmithing.",
    ctaLabel: "Explore TNGO Academy",
    ctaHref: "/academy",
    highlights: [
      { label: "Firearms 101", detail: "Safe handling, storage, cleaning & familiarisation" },
      { label: "Range Drills", detail: "Interactive timed standards & measurable progress" },
      { label: "Verified Faculty", detail: "Chaptered lessons with searchable transcripts" },
    ],
  },
  {
    id: "creators",
    code: "02",
    slot: "channel-creators",
    name: "Creators",
    tagline: "Keep 100% of your IP with clear income reporting and zero strikes",
    headline: "Publish Without Shadowbans, Strikes, or Surprise Demonetization",
    description:
      "Mainstream algorithms throttle firearms educators, builders, and filmmakers overnight. On TNGO.TV, creators retain full catalog ownership, clear income breakdowns, and real verified human views.",
    ctaLabel: "Explore Creators",
    ctaHref: "/creators",
    highlights: [
      { label: "100% IP Ownership", detail: "Your films and audience stay permanently yours" },
      { label: "Clear Creator Income", detail: "Transparent performance & settlement reporting" },
      { label: "Zero Strikes", detail: "Built around shooting sports and outdoor creators" },
    ],
  },
  {
    id: "social",
    code: "03",
    slot: "flares",
    name: "TNGO Social Platform",
    tagline: "Verified shooter community with photo Flares, Video Stories & Squads",
    headline: "The Best of Social & Video—Without Fake Accounts or Censorship",
    description:
      "Share Flares photo posts, vertical Video Stories, and full-length video inside a verified human community. React with Hit, Miss, Flip, and Bunker across Member and Brand feeds.",
    ctaLabel: "Explore TNGO Social",
    ctaHref: "/social",
    highlights: [
      {
        label: "Posts & Stories Tabs",
        detail: "Dedicated Flares photo posts and vertical Video Stories",
      },
      {
        label: "Scout · Track · Squad",
        detail: "Verified discovery, chronological feeds & range crews",
      },
      {
        label: "Hit · Miss · Flip · Bunker",
        detail: "For a Like, For a dud, Share, and Save for later",
      },
    ],
  },
  {
    id: "brands",
    code: "04",
    slot: "channel-brands",
    name: "For Brands",
    tagline: "Official manufacturer channels, embeddable TNGO Player & Zin.Zan retail reach",
    headline: "End the YouTube Black Screen and Connect Every Film to Retail",
    description:
      "Host your official brand channel without takedown risk, embed the TNGO Player directly onto your own website, and connect viewers to nationwide dealers through Zin.Zan.",
    ctaLabel: "Explore For Brands",
    ctaHref: "/brands",
    highlights: [
      { label: "Embeddable Player", detail: "Drop TNGO playback onto your product pages" },
      { label: "Verified Human Views", detail: "Real audience analytics with zero bot inflation" },
      { label: "Zin.Zan Commerce", detail: "In-video gear discovery" },
    ],
  },
] as const;

const FORMATS = [
  {
    key: "films",
    slot: "films",
    code: "01",
    title: "Films",
    meta: "Widescreen Broadcast",
    body: "Original series, range breakdowns, live broadcasts, and full-length manufacturer films.",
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
    href: "/watch/short-form",
    cta: "Watch Stories",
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

const SOCIAL_ACTIONS = [
  { name: "Hit", meaning: "Like", desc: "For a Like" },
  { name: "Miss", meaning: "Dislike", desc: "For a dud" },
  { name: "Flip", meaning: "Share", desc: "Share" },
  { name: "Bunker", meaning: "Save", desc: "Save for later" },
] as const;

const OPPORTUNITIES = [
  {
    slot: "opportunity-brands",
    code: "01",
    title: "For Brands",
    body: "Official verified manufacturer channels, embeddable player hosting, and Zin.Zan in-video shopping.",
    href: "/brands",
    cta: "Open Brands",
  },
  {
    slot: "opportunity-creators",
    code: "02",
    title: "For Creators",
    body: "Keep 100% of your catalog with clear income reporting and zero algorithmic shadowbans.",
    href: "/creators",
    cta: "Join as Creator",
  },
  {
    slot: "opportunity-advertise",
    code: "03",
    title: "Advertise",
    body: "Reach real verified adult shooters with transparent delivery metrics and zero bot waste.",
    href: "/advertise",
    cta: "View Advertising",
  },
] as const;

const ACADEMY_TRACKS = [
  {
    slug: "firearms-101",
    slot: "academy-firearms-101",
    title: "Firearms 101",
    desc: "Safe handling, storage, cleaning & responsible ownership foundations.",
  },
  {
    slug: "sport-shooting",
    slot: "academy-sport-shooting",
    title: "Sport Shooting",
    desc: "Precision rifle, practical pistol, 3-Gun, and stage strategy.",
  },
  {
    slug: "skills-and-training",
    slot: "academy-skills-and-training",
    title: "Skills & Training",
    desc: "Structured live-fire benchmarks, grip mechanics, and par-time drills.",
  },
  {
    slug: "advanced-skills",
    slot: "academy-advanced-skills",
    title: "Advanced Skills",
    desc: "Long-range wind calls, positional barricades, and high-speed transitions.",
  },
  {
    slug: "gunsmith",
    slot: "academy-gunsmith",
    title: "Gunsmith",
    desc: "Armorer maintenance, barrel fitting, optic mounting, and bench craft.",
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

function SlotVisual({
  record,
  fallbackLabel,
  aspectClass = "aspect-video",
  priority = false,
}: {
  record?: HomeMediaRecord;
  fallbackLabel: string;
  aspectClass?: string;
  priority?: boolean;
}) {
  if (record?.playbackEndpoint) {
    return (
      <div className={`relative ${aspectClass} overflow-hidden bg-[#0B0C0E]`}>
        <FilmPlayer
          title={record.title || fallbackLabel}
          endpoint={record.playbackEndpoint}
          poster={record.image || undefined}
          priorityPoster={priority}
        />
      </div>
    );
  }
  if (record?.image) {
    return (
      <div className={`relative ${aspectClass} overflow-hidden bg-[#0B0C0E]`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={record.image}
          srcSet={record.srcSet ?? `${record.image} 1x`}
          alt={record.alt || record.title || fallbackLabel}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          className="h-full w-full object-cover object-center"
        />
      </div>
    );
  }
  return (
    <div
      className={`r1-card-backdrop relative ${aspectClass} overflow-hidden`}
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
          className="block overflow-hidden border border-[#262A30] bg-[#141619]"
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
            <div className="r1-card-backdrop aspect-video" aria-hidden="true" />
          )}
        </Link>
        <div className="min-w-0">
          <Link
            prefetch={false}
            href={story.href}
            className="text-base font-bold leading-snug text-white transition-colors hover:text-[#C8E600]"
          >
            {story.headline}
          </Link>
          <p className="r1-mono mt-1.5 text-[11px] font-semibold text-[#C8E600]">
            {formatDate(story.date)}
          </p>
        </div>
      </article>
    );
  }
  return (
    <article className="flex flex-col border border-[#262A30] bg-[#141619]">
      <Link prefetch={false} href={story.href} className="block overflow-hidden">
        {story.image ? (
          <div className="aspect-video overflow-hidden bg-[#0B0C0E]">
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
          <div className="r1-card-backdrop aspect-video" aria-hidden="true" />
        )}
      </Link>
      <div className="p-4">
        <p className="r1-mono text-[11px] font-semibold text-[#C8E600]">{formatDate(story.date)}</p>
        <Link
          prefetch={false}
          href={story.href}
          className="mt-1.5 block text-base font-bold leading-snug text-white transition-colors hover:text-[#C8E600]"
        >
          {story.headline}
        </Link>
      </div>
    </article>
  );
}

export type HomeFrames = Record<string, unknown>;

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

export function HomepageView(props: {
  content: HomepageContent;
  media?: readonly HomeMediaRecord[];
  news?: HomeNewsFeed;
  events?: readonly CalendarEvent[];
  preview?: boolean;
  frames?: HomeFrames;
}) {
  const { device } = useViewport();
  const [menuOpen, setMenuOpen] = React.useState(false);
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
  const slotMap = new Map(visibleMedia.map((item) => [item.slot, item]));
  const heroRecord =
    (device === "phone" ? slotMap.get("hero-phone") : undefined) ??
    slotMap.get("hero") ??
    sectionImageRecord("hero", heroSection);
  const introRecord = slotMap.get("intro") ?? sectionImageRecord("intro", eventsSection);
  const brandSpotlightRecord =
    slotMap.get("channel-brands") ?? sectionImageRecord("channel-brands", brandsSection);
  const appScreenRecord = slotMap.get("app-screen");
  const appDownloadSlots = (["app-icon", "app-store", "google-play"] as const)
    .map((slot) => slotMap.get(slot))
    .filter((item): item is HomeMediaRecord => Boolean(item && item.href));

  const heroTitleCustom = heroRecord?.title || customSectionTitle(heroSection, "Card wheel");
  const heroKicker = heroSection?.label?.trim() || "TNGO.TV · INDEPENDENT BROADCAST NETWORK";
  const heroIntro =
    heroSection?.text?.trim() ||
    "Uncensored video, live broadcasts, verified social, and TNGO Academy—built without shadowbans, takedowns, or bot traffic.";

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
    slotMap.get(activePillar.slot) ?? sectionImageRecord(activePillar.slot, activePillarSection);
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
    <div id="home-exact" className="tngo-home-r1">
      {/* Mount live AgeGateBoundary via EditorialHeader without injecting legacy chrome */}
      <EditorialHeader active="Home" frame={null} />

      {/* Top Navigation */}
      <header className="r1-header">
        <div className="r1-container r1-header-inner">
          <Link
            prefetch={false}
            href="/"
            aria-label="TNGO.TV home"
            className="flex items-center gap-2.5"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/branding/tngo-white-380.webp"
              srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
              sizes="96px"
              alt="TNGO"
              width={96}
              height={38}
              className="h-7 w-auto"
            />
            <span className="r1-mono border border-[#262A30] bg-[#141619] px-1.5 py-0.5 text-[10px] font-bold text-[#C8E600]">
              TV
            </span>
          </Link>

          <nav className="r1-nav-links" aria-label="Primary">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                prefetch={false}
                href={item.href}
                className="r1-nav-link"
                aria-current={item.href === "/" ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              prefetch={false}
              href="/search"
              data-home-layer="Icon/Search"
              aria-label="Search TNGO"
              className="r1-btn-ghost !min-h-[38px] !px-2.5"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
            </Link>
            <Link
              prefetch={false}
              href="/sign-in"
              className="r1-btn-ghost r1-desktop-sm !min-h-[38px] !px-3.5"
            >
              Sign in
            </Link>
            <Link prefetch={false} href="/sign-up" className="r1-btn-lime !min-h-[38px] !px-4">
              Join TNGO
            </Link>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              onClick={() => setMenuOpen((prev) => !prev)}
              className="r1-btn-ghost r1-mobile-only !min-h-[38px] !px-3"
            >
              {menuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            aria-label="Mobile"
            className="border-t border-[#262A30] bg-[#0D0F12] px-5 py-4 lg:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  prefetch={false}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="r1-nav-link"
                  aria-current={item.href === "/" ? "page" : undefined}
                >
                  {item.label}
                </Link>
              ))}
              <Link
                prefetch={false}
                href="/sign-in"
                onClick={() => setMenuOpen(false)}
                className="r1-nav-link"
              >
                Sign in
              </Link>
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content">
        {/* 1. MONUMENTAL OPENING HERO */}
        <section className="edHomeHero py-8 lg:py-10">
          <div className="r1-container">
            <div className="r1-stage-backdrop relative overflow-hidden border border-[#262A30]">
              <div className="relative flex min-h-[500px] flex-col justify-end p-6 sm:min-h-[560px] sm:p-10 lg:min-h-[600px] lg:p-14">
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
                  className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-r from-[#0B0C0E]/95 via-[#0B0C0E]/75 to-[#0B0C0E]/20"
                  aria-hidden="true"
                />
                <div
                  className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-t from-[#0B0C0E]/90 via-transparent to-[#0B0C0E]/30"
                  aria-hidden="true"
                />

                <div className="relative z-10 max-w-4xl">
                  <div className="r1-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
                    <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
                    <span>{heroKicker}</span>
                  </div>

                  <h1 className="mt-3 text-4xl font-bold leading-[1.03] tracking-[-0.03em] text-white sm:text-6xl lg:text-[72px]">
                    {heroTitleCustom ? (
                      heroTitleCustom.split(/\r?\n/).map((line, idx, all) => (
                        <span
                          key={`${line}-${idx}`}
                          className={
                            idx === all.length - 1 && all.length > 1
                              ? "block text-[#C8E600]"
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
                        <span className="block text-[#C8E600]">Built for Shooters.</span>
                      </>
                    )}
                  </h1>

                  <p className="mt-5 max-w-xl text-base leading-relaxed text-[#E5E7EB] sm:text-lg">
                    {heroIntro}
                  </p>

                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <Link prefetch={false} href="/sign-up" className="r1-btn-lime">
                      Join TNGO
                    </Link>
                    <Link prefetch={false} href="/watch" className="r1-btn-ghost">
                      Watch Now
                    </Link>
                    <Link prefetch={false} href="/brands" className="r1-btn-ghost">
                      Official Brands
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. FEATURED SHOOTER & PRODUCT SPOTLIGHT */}
        <section id="about" className="border-t border-[#262A30] bg-[#0B0C0E] py-14 lg:py-16">
          <div className="r1-container">
            <div className="border-b border-[#262A30] pb-5">
              <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                WEEKLY SPOTLIGHTS
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {introRecord?.title || "The range, the workshop, the field. On screen."}
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Featured Shooter */}
              <article className="flex flex-col justify-between border border-[#262A30] bg-[#141619]">
                <div>
                  <SlotVisual record={introRecord} fallbackLabel="FEATURED SHOOTER" />
                  <div className="p-6">
                    <span className="r1-mono text-xs font-semibold text-[#C8E600]">
                      FEATURED SHOOTER
                    </span>
                    <h3 className="mt-2 text-2xl font-bold tracking-tight text-white">
                      Competitors, Builders &amp; Field Marksmen
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                      Follow real shooters across precision rifle, practical pistol, 3-Gun, and
                      backcountry expeditions—with zero algorithmic throttling.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-[#262A30] px-6 py-4">
                  <Link
                    prefetch={false}
                    href="/social"
                    className="r1-btn-lime !min-h-[40px] !text-xs"
                  >
                    Follow on Social
                  </Link>
                  <Link
                    prefetch={false}
                    href="/calendar"
                    className="r1-btn-ghost !min-h-[40px] !text-xs"
                  >
                    Match Schedule
                  </Link>
                </div>
              </article>

              {/* Product Spotlight */}
              <article className="flex flex-col justify-between border border-[#262A30] bg-[#141619]">
                <div>
                  <SlotVisual record={brandSpotlightRecord} fallbackLabel="PRODUCT SPOTLIGHT" />
                  <div className="p-6">
                    <span className="r1-mono text-xs font-semibold text-[#C8E600]">
                      {brandsSection?.label?.trim() || "PRODUCT SPOTLIGHT"}
                    </span>
                    <h3 className="mt-2 text-2xl font-bold tracking-tight text-white">
                      {customSectionTitle(brandsSection, "Brands") ||
                        "Official Manufacturer Hardware & Gear"}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                      {brandsSection?.text?.trim() ||
                        "Explore firearms, optics, and field gear directly from official verified brand channels—connected to Zin.Zan retail availability."}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-[#262A30] px-6 py-4">
                  <Link
                    prefetch={false}
                    href="/brands"
                    className="r1-btn-lime !min-h-[40px] !text-xs"
                  >
                    Explore Brands
                  </Link>
                  <Link
                    prefetch={false}
                    href="/watch"
                    className="r1-btn-ghost !min-h-[40px] !text-xs"
                  >
                    Watch Brand Films
                  </Link>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* 3. LATEST NEWS (BKFC-Structured 2-Column Broadcast Newsroom Wired to D1) */}
        <section id="news" className="border-t border-[#262A30] bg-[#0B0C0E] py-14 lg:py-16">
          <div className="r1-container">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-5">
              <div>
                <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  {newsSection?.label?.trim() || "TNGO NEWSROOM"}
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {customSectionTitle(newsSection, "News") || "LATEST NEWS"}
                </h2>
              </div>
              <Link prefetch={false} href="/news" className="r1-btn-ghost !min-h-[40px] !text-xs">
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
                    className="block overflow-hidden border border-[#262A30] bg-[#141619]"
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
                      <div className="r1-card-backdrop aspect-video" aria-hidden="true" />
                    )}
                  </Link>
                  <h3 className="mt-5 text-xl font-bold leading-snug text-white sm:text-2xl">
                    <Link
                      prefetch={false}
                      href={feed.lead.href}
                      className="text-white transition-colors hover:text-[#C8E600]"
                    >
                      {feed.lead.headline}
                    </Link>
                  </h3>
                  <p className="r1-mono mt-2 text-xs font-semibold text-[#C8E600]">
                    {formatDate(feed.lead.date)}
                  </p>
                  <div className="mt-4">
                    <Link
                      prefetch={false}
                      href={feed.lead.href}
                      className="r1-btn-lime !min-h-[40px] !text-xs"
                    >
                      READ ARTICLE
                    </Link>
                  </div>
                </article>

                {/* Right: Compact Side-Rail Articles */}
                <div className="flex flex-col lg:col-span-6">
                  {feed.side.slice(0, 4).map((story) => (
                    <div key={story.slug} className="border-t border-[#262A30] first:border-t-0">
                      <NewsStoryCard story={story} compact />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="border border-[#262A30] bg-[#141619] p-6 lg:col-span-6">
                  <div
                    className="r1-card-backdrop aspect-video border border-[#262A30]"
                    aria-hidden="true"
                  />
                  <p className="r1-mono mt-4 text-xs font-semibold text-[#C8E600]">
                    INDEPENDENT REPORTING
                  </p>
                  <h3 className="mt-1.5 text-xl font-bold text-white">
                    Daily Shooting Sports, Competition &amp; Industry Coverage
                  </h3>
                  <p className="mt-2 text-sm text-[#9CA3AF]">
                    Articles approved in the TNGO Newsroom publish here automatically alongside the
                    Monday MUSE lead feature.
                  </p>
                  <div className="mt-4">
                    <Link
                      prefetch={false}
                      href="/news"
                      className="r1-btn-lime !min-h-[40px] !text-xs"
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
                      className="flex flex-col justify-center border border-[#262A30] bg-[#141619] p-5 transition-colors hover:border-[#C8E600]"
                    >
                      <span className="r1-mono text-xs font-semibold text-[#C8E600]">
                        {title.toUpperCase()}
                      </span>
                      <span className="mt-1 text-base font-bold text-white">{title}</span>
                      <span className="mt-1 text-xs text-[#9CA3AF]">{desc}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Category Rows (Never Hidden When Empty) */}
            {categoryRows.map((row) => {
              const rowStories = (feed.categories[row.id] ?? []).slice(0, 3);
              return (
                <div key={row.id} className="mt-12 border-t border-[#262A30] pt-8">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="text-xl font-bold text-white">{row.title}</h3>
                      {row.sponsored ? (
                        <span className="inline-flex items-center gap-2 border border-[#262A30] bg-[#141619] px-2.5 py-1 text-[11px] text-[#9CA3AF]">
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
                      className="r1-mono text-xs font-semibold text-[#C8E600] hover:text-white"
                    >
                      More →
                    </Link>
                  </div>
                  {rowStories.length > 0 ? (
                    <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
                      {rowStories.map((story) => (
                        <NewsStoryCard key={story.slug} story={story} />
                      ))}
                    </div>
                  ) : (
                    <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
                      {[0, 1, 2].map((slotIdx) => (
                        <div
                          key={`${row.id}-empty-${slotIdx}`}
                          className="border border-[#262A30] bg-[#141619]"
                        >
                          <div className="r1-card-backdrop aspect-video" aria-hidden="true" />
                          <div className="p-4">
                            <p className="text-xs text-[#9CA3AF]">
                              Published {row.title} articles appear here.
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 4. UPCOMING EVENTS (Wired to Live D1 Calendar) */}
        <section
          id="sporting-calendar"
          className="border-t border-[#262A30] bg-[#141619] py-14 lg:py-16"
        >
          <div className="r1-container">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-5">
              <div className="flex items-center gap-3">
                <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {customSectionTitle(eventsSection, "Events") || "UPCOMING EVENTS"}
                </h2>
                {events.length > 0 ? (
                  <span className="r1-mono border border-[#C8E600]/50 bg-[#0B0C0E] px-2.5 py-0.5 text-xs font-bold text-[#C8E600]">
                    {events.length}
                  </span>
                ) : null}
              </div>
              <Link
                prefetch={false}
                href="/calendar"
                className="r1-btn-ghost !min-h-[40px] !text-xs"
              >
                FULL CALENDAR
              </Link>
            </div>

            {events.length > 0 ? (
              <div className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {events.slice(0, 3).map((ev) => (
                  <article
                    key={ev.id}
                    className="flex flex-col justify-between border border-[#262A30] bg-[#0B0C0E]"
                  >
                    <div>
                      <div className="relative aspect-video overflow-hidden border-b border-[#262A30] bg-[#141619]">
                        {ev.image ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={ev.image}
                            alt={ev.name}
                            className="h-full w-full object-cover object-center"
                          />
                        ) : (
                          <div className="r1-card-backdrop h-full w-full" aria-hidden="true" />
                        )}
                      </div>
                      <div className="p-5">
                        <p className="r1-mono text-xs font-semibold text-[#C8E600]">
                          {formatDate(ev.date)}
                          {ev.discipline ? ` · ${ev.discipline.toUpperCase()}` : ""}
                        </p>
                        <h3 className="mt-1.5 text-lg font-bold leading-snug text-white">
                          {ev.name}
                        </h3>
                        {ev.location ? (
                          <p className="mt-1.5 text-xs text-[#9CA3AF]">{ev.location}</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="border-t border-[#262A30] px-5 py-4">
                      <Link
                        prefetch={false}
                        href={ev.link || `/calendar/${ev.id}`}
                        className="r1-btn-lime w-full !min-h-[40px] !text-xs"
                      >
                        VIEW EVENT
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border border-[#262A30] bg-[#0B0C0E] p-6">
                <div>
                  <p className="r1-mono text-xs font-semibold text-[#C8E600]">
                    {eventsSection?.label?.trim() || "MATCH & TRADE SHOW SCHEDULE"}
                  </p>
                  <p className="mt-1 text-sm text-[#9CA3AF]">
                    {eventsSection?.text?.trim() ||
                      "Upcoming PRS, NRL, 3-Gun, IPSC, Clay Shooting, and trade show fixtures appear here as they are published in the calendar."}
                  </p>
                </div>
                <Link
                  prefetch={false}
                  href="/calendar"
                  className="r1-btn-lime !min-h-[40px] !text-xs"
                >
                  BROWSE CALENDAR
                </Link>
              </div>
            )}
          </div>
        </section>

        {/* 5. INTERACTIVE 4-PILLAR ECOSYSTEM SWITCHBOARD */}
        <section id="channels" className="border-t border-[#262A30] bg-[#0B0C0E] py-14 lg:py-16">
          <div className="r1-container">
            <div className="flex flex-col gap-3 border-b border-[#262A30] pb-6 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  EXPLORE THE TNGO ECOSYSTEM
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  One Verified Account. Four Broadcast Pillars.
                </h2>
              </div>
              <p className="max-w-md text-sm text-[#9CA3AF]">
                Select any pillar to explore how Academy, Creators, TNGO Social, and Official Brand
                Channels work together inside one independent network.
              </p>
            </div>

            <div className="grid grid-cols-1 border-b border-[#262A30] lg:grid-cols-12">
              <div
                role="tablist"
                aria-label="TNGO ecosystem pillars"
                className="flex overflow-x-auto border-b border-[#262A30] lg:col-span-5 lg:flex-col lg:overflow-visible lg:border-b-0 lg:border-r"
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
                      className="r1-eco-tab shrink-0 border-r border-[#262A30] px-5 py-4 text-[#9CA3AF] hover:bg-[#141619]/70 hover:text-white lg:w-full lg:border-b lg:border-r-0 lg:px-6 lg:py-5 last:border-b-0 last:border-r-0"
                    >
                      <span
                        className={`r1-mono block text-xs font-semibold ${
                          selected ? "text-[#C8E600]" : "text-[#6B7280]"
                        }`}
                      >
                        {pillar.code}
                      </span>
                      <span className="mt-1 block text-lg font-bold text-inherit lg:text-xl">
                        {pillar.name}
                      </span>
                      <span className="mt-1 hidden text-xs text-[#9CA3AF] lg:block">
                        {pillar.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="p-6 sm:p-8 lg:col-span-7">
                <SlotVisual
                  record={activePillarMedia}
                  fallbackLabel={`${activePillar.code} · ${activePillar.name.toUpperCase()}`}
                />
                <div className="mt-5">
                  <span className="r1-mono text-xs font-semibold text-[#C8E600]">
                    {activePillar.code} / {activePillar.name}
                  </span>
                  <h3 className="mt-1.5 text-2xl font-bold text-white">{activePillarHeadline}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">
                    {activePillarDescription}
                  </p>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#262A30] pt-4 sm:grid-cols-3">
                  {activePillar.highlights.map((item) => (
                    <div key={item.label}>
                      <p className="text-sm font-semibold text-white">{item.label}</p>
                      <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">{item.detail}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-6 border-t border-[#262A30] pt-5">
                  <Link prefetch={false} href={activePillar.ctaHref} className="r1-btn-lime">
                    {activePillar.ctaLabel}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. THREE FORMATS (Films · Stories · Flares) */}
        <section
          id="how-it-works"
          className="border-t border-[#262A30] bg-[#141619] py-14 lg:py-16"
        >
          <div className="r1-container">
            <div className="border-b border-[#262A30] pb-5">
              <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                BUILT FOR EVERY FORMAT
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Films, Stories, and Flares
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {FORMATS.map((fmt) => (
                <article
                  key={fmt.key}
                  className={`edHomeFormat-${fmt.key} flex flex-col justify-between border border-[#262A30] bg-[#0B0C0E]`}
                >
                  <div>
                    <SlotVisual
                      record={slotMap.get(fmt.slot)}
                      fallbackLabel={fmt.title.toUpperCase()}
                    />
                    <div className="p-5">
                      <div className="flex items-center justify-between">
                        <span className="r1-mono text-xs font-semibold text-[#C8E600]">
                          {fmt.code}
                        </span>
                        <span className="r1-mono text-xs text-[#9CA3AF]">{fmt.meta}</span>
                      </div>
                      <h3 className="mt-2 text-xl font-bold text-white">{fmt.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{fmt.body}</p>
                    </div>
                  </div>
                  <div className="border-t border-[#262A30] px-5 py-4">
                    <Link
                      prefetch={false}
                      href={fmt.href}
                      className="r1-mono text-xs font-semibold text-[#C8E600] hover:text-white"
                    >
                      {fmt.cta} →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 7. TNGO SOCIAL PLATFORM INTERACTIVE SHOWCASE */}
        <section id="flares-app" className="border-t border-[#262A30] bg-[#0B0C0E] py-14 lg:py-16">
          <div className="r1-container">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-6">
                <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  TNGO SOCIAL PLATFORM
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Share Flares &amp; Stories From the Range
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#9CA3AF]">
                  Post rifle builds, target groups, and range days in a verified shooter community
                  split cleanly into <strong className="text-white">Posts (Flares)</strong> and{" "}
                  <strong className="text-white">Stories (Video)</strong>—powered by Scout, Track,
                  and Squad.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-3">
                  {SOCIAL_ACTIONS.map((act) => (
                    <div key={act.name} className="border border-[#262A30] bg-[#141619] p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-bold text-white">{act.name}</span>
                        <span className="r1-mono text-[11px] font-semibold text-[#C8E600]">
                          {act.meaning}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#9CA3AF]">{act.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link prefetch={false} href="/social" className="r1-btn-lime">
                    Open TNGO Social
                  </Link>
                  <Link prefetch={false} href="/sign-up" className="r1-btn-ghost">
                    Claim Your @Handle
                  </Link>
                </div>

                {appDownloadSlots.length > 0 ? (
                  <div className="r1-app-badges mt-6">
                    {appDownloadSlots.map((badge) => (
                      <Link
                        key={badge.slot}
                        prefetch={false}
                        href={badge.href}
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
                          <span className="r1-btn-ghost">{badge.title || badge.slot}</span>
                        )}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* Interactive Social Card Preview */}
              <div className="lg:col-span-6">
                <div className="mx-auto max-w-md overflow-hidden rounded-2xl border border-[#363C45] bg-[#141619]">
                  <div className="flex items-center justify-between border-b border-[#262A30] bg-[#0B0C0E] px-4 py-3">
                    <span className="r1-mono text-xs font-bold text-white">TNGO SOCIAL</span>
                    <span className="r1-mono text-[11px] text-[#9CA3AF]">MEMBER FEED</span>
                  </div>

                  <div
                    className="grid grid-cols-2 border-b border-[#262A30] bg-[#0B0C0E]"
                    role="tablist"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={socialTab === "posts"}
                      onClick={() => setSocialTab("posts")}
                      className={`min-h-[40px] border-b-2 text-xs font-semibold ${
                        socialTab === "posts"
                          ? "border-[#C8E600] text-white"
                          : "border-transparent text-[#9CA3AF]"
                      }`}
                    >
                      Posts (Flares)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={socialTab === "stories"}
                      onClick={() => setSocialTab("stories")}
                      className={`min-h-[40px] border-b-2 text-xs font-semibold ${
                        socialTab === "stories"
                          ? "border-[#C8E600] text-white"
                          : "border-transparent text-[#9CA3AF]"
                      }`}
                    >
                      Stories (Video)
                    </button>
                  </div>

                  <div className="p-4">
                    <SlotVisual
                      record={
                        appScreenRecord ?? slotMap.get(socialTab === "posts" ? "flares" : "stories")
                      }
                      fallbackLabel={socialTab === "posts" ? "Flares photo post" : "Video story"}
                      aspectClass={socialTab === "posts" ? "aspect-[4/5]" : "aspect-[9/14]"}
                    />
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="r1-mono text-[11px] font-semibold text-[#C8E600]">
                        {socialTab === "posts"
                          ? "FLARES · PHOTO POSTS"
                          : "STORIES · VERTICAL VIDEO"}
                      </span>
                      <span className="r1-mono text-[11px] text-[#9CA3AF]">
                        SCOUT · TRACK · SQUAD
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                      {socialTab === "posts"
                        ? "Static photo posts for builds, optics, target groups, and range logs."
                        : "Vertical video updates from range sessions, matches, and workshops."}
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-1 border-t border-[#262A30] bg-[#0B0C0E] p-2">
                    <button
                      type="button"
                      aria-pressed={activeReaction === "hit"}
                      onClick={() => setActiveReaction((prev) => (prev === "hit" ? null : "hit"))}
                      className={`r1-mono min-h-[36px] text-[11px] font-semibold ${
                        activeReaction === "hit"
                          ? "bg-[#C8E600] text-[#0B0C0E]"
                          : "text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      Hit
                    </button>
                    <button
                      type="button"
                      aria-pressed={activeReaction === "miss"}
                      onClick={() => setActiveReaction((prev) => (prev === "miss" ? null : "miss"))}
                      className={`r1-mono min-h-[36px] text-[11px] font-semibold ${
                        activeReaction === "miss"
                          ? "bg-[#262A30] text-white"
                          : "text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      Miss
                    </button>
                    <button
                      type="button"
                      aria-pressed={flipped}
                      onClick={() => setFlipped((prev) => !prev)}
                      className={`r1-mono min-h-[36px] text-[11px] font-semibold ${
                        flipped ? "text-[#C8E600]" : "text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      {flipped ? "Flipped" : "Flip"}
                    </button>
                    <button
                      type="button"
                      aria-pressed={bunkered}
                      onClick={() => setBunkered((prev) => !prev)}
                      className={`r1-mono min-h-[36px] text-[11px] font-semibold ${
                        bunkered ? "text-[#C8E600]" : "text-[#9CA3AF] hover:text-white"
                      }`}
                    >
                      {bunkered ? "Bunkered" : "Bunker"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 8. WHY VERIFIED MEMBERS ONLY & PARTNER OPPORTUNITIES */}
        <section
          id="opportunities"
          className="border-t border-[#262A30] bg-[#141619] py-14 lg:py-16"
        >
          <div className="r1-container">
            <div className="grid grid-cols-1 gap-8 border-b border-[#262A30] pb-10 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  VERIFIED HUMAN COMMUNITY · PAID MEMBERSHIP
                </p>
                <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Real Shooters. Real Views. Clear Creator &amp; Brand Performance.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#9CA3AF] sm:text-base">
                  Free social platforms rely on anonymous burner accounts, bot farms, and silent
                  shadowbans. TNGO.TV is built for verified human members—giving brands honest
                  audience data and creators transparent income reporting.
                </p>
              </div>
              <div className="border border-[#262A30] bg-[#0B0C0E] p-5 lg:col-span-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">TNGO.TV (Verified Members)</span>
                  <span className="r1-mono font-semibold text-[#C8E600]">100% Human</span>
                </div>
                <div className="mt-2 h-2 w-full bg-[#141619]">
                  <div className="h-full w-full bg-[#C8E600]" />
                </div>
                <div className="mt-5 flex items-center justify-between text-xs">
                  <span className="text-[#9CA3AF]">Free Ad-Driven Social Feeds</span>
                  <span className="r1-mono text-[#9CA3AF]">Bot-Inflated &amp; Throttled</span>
                </div>
                <div className="mt-2 flex h-2 w-full bg-[#141619]">
                  <div className="h-full w-[38%] bg-[#363C45]" />
                  <div className="h-full w-[62%] border-l border-[#0B0C0E] bg-[#22262C]" />
                </div>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {OPPORTUNITIES.map((opp) => (
                <article
                  key={opp.code}
                  className="edOpportunity flex flex-col justify-between border border-[#262A30] bg-[#0B0C0E]"
                >
                  <div>
                    <SlotVisual
                      record={slotMap.get(opp.slot)}
                      fallbackLabel={opp.title.toUpperCase()}
                    />
                    <div className="p-5">
                      <span className="r1-mono text-xs font-semibold text-[#C8E600]">
                        {opp.code}
                      </span>
                      <h3 className="mt-1.5 text-xl font-bold text-white">{opp.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{opp.body}</p>
                    </div>
                  </div>
                  <div className="border-t border-[#262A30] px-5 py-4">
                    <Link
                      prefetch={false}
                      href={opp.href}
                      className="r1-mono text-xs font-semibold text-[#C8E600] hover:text-white"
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
        <section id="academy" className="border-t border-[#262A30] bg-[#0B0C0E] py-14 lg:py-16">
          <div className="r1-container">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-5">
              <div>
                <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  {academySection?.label?.trim() || "TNGO ACADEMY"}
                </p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {customSectionTitle(academySection, "Academy") ||
                    "Train With Discipline. Own With Confidence."}
                </h2>
              </div>
              <Link
                prefetch={false}
                href="/academy"
                className="r1-btn-ghost !min-h-[40px] !text-xs"
              >
                ALL COURSES
              </Link>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
              {ACADEMY_TRACKS.map((track) => (
                <Link
                  key={track.slug}
                  prefetch={false}
                  href={`/academy/${track.slug}`}
                  className="edCard flex flex-col justify-between border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
                >
                  <div>
                    <SlotVisual
                      record={slotMap.get(track.slot)}
                      fallbackLabel={track.title.toUpperCase()}
                    />
                    <div className="p-4">
                      <h3 className="text-base font-bold text-white">{track.title}</h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">{track.desc}</p>
                    </div>
                  </div>
                  <div className="border-t border-[#262A30] px-4 py-3">
                    <span className="r1-mono text-[11px] font-semibold text-[#C8E600]">
                      Explore →
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 10. PLATFORM INTEGRITY & JOIN TNGO CTA */}
        <section className="edJoin border-t border-[#262A30] bg-[#141619] py-14 lg:py-16">
          <div className="r1-container">
            <div className="grid grid-cols-1 gap-8 border border-[#262A30] bg-[#0B0C0E] p-7 lg:grid-cols-12 lg:items-center lg:p-10">
              <div className="lg:col-span-7">
                <p className="r1-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  PLATFORM INTEGRITY
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Accountability, Freedom of Expression &amp; Privacy
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#9CA3AF]">
                  TNGO rules on verification exist simply to protect the community from troll farms,
                  fake accounts, and bad-faith actors. Verification is performed by certified
                  external contractors that erase all data immediately.
                </p>
                <p className="mt-4 border-l-2 border-[#C8E600] pl-4 text-sm font-semibold text-white">
                  NO personal information is stored, sold, leased or provided to any external actors
                  or companies.
                </p>
              </div>
              <div className="flex flex-col gap-3 lg:col-span-5 lg:items-end">
                <Link prefetch={false} href="/sign-up" className="r1-btn-lime w-full sm:w-auto">
                  Join TNGO Now
                </Link>
                <Link prefetch={false} href="/enquire" className="r1-btn-ghost w-full sm:w-auto">
                  Contact TNGO Team
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Dark Footer */}
      <footer className="border-t border-[#262A30] bg-[#0B0C0E] py-10">
        <div className="r1-container flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/branding/tngo-white-160.webp"
              alt="TNGO"
              width={72}
              height={28}
              className="h-6 w-auto"
            />
            <span className="r1-mono text-xs text-[#9CA3AF]">© 2026 TNGO.TV</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <Link prefetch={false} href="/legal/terms" className="text-[#9CA3AF] hover:text-white">
              Terms
            </Link>
            <Link
              prefetch={false}
              href="/legal/privacy"
              className="text-[#9CA3AF] hover:text-white"
            >
              Privacy
            </Link>
            <Link
              prefetch={false}
              href="/legal/community"
              className="text-[#9CA3AF] hover:text-white"
            >
              Community
            </Link>
            <Link
              prefetch={false}
              href="/legal/copyright"
              className="text-[#9CA3AF] hover:text-white"
            >
              Copyright
            </Link>
            <Link
              prefetch={false}
              href="/legal/creators"
              className="text-[#9CA3AF] hover:text-white"
            >
              Creators Agreement
            </Link>
            <Link prefetch={false} href="/enquire" className="text-[#9CA3AF] hover:text-white">
              Contact
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
