"use client";
import { waitForAgeDialog } from "./figma-layouts/age-dialog";
import { useViewport } from "./device-hint";
import React, { type CSSProperties } from "react";
import Link from "./figma-layouts/visitor-navigation";
import { visibleHomeMedia, type HomeMediaRecord } from "../lib/domain/home-editorial";
import { emptyHomeNewsFeed, type HomeNewsFeed } from "../lib/domain/home-news";
import type { CalendarEvent } from "../lib/domain/calendar";
import type { HomepageContent } from "../lib/domain/homepage";
import { FilmPlayer } from "./watch/film-player";
import "./watch/watch.css";
import "./homepage/approved-homepage.css";
import { HomeNewsSection } from "./home-sections/home-news-section";
import { CalendarSection } from "./calendar/calendar-ui";
import { EditorialHeader, EditorialFooter } from "./editorial/public-shell";

type HomeContentNode = { id: string; parent: string | null; name: string; text: string | null };
export type HomeBinding = { media?: HomeMediaRecord; text?: string; href?: string };
/** Published D1 records fill the approved slots. Empty slots retain their exact
 * frame labels; publication never changes which homepage sections exist. */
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

type Paint = { type: string; color?: { r: number; g: number; b: number }; opacity?: number };
type TextMeasure = { unit: string; value?: number };
type FrameStyle = {
  type: string;
  fills: Paint[];
  strokes: Paint[];
  strokeWeight?: number;
  strokeBottomWeight?: number;
  cornerRadius?: number;
  opacity?: number;
  clipsContent?: boolean;
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: TextMeasure;
  letterSpacing?: TextMeasure;
  textAlignHorizontal?: string;
};
type LayoutNode = {
  id: string;
  parent: string | null;
  visible: boolean;
  box: number[] | null;
  style: number;
  text: string | null;
  name: string;
  textCase?: string;
};
type Layout = { id: string; styles: FrameStyle[]; nodes: LayoutNode[] };
type Device = "phone" | "desktop" | "tv";
const routes: Record<string, string> = {
  Home: "/",
  Watch: "/watch",
  Brands: "/brands",
  Creators: "/creators",
  Academy: "/academy",
  News: "/news",
  Account: "/account",
  "Sign in": "/sign-in",
  "Join TNGO": "/sign-up",
  "About TNGO": "/watch",
  "Partner with TNGO": "/advertise",
  "Teach on TNGO": "/academy/teach",
  "Become a creator": "/creators/sign-up",
  Films: "/watch",
  Stories: "/watch/short-form",
  Flares: "/watch?tab=flares#watch-flares",
};
function paint(value?: Paint) {
  if (!value?.color) return undefined;
  const { r, g, b } = value.color;
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${value.opacity ?? 1})`;
}
function nodeStyle(
  node: LayoutNode,
  parent: LayoutNode | undefined,
  style: FrameStyle,
): CSSProperties {
  const grid = (value: number) => Math.round(value * 64) / 64;
  const [x, y, width, height] = node.box!.map(grid);
  const text = style.type === "TEXT";
  return {
    position: parent ? "absolute" : "relative",
    left: parent ? 0 : undefined,
    top: parent ? 0 : undefined,
    transform: parent
      ? `translate(${x - grid(parent.box![0])}px, ${y - grid(parent.box![1])}px)`
      : undefined,
    width,
    height,
    margin: 0,
    padding: 0,
    border: 0,
    boxSizing: "border-box",
    backgroundColor: text ? undefined : paint(style.fills[0]),
    color: text ? paint(style.fills[0]) : undefined,
    borderRadius: style.cornerRadius,
    opacity: style.opacity,
    overflow: style.clipsContent ? "hidden" : undefined,
    overflowX: node.name.includes("swipe") ? "auto" : undefined,
    boxShadow: style.strokes.length
      ? style.strokeBottomWeight
        ? `inset 0 -${style.strokeBottomWeight}px 0 ${paint(style.strokes[0])}`
        : `inset 0 0 0 ${style.strokeWeight}px ${paint(style.strokes[0])}`
      : undefined,
    fontFamily: '"Plus Jakarta Sans", sans-serif',
    fontWeight: style.fontWeight,
    fontSize: style.fontSize,
    lineHeight:
      style.lineHeight?.unit === "PERCENT"
        ? `${style.lineHeight.value! / 100}`
        : style.lineHeight?.unit === "PIXELS"
          ? `${style.lineHeight.value}px`
          : undefined,
    textTransform:
      node.textCase === "UPPER"
        ? "uppercase"
        : node.textCase === "LOWER"
          ? "lowercase"
          : node.textCase === "TITLE"
            ? "capitalize"
            : undefined,
    letterSpacing: style.letterSpacing?.unit === "PIXELS" ? style.letterSpacing.value : undefined,
    textAlign: style.textAlignHorizontal?.toLowerCase() as CSSProperties["textAlign"],
    whiteSpace: text ? "pre" : undefined,
  };
}
function asset(node: LayoutNode, device: Device) {
  if (node.name === "TNGO wordmark") return `/homepage/${device}-imgTngoWordmark.png`;
  if (node.id.endsWith(";61:81"))
    return `/homepage/${device}-${device === "phone" ? "imgVector6" : "imgVector"}.svg`;
  if (device === "phone") {
    const suffixes = [";61:58", ";61:61", ";61:65", ";61:69", ";61:73", ";61:77"];
    const index = suffixes.findIndex((suffix) => node.id.endsWith(suffix));
    if (index >= 0) return `/homepage/phone-imgVector${index || ""}.svg`;
  }
}
/** Three owner-approved compositions. Dimensions and typography belong to the
 * source layout, not checker output or browser-specific reference overrides. */
// Each device frame is its own file; a visitor downloads only the frame their screen uses.
const frameFiles: Record<Device, () => Promise<{ default: unknown }>> = {
  phone: () => import("./homepage/frames/phone.json"),
  desktop: () => import("./homepage/frames/desktop.json"),
  tv: () => import("./homepage/frames/tv.json"),
};
export type HomeFrames = Partial<Record<Device, unknown>>;
function useHomeFrame(selected: Device, initial: HomeFrames) {
  const [loaded, setLoaded] = React.useState<HomeFrames>(initial);
  const missing = !loaded[selected];
  React.useEffect(() => {
    if (!missing) return;
    let live = true;
    void frameFiles[selected]().then((module) => {
      if (live) setLoaded((frames) => ({ ...frames, [selected]: module.default }));
    });
    return () => {
      live = false;
    };
  }, [selected, missing]);
  // While another screen size's frame downloads, the frame already here stays (scaled to fit).
  return (loaded[selected] ?? Object.values(loaded)[0]) as Layout | undefined;
}
const emptyRecords: readonly never[] = [];
function ApprovedHomepage({
  media = emptyRecords,
  news,
  events = emptyRecords,
  frames = {},
}: {
  media?: readonly HomeMediaRecord[];
  news?: HomeNewsFeed;
  events?: readonly CalendarEvent[];
  frames?: HomeFrames;
}) {
  const { device: wanted, width: viewport } = useViewport();
  const layout = useHomeFrame(wanted, frames);
  const frameWidth = layout?.nodes[0].box?.[2] ?? viewport;
  const selected: Device = frameWidth <= 700 ? "phone" : frameWidth >= 1920 ? "tv" : "desktop";
  const composition = React.useMemo(
    () =>
      layout ? (
        <HomeFrame layout={layout} selected={selected} media={media} news={news} events={events} />
      ) : null,
    [layout, selected, media, news, events],
  );
  if (!layout) return <main id="home-exact" aria-label="TNGO TV" aria-busy="true" />;
  const zoom =
    viewport === frameWidth
      ? undefined
      : Math.min(viewport, selected === "desktop" ? 1919 : viewport) / frameWidth;
  return (
    <main id="home-exact" aria-label="TNGO TV" data-figma-device={selected} style={{ zoom }}>
      {composition}
    </main>
  );
}

type DrawSection = (
  node: LayoutNode,
  inheritedAsset: boolean,
  id?: string,
  className?: string,
) => React.ReactNode;
function HomeSection({
  draw,
  node,
  id,
  className,
}: {
  draw: DrawSection;
  node: LayoutNode;
  id?: string;
  className?: string;
}) {
  return draw(node, false, id, className);
}

const subscribeToHydration = () => () => {};
const clientSnapshot = () => false;
const serverSnapshot = () => true;

function HomeSectionsBehindEntry({ draw }: { draw: () => React.ReactNode }) {
  const hydrating = React.useSyncExternalStore(
    subscribeToHydration,
    clientSnapshot,
    serverSnapshot,
  );
  if (hydrating && typeof document !== "undefined") {
    const dialog = document.querySelector<HTMLDialogElement>("#home-exact dialog.age[open]");
    if (dialog) React.use(waitForAgeDialog(dialog));
  }
  return draw();
}

// Resizing within a device frame only changes its scale.
function HomeFrame({
  layout,
  selected,
  media,
  news,
  events,
}: {
  layout: Layout;
  selected: Device;
  media: readonly HomeMediaRecord[];
  news?: HomeNewsFeed;
  events: readonly CalendarEvent[];
}) {
  const bindings = homeBindings(layout.nodes, media, news, events);
  const hasHeroImage = layout.nodes.some(
    (node) =>
      node.visible && node.name.startsWith("1 · Hero") && bindings.get(node.id)?.media?.image,
  );
  const leadWordmark = hasHeroImage
    ? undefined
    : layout.nodes.find((node) => node.visible && node.name === "TNGO wordmark");
  const byId = new Map(layout.nodes.map((node) => [node.id, node]));
  const children = new Map<string, LayoutNode[]>();
  for (const node of layout.nodes)
    if (node.parent) children.set(node.parent, [...(children.get(node.parent) ?? []), node]);
  function render(
    node: LayoutNode,
    inheritedAsset = false,
    identity?: string,
    className?: string,
  ): React.ReactNode {
    if (!node.visible || !node.box) return null;
    const style = layout.styles[node.style];
    const source = asset(node, selected);
    const binding = bindings.get(node.id);
    const published = binding?.media;
    const hero = node.name.startsWith("1 · Hero");
    let section = node;
    while (section.parent && byId.get(section.parent)?.parent) section = byId.get(section.parent)!;
    const parent = node.parent ? byId.get(node.parent) : undefined;
    const sectionIds: Record<string, string> = {
      "2": "about",
      "3": "channels",
      "4": "how-it-works",
      "5": "flares-app",
      "6": "news",
      "6b": "sporting-calendar",
      "7": "opportunities",
      "8": "academy",
    };
    const sectionId = sectionIds[section.name.split(" ·")[0]];
    const isMedia =
      node.name === "Media slot" ||
      node.name === "Media" ||
      node.name === "App screen" ||
      node.name.startsWith("1 · Hero");
    const isCard =
      parent?.name === "Channel cards" ||
      parent?.name.startsWith("Channel cards ·") ||
      parent?.name === "Academy channels" ||
      parent?.name.startsWith("Academy channels ·");
    const isFormat =
      sectionId === "how-it-works" &&
      ["Films", "Stories", "Flares"].includes(node.name) &&
      style.type !== "TEXT";
    const isOpportunity =
      sectionId === "opportunities" &&
      (parent?.name === "Cards" || parent?.name.startsWith("Cards ·"));
    const classes = [
      className ?? "",
      isCard ? "edCard" : "",
      isFormat ? `edHomeFormat-${node.name.toLowerCase()}` : "",
      isOpportunity ? "edOpportunity" : "",
      sectionId === "news" && isMedia ? "edNewsPlacecard" : "",
      node.name === "Event row" && !binding ? "edEventRowPlacecard" : "",
      node.name.startsWith("1 · Hero") ? "edHomeHero" : "",
      node.name.startsWith("9 · Join") ? "edJoin" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const kind =
      node.name === "App screen"
        ? "app-screen"
        : sectionId === "opportunities" || parent?.name === "Flares"
          ? "flare"
          : parent?.name === "Stories"
            ? "story"
            : "film";
    const footer = node.text?.startsWith("Terms · Privacy · Contact");
    const Heading = section.name.startsWith("1 ·") ? "h1" : "h2";
    const textContent = footer ? (
      <>
        <Link href="/legal/terms">Terms</Link>
        {" · "}
        <Link href="/legal/privacy">Privacy</Link>
        {" · "}
        <Link href="/advertise">Contact</Link>
        {" · © TNGO"}
      </>
    ) : node.text === "Headline" ? (
      <Heading className="edTextPlaceholder" data-placeholder={binding?.text ? undefined : "text"}>
        {binding?.text ?? node.text}
      </Heading>
    ) : (
      (binding?.text ?? node.text)
    );
    // Figma rounds the local baseline, whereas CSS line boxes round font
    // ascent and descent independently. Use the bundled font's hhea metrics
    // (1038 / -222 units per 1000 em) to preserve the approved text baseline.
    const fontSize = style.fontSize ?? 16;
    const lineHeight =
      style.lineHeight?.unit === "PERCENT"
        ? (fontSize * style.lineHeight.value!) / 100
        : (style.lineHeight?.value ?? fontSize * 1.26);
    const baseline = Math.round(lineHeight / 2 + (fontSize * (1.038 - 0.222)) / 2);
    const text =
      style.type === "TEXT" ? (
        footer ? (
          <div className="homeExactFooterText">{textContent}</div>
        ) : node.text?.includes("▶") ? (
          <svg className="homeExactGlyphText" role="img" aria-label="Video">
            <text x="0" y={baseline} fill="currentColor">
              {textContent}
            </text>
          </svg>
        ) : (
          <span className="homeExactText" style={{ top: baseline }}>
            {textContent}
          </span>
        )
      ) : (
        textContent
      );
    const content = (
      <>
        {source && (
          <>
            {node === leadWordmark && (
              <link
                rel="preload"
                as="image"
                type="image/webp"
                href={source}
                imageSrcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
                imageSizes={Math.ceil(node.box[2]) + "px"}
                fetchPriority="high"
              />
            )}
            <picture>
              {node.name === "TNGO wordmark" && (
                <source
                  type="image/webp"
                  srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
                  sizes={Math.ceil(node.box[2]) + "px"}
                />
              )}
              <img
                className="homeExactAsset"
                src={source}
                srcSet={`${source} 1x`}
                width={Math.ceil(node.box[2])}
                height={Math.ceil(node.box[3])}
                loading={node === leadWordmark ? "eager" : "lazy"}
                alt={node.name === "TNGO wordmark" ? "TNGO" : ""}
              />
            </picture>
          </>
        )}
        {published ? (
          <div className="homePublishedMedia">
            {published.playbackEndpoint ? (
              <FilmPlayer
                title={published.title || "Film"}
                endpoint={published.playbackEndpoint}
                poster={published.image || undefined}
                priorityPoster={hero}
              />
            ) : (
              <>
                {hero && (
                  <link
                    rel="preload"
                    as="image"
                    href={published.image!}
                    imageSrcSet={published.srcSet}
                    imageSizes={published.srcSet ? Math.ceil(node.box[2]) + "px" : undefined}
                    fetchPriority="high"
                  />
                )}
                <picture>
                  {published.srcSet && (
                    <source srcSet={published.srcSet} sizes={Math.ceil(node.box[2]) + "px"} />
                  )}
                  <img
                    data-figma-bound-media={isMedia ? "true" : undefined}
                    src={published.image!}
                    srcSet={published.srcSet ?? `${published.image} 1x`}
                    sizes={published.srcSet ? `${Math.ceil(node.box[2])}px` : undefined}
                    width={Math.ceil(node.box[2])}
                    height={Math.ceil(node.box[3])}
                    loading={hero ? "eager" : "lazy"}
                    fetchPriority={hero ? "high" : undefined}
                    alt={published.alt}
                  />
                </picture>
              </>
            )}
          </div>
        ) : (
          text
        )}
        {(!published || hero) &&
          (node.id === layout.id
            ? renderComposition()
            : (children.get(node.id) ?? [])
                .filter((child) => !published || child.name === "Hero copy")
                .map((child) => render(child, inheritedAsset || Boolean(source))))}
      </>
    );
    const css = nodeStyle(node, node.parent ? byId.get(node.parent) : undefined, style);
    if (binding?.text) {
      css.overflow = "hidden";
      css.textOverflow = "ellipsis";
    }
    // Child vector geometry remains inside its exact downloaded static asset.
    if (inheritedAsset) {
      css.backgroundColor = undefined;
      css.boxShadow = undefined;
    }
    const directText = children.get(node.id)?.find((child) => child.text)?.text;
    const moreHref =
      node.text === "More"
        ? section.name.startsWith("6b")
          ? "/calendar"
          : section.name.startsWith("6 ·")
            ? "/news"
            : section.name.startsWith("8 ·")
              ? "/academy"
              : undefined
        : undefined;
    const academyHref =
      isCard && sectionId === "academy"
        ? `/academy/${node.name.toLowerCase().replaceAll(" ", "-")}`
        : undefined;
    const formatHref =
      sectionId === "how-it-works" && style.type === "TEXT" ? routes[node.text ?? ""] : undefined;
    const href =
      (hero || published?.playbackEndpoint ? undefined : binding?.href) ||
      academyHref ||
      formatHref ||
      moreHref ||
      (node.name === "Button" || node.name === "Tab" || node.name === "Bottom bar item"
        ? routes[directText ?? ""]
        : node.name === "TNGO wordmark"
          ? "/"
          : node.name === "Icon/Search"
            ? "/search"
            : undefined);
    const props = {
      key: node.id,
      id: identity ?? (node.id === section.id ? sectionId : undefined),
      "data-placecard": isMedia && !published ? "true" : undefined,
      "data-placeholder-kind": isMedia && !published ? kind : undefined,
      "aria-label":
        node.name === "Icon/Search"
          ? "Search TNGO"
          : isMedia && !published && kind === "film"
            ? "Film 16:9 · 1920×1080"
            : undefined,
      style: css,
      "data-figma-node": node.id,
      "data-figma-bound-content": style.type === "TEXT" && binding?.text ? "cms-text" : undefined,
      "data-home-layer": node.name,
    };
    const Tag = node.name.startsWith("Header /")
      ? "header"
      : node.name === "Footer"
        ? "footer"
        : node.name === "Menu" || node.name.startsWith("Bottom bar /")
          ? "nav"
          : /^\d ·/.test(node.name) || node.name.startsWith("6b ·")
            ? "section"
            : isCard || isFormat || isOpportunity
              ? "article"
              : "div";
    return href ? (
      <Link
        className={classes || undefined}
        data-slot={
          ["app-icon", "app-store", "google-play"].includes(published?.slot ?? "")
            ? published?.slot
            : undefined
        }
        {...props}
        prefetch={false}
        href={href}
        aria-current={href === "/" && directText === "Home" ? "page" : undefined}
      >
        {content}
      </Link>
    ) : (
      <Tag className={classes || undefined} {...props}>
        {content}
      </Tag>
    );
  }
  function renderComposition() {
    const sections = children.get(layout.id)!;
    return (
      <>
        <EditorialHeader active="Home" frame={render(sections[0])} />
        <HomeSection draw={render} node={sections[1]} className="edHomeHero" />
        <React.Suspense fallback={null}>
          <HomeSectionsBehindEntry
            draw={() => (
              <>
                <HomeSection draw={render} node={sections[2]} id="about" />
                <HomeSection draw={render} node={sections[3]} id="channels" />
                <HomeSection draw={render} node={sections[4]} id="how-it-works" />
                <HomeSection draw={render} node={sections[5]} id="flares-app" />
                <HomeNewsSection feed={news ?? emptyHomeNewsFeed()} frame={render(sections[6])} />
                <CalendarSection events={events} frame={render(sections[7])} />
                <HomeSection draw={render} node={sections[8]} id="opportunities" />
                <HomeSection draw={render} node={sections[9]} id="academy" />
                <HomeSection draw={render} node={sections[10]} className="edJoin" />
              </>
            )}
          />
        </React.Suspense>
        <EditorialFooter home frame={render(sections[11])} />
        {sections[12] && render(sections[12])}
      </>
    );
  }
  return render(layout.nodes[0]);
}

export function HomepageView(props: {
  content: HomepageContent;
  media?: readonly HomeMediaRecord[];
  news?: HomeNewsFeed;
  events?: readonly CalendarEvent[];
  preview?: boolean;
  frames?: HomeFrames;
}) {
  return (
    <ApprovedHomepage
      media={props.media}
      news={props.news}
      events={props.events}
      frames={props.frames}
    />
  );
}
