import type { Device, LayoutNode, NodeBinding } from "../figma-layouts/figma-layout-view";
import type { frameTree } from "../figma-layouts/bind";
import type { SocialFlare, SocialProfile } from "../../lib/domain/social";

/** Shared bindings for the approved Social frames (TNGO SOCIAL file GmK6DCo7cOCda91drHKmGT).
 * Every Social frame is drawn from the same parts: header / phone bottom bar, title bar, tabs,
 * search, list items, identity rows, Flare and Story tiles, Flare cards, comments and inputs. */
export type Tree = ReturnType<typeof frameTree>;
export type Put = (node: LayoutNode | undefined, binding: NodeBinding) => void;
export type ListItem = NonNullable<NodeBinding["list"]>[number];

const CONTROL =
  /^(Button|Tab|Report \/|Input \/|Bottom bar item|Social navigation item|Viewed by|Move left|Move right|Checkbox)/;
export function kit(tree: Tree, set: Put, device: Device) {
  const texts = (node: LayoutNode) => tree.descendants(node).filter((item) => item.text !== null);
  const textOf = (node: LayoutNode) => node.text ?? texts(node)[0]?.text ?? "";
  const controls = (scope: LayoutNode) =>
    tree.descendants(scope).filter((node) => node.text === null && CONTROL.test(node.name));
  const control = (scope: LayoutNode | undefined, label: string) =>
    scope ? controls(scope).filter((node) => textOf(node) === label) : [];
  const named = (scope: LayoutNode | undefined, name: string) =>
    scope ? tree.descendants(scope).filter((node) => tree.base(node) === name) : [];
  const first = (scope: LayoutNode | undefined, name: string) => named(scope, name)[0];
  const content = tree.children(tree.root).find((node) => tree.base(node) === "Content");
  /** Bindings for one copy of a template layer (keyed by the template subtree's node ids). */
  const copy = (
    template: LayoutNode,
    key: string,
    fill: (put: Put) => void = () => undefined,
  ): ListItem => {
    const bindings: Record<string, NodeBinding> = {};
    fill((node, binding) => {
      if (node) bindings[node.id] = { ...bindings[node.id], ...binding };
    });
    return { key, template: template.id, bindings };
  };
  return { tree, set, device, texts, textOf, controls, control, named, first, content, copy };
}
export type Kit = ReturnType<typeof kit>;

/** Header tabs, TNGO TV / New Flare buttons and the phone bottom bar link to the Social routes. */
export function bindChrome(k: Kit, me: SocialProfile | null | undefined, active: string) {
  const routes: Record<string, string> = {
    Feed: "/social",
    Discover: "/social/discover",
    Notifications: "/social/notifications",
    Bunker: "/social/bunker",
    Profile: me ? `/social/profiles/${me.id}` : "/social/profile",
    "TNGO TV": "/",
    "New Flare": "/social/create",
  };
  // TNGO SOCIAL frames name them "Header" and "Phone bottom bar"; main-file frames "Header / …"
  // and "Bottom bar / Phone".
  const isHeader = (name: string) => name === "Header" || name.startsWith("Header / ");
  const isBar = (name: string) => name === "Phone bottom bar" || name.startsWith("Bottom bar / ");
  for (const bar of k.tree
    .children(k.tree.root)
    .filter((node) => isHeader(k.tree.base(node)) || isBar(k.tree.base(node)))) {
    for (const node of k.controls(bar)) {
      const label = k.textOf(node);
      if (routes[label])
        k.set(node, { href: routes[label], label, pressed: label === active || undefined });
    }
    if (isBar(k.tree.base(bar))) k.set(bar, { pin: "bottom" });
  }
}

/** Tabs (and any frame control) by their label. */
export function bindLabels(
  k: Kit,
  scope: LayoutNode | undefined,
  map: Record<string, NodeBinding>,
  put: Put = k.set,
) {
  if (!scope) return;
  for (const node of k.controls(scope)) {
    const label = k.textOf(node);
    if (map[label]) put(node, { label, ...map[label] });
  }
}

export function ago(value: string | number | null | undefined) {
  if (!value) return "";
  const time =
    typeof value === "number"
      ? value
      : Date.parse(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  const minutes = Math.max(0, Math.round((Date.now() - time) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} m`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h`;
  if (minutes < 10080) return `${Math.round(minutes / 1440)} d`;
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short" }).format(new Date(time));
}
const kind = (type: string) => (type ? type[0].toUpperCase() + type.slice(1) : "");
export const flareImage = (flare: SocialFlare) =>
  flare.images[0]
    ? {
        src: `/api/social/images/${flare.images[0].id}?width=720`,
        alt: flare.images[0].alt,
        fit: "cover" as const,
      }
    : undefined;

/** An identity row ("Identity" / "Identity slots"): name (links to the profile), kind, time. */
export function bindIdentity(
  k: Kit,
  scope: LayoutNode | undefined,
  put: Put,
  who: { id?: string; name: string; type?: string; label?: string; time?: string },
) {
  if (!scope) return;
  const identity = tree(k, scope, "Identity") ?? scope;
  const title = k.texts(identity).find((node) => k.tree.base(node) === "Title"),
    label = k.texts(identity).find((node) => k.tree.base(node) === "Label");
  put(title, {
    text: who.name,
    cmsText: Boolean(who.id || who.type),
    ...(who.id ? { href: `/social/profiles/${who.id}` } : {}),
  });
  put(label, {
    text: who.label ?? kind(who.type ?? ""),
    cmsText: who.label === undefined && Boolean(who.type),
  });
  const time = k.texts(identity).find((node) => /^\d+ h$/.test(node.name));
  // "Nov 6" is longer than the frame's "2 h" sample; it extends left over the empty row.
  if (time) put(time, { text: who.time ?? "", cmsText: Boolean(who.time), growLeft: 80 });
}
function tree(k: Kit, scope: LayoutNode, name: string) {
  return k.tree.base(scope) === name ? scope : k.first(scope, name);
}

/** A Flare or Story tile ("Tile / Flare", "Tile / Story", optionally inside "Reportable / …"). */
export function bindTile(
  k: Kit,
  scope: LayoutNode,
  put: Put,
  tile: {
    href: string;
    image?: { src: string; alt: string; fit?: "cover" | "contain" };
    title: string;
    meta: string;
    recordMeta?: boolean;
    report?: () => void;
    label?: string;
  },
) {
  const inner = /^Tile( \/|$)/.test(k.tree.base(scope))
    ? scope
    : (k.named(scope, "Tile / Flare")[0] ??
      k.named(scope, "Tile / Story")[0] ??
      k.named(scope, "Tile / Film")[0] ??
      k.named(scope, "Tile")[0]);
  if (!inner) return;
  const media = k.tree.children(inner).find((node) => k.tree.base(node) === "Media") ?? inner;
  put(inner, { href: tile.href, label: tile.label ?? tile.title });
  if (tile.image) put(media, { image: tile.image });
  else
    put(media, {
      placeholder: k.tree.base(inner).includes("Story")
        ? "story"
        : k.tree.base(inner).includes("Film")
          ? "film"
          : "flare",
    });
  const texts = k.tree.children(inner).filter((node) => node.text !== null);
  put(
    texts.find((node) => k.tree.base(node) === "Title"),
    { text: tile.title, cmsText: true },
  );
  put(
    texts.find((node) => k.tree.base(node) === "Meta"),
    { text: tile.meta, cmsText: tile.recordMeta },
  );
  const report =
    k.named(scope, "Report / Flare")[0] ??
    k.named(scope, "Report / Story")[0] ??
    k.controls(scope).find((node) => node.name.startsWith("Report /"));
  if (report)
    put(
      report,
      tile.report
        ? { onClick: tile.report, label: `Report ${tile.title}` }
        : { onClick: () => undefined, disabled: true },
    );
}

export type FlareActions = {
  react(flare: SocialFlare, action: "hit" | "miss" | "bunker", on: boolean): void;
  flip(flare: SocialFlare): void;
  report(type: string, id: string): void;
  busy: boolean;
};
/** A Flare card ("Flare" / "Primary"): identity, picture tile, caption and Hit · Miss · Reply · Flip · Bunker. */
export function bindFlareCard(
  k: Kit,
  scope: LayoutNode,
  put: Put,
  flare: SocialFlare,
  actions: FlareActions,
  detail = false,
) {
  bindIdentity(k, scope, put, {
    id: flare.profile_id,
    name: flare.name,
    type: flare.type,
    time: ago(flare.created_at),
  });
  const tile = k.named(scope, "Reportable / Tile / Flare")[0] ?? k.named(scope, "Tile / Flare")[0];
  if (tile)
    bindTile(k, tile, put, {
      href: detail ? `/social/comments/${flare.id}` : `/social/flares/${flare.id}`,
      image: flareImage(flare),
      title: flare.name,
      recordMeta: true,
      meta: `${flare.images.length} ${flare.images.length === 1 ? "picture" : "pictures"}`,
      report: () => actions.report("flare", flare.id),
    });
  const caption = k.first(scope, "Caption");
  if (caption) put(k.texts(caption)[0] ?? caption, { text: flare.caption, cmsText: true });
  bindFlareActions(
    k,
    k.named(scope, "Actions").find((node) => k.control(node, "Hit").length),
    put,
    flare,
    actions,
  );
}

/** A Flare's Hit · Miss · Reply · Flip · Bunker controls (counts beside their labels). */
export function bindFlareActions(
  k: Kit,
  bar: LayoutNode | undefined,
  put: Put,
  flare: SocialFlare,
  actions: FlareActions,
) {
  const live = flare.status === "published";
  bindLabels(
    k,
    bar,
    {
      Hit: {
        onClick: () => actions.react(flare, "hit", flare.mine !== "hit"),
        pressed: flare.mine === "hit",
        disabled: !live || actions.busy,
        label: `Hit ${flare.hit || ""}`.trim(),
      },
      Miss: {
        onClick: () => actions.react(flare, "miss", flare.mine !== "miss"),
        pressed: flare.mine === "miss",
        disabled: !live || actions.busy,
        label: `Miss ${flare.miss || ""}`.trim(),
      },
      Reply: { href: `/social/comments/${flare.id}`, label: "Reply" },
      Flip: {
        onClick: () => actions.flip(flare),
        pressed: !!flare.flipped,
        disabled: !live,
        label: `Flip ${flare.flip || ""}`.trim(),
      },
      Bunker: {
        onClick: () => actions.react(flare, "bunker", !flare.saved),
        pressed: !!flare.saved,
        disabled: !live || actions.busy,
        label: "Bunker",
      },
    },
    put,
  );
  if (bar)
    for (const node of k.controls(bar)) {
      const label = k.textOf(node),
        count =
          label === "Hit"
            ? flare.hit
            : label === "Miss"
              ? flare.miss
              : label === "Flip"
                ? flare.flip
                : 0;
      if (count) put(k.texts(node)[0], { text: `${label} ${count}` });
    }
}

/** A list of records drawn with the content area's own layers (title bar, tabs, rows …).
 * `layers` are the content children kept in order before/after the records. */
export function contentList(k: Kit, items: ListItem[], columnGap?: number) {
  if (!k.content) return;
  k.set(k.content, { list: items, listLayout: { direction: "wrap", grow: true, columnGap } });
}
// An empty row keeps the frame's own tiles as its placeholders (owner rule: nothing is hidden
// when empty; empty sections show their Figma placeholders).
export const bindTileRow = (put: Put, row: ReturnType<Kit["first"]>, items: ListItem[]) => {
  if (row && items.length) put(row, { list: items, listLayout: { direction: "row" } });
};
/** The horizontal gap between the first two children of a row layer. */
export function rowGap(k: Kit, row: LayoutNode | undefined) {
  const [a, b] = row ? k.tree.children(row) : [];
  return a?.box && b?.box ? Math.max(0, b.box[0] - a.box[0] - a.box[2]) : 0;
}
export function layer(
  k: Kit,
  node: LayoutNode | undefined,
  key: string,
  fill?: (put: Put) => void,
): ListItem[] {
  return node ? [k.copy(node, key, fill ?? (() => undefined))] : [];
}
