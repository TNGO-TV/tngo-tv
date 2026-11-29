import type { CalendarEvent } from "../../lib/domain/calendar";
import type { HomeNewsFeed, HomeNewsStory } from "../../lib/domain/home-news";
import type { LayoutNode, NodeBinding, RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices, frameTree } from "../figma-layouts/bind";

type Tree = ReturnType<typeof frameTree>;
type Set = (node: LayoutNode | undefined, binding: NodeBinding) => void;
const anchors: Record<string, string> = {
  News: "feature",
  Feature: "feature",
  Sport: "sport",
  "Monday MUSE": "monday-muse",
  "Brand Spotlight": "brand-spotlight",
  "Industry Watch": "industry-watch",
  "Sporting calendar": "sporting-calendar",
};
const rows: Array<[string, keyof HomeNewsFeed["categories"]]> = [
  ["Sport row", "sport"],
  ["Brand Spotlight row", "brand-spotlight"],
  ["Industry Watch row", "industry-watch"],
];

function bindStory(
  tree: Tree,
  set: Set,
  card: LayoutNode | undefined,
  story: HomeNewsStory | null | undefined,
  priority = false,
) {
  if (!story || !card) return;
  set(card, { href: story.href, label: story.headline });
  const media = tree
    .descendants(card)
    .find((node) => ["Media", "Media slot"].includes(tree.base(node)));
  if (story.image)
    set(media, { image: { src: story.image, srcSet: story.srcSet, alt: story.alt, priority } });
  set(tree.textNamed(card, "Title"), { text: story.headline });
  const date = tree.textNamed(card, "Meta") ?? tree.textNamed(card, "Label");
  if (story.date) set(date, { text: story.date });
}

/** News frames (page 05 News): Feature, the four latest stories, the four series rows and the
 * Sporting calendar bind to published stories and events; unfilled slots keep their placeholders. */
export function newsBindings(
  layouts: RouteLayouts,
  feed: HomeNewsFeed,
  events: readonly CalendarEvent[],
) {
  return bindDevices(layouts, (tree, bind) => {
    const values: Record<string, NodeBinding> = {};
    const set: Set = (node, binding) => {
      if (node) values[node.id] = { ...values[node.id], ...binding };
      bind(node, binding);
    };
    const menu = tree.section("Section menu");
    if (menu)
      for (const tab of tree.find(menu, "Tab")) {
        const anchor = anchors[tree.textIn(tab)?.text ?? ""];
        if (anchor) set(tab, { href: `#${anchor}` });
      }
    for (const header of tree.find(tree.root, "Row header")) {
      const title = tree.textNamed(header, "Title")?.text ?? "";
      const anchor = anchors[title];
      if (anchor) set(header, { anchor });
      set(tree.find(header, "More")[0], {
        href: anchor === "sporting-calendar" ? "/calendar" : "/news/latest",
      });
    }
    // Desktop and TV group the lead story and the latest four ("Feature", "Latest · 4"); the phone
    // frame lists the lead Tile and the Items directly in the News section.
    const news = tree.section("6") ?? tree.root;
    const direct = (name: string) => tree.children(news).filter((node) => tree.base(node) === name);
    bindStory(tree, set, tree.section("Feature") ?? direct("Tile")[0], feed.lead, true);
    const latest = tree.section("Latest");
    (latest ? tree.find(latest, "Item") : direct("Item")).forEach((item, index) =>
      bindStory(tree, set, item, feed.side[index]),
    );
    for (const [name, category] of rows) {
      const row = tree.section(name) ?? tree.section(name.replace(/ row$/, ""));
      if (row)
        tree
          .find(row, "Tile")
          .forEach((tile, index) => bindStory(tree, set, tile, feed.categories[category]?.[index]));
    }
    // Repeat the approved editorial row for the fourth series. Keep the lead, Sport
    // sponsorship and the frame's mobile swipe behavior on their own templates.
    const children = tree.children(news);
    const template = tree.section("Brand Spotlight row") ?? tree.section("Brand Spotlight");
    const templateIndex = template ? children.indexOf(template) : -1;
    const header = children[templateIndex - 1];
    if (template && header && templateIndex > 0) {
      const list: NonNullable<NodeBinding["list"]> = children
        .slice(0, templateIndex - 1)
        .map((node) => ({ key: node.id, template: node.id, bindings: values }));
      for (const [category, title] of [
        ["monday-muse", "Monday MUSE"],
        ["industry-watch", "Industry Watch"],
        ["brand-spotlight", "Brand Spotlight"],
      ] as const) {
        const seriesBindings: Record<string, NodeBinding> = {};
        const put: Set = (node, binding) => {
          if (node) seriesBindings[node.id] = binding;
        };
        put(header, { anchor: category });
        put(tree.textNamed(header, "Title"), { text: title });
        put(tree.find(header, "More")[0], {
          href: feed.categories[category]?.[0]?.href ?? "/news/latest",
        });
        tree
          .find(template, "Tile")
          .forEach((tile, i) => bindStory(tree, put, tile, feed.categories[category]?.[i]));
        list.push(
          { key: category + "-header", template: header.id, bindings: seriesBindings },
          { key: category, template: template.id, bindings: seriesBindings },
        );
      }
      // Keep the Sporting calendar outside the growing list.
      bind(news, { listLayout: { direction: "column", grow: true }, list });
    }
    bindCalendar(tree, set, events, "Months");
  });
}

const monthLabel = (month: string, style: "short" | "long" = "short") =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-GB", {
    month: style,
    ...(style === "long" ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

/** The Sporting calendar block shared by News and /calendar: month tabs, the 16:9 next event
 * and the event rows. */
export function bindCalendar(
  tree: Tree,
  set: Set,
  events: readonly CalendarEvent[],
  monthsName: string,
  selected?: string,
) {
  const months =
    tree.root &&
    tree
      .descendants(tree.root)
      .find((node) => node.text === null && node.name.startsWith(monthsName));
  const eventMonths = [...new Set(events.map((event) => event.date.slice(0, 7)))];
  if (months) {
    const tabs = tree.children(months);
    const start = new Date();
    start.setUTCDate(1);
    const offset = (index: number) => {
      const date = new Date(start);
      date.setUTCMonth(start.getUTCMonth() + index);
      return date.toISOString().slice(0, 7);
    };
    // A deep link can request a month outside the usual rolling window.
    if (selected && (selected < offset(0) || selected > offset(tabs.length - 1)))
      start.setTime(Date.parse(`${selected}-01T12:00:00Z`));
    tabs.forEach((tab, index) => {
      const month = (!selected && eventMonths[index]) || offset(index);
      const active = month === selected;
      set(tab, { href: `/calendar?month=${month}`, currentDate: active });
      const label = tree.textNamed(tab, "Label");
      set(label, { cmsText: true, text: monthLabel(month) });
      // The first tab in the frame supplies the selected variant and the second the idle one.
      if (selected && active !== (index === 0) && tabs.length > 1) {
        const variant = tabs[active ? 0 : 1];
        set(label, { variantStyle: tree.textNamed(variant, "Label")?.style });
        set(tree.find(tab, "Underline")[0], {
          variantStyle: tree.find(variant, "Underline")[0]?.style,
        });
      }
    });
  }
  const feature = events.find(
    (event) =>
      event.image &&
      event.imageWidth &&
      event.imageHeight &&
      Math.abs(event.imageWidth / event.imageHeight - 16 / 9) < 0.002,
  );
  const next = tree.section("Next event");
  if (next && feature) {
    set(next, { href: feature.link || `/calendar/${feature.id}`, label: feature.name });
    set(tree.find(next, "Media slot")[0], { image: { src: feature.image, alt: feature.name } });
    set(tree.textNamed(next, "Title"), { text: feature.name });
    set(tree.textNamed(next, "Label"), {
      text: [feature.discipline, feature.location].filter(Boolean).join(" · "),
    });
  }
  tree.find(tree.root, "Event row").forEach((row, index) => {
    const event = events[index];
    if (!event) return;
    const href = event.link || `/calendar/${event.id}`;
    set(tree.find(row, "Button")[0], { href, label: `${event.name} details` });
    set(tree.textNamed(row, "Title"), { text: event.name });
    set(tree.textNamed(row, "Label"), {
      text: [event.discipline, event.location].filter(Boolean).join(" · "),
    });
    set(tree.textNamed(row, "DD"), { text: event.date.slice(8, 10) });
    set(tree.textNamed(row, "MON"), {
      text: new Date(`${event.date}T12:00:00Z`)
        .toLocaleString("en-ZA", { month: "short", timeZone: "UTC" })
        .toUpperCase(),
    });
  });
}

/** /calendar frames: the selected month's events fill the shared calendar block. */
export function calendarBindings(
  layouts: RouteLayouts,
  events: readonly CalendarEvent[],
  month: string,
) {
  return bindDevices(layouts, (tree, set) => {
    const page = tree.section("Sporting calendar");
    if (page)
      set(tree.textNamed(page, "Headline"), { cmsText: true, text: monthLabel(month, "long") });
    bindCalendar(tree, set, events, "Month tabs", month);
    for (const header of tree.find(tree.root, "Row header"))
      set(tree.find(header, "More")[0], { href: "/calendar" });
  });
}
