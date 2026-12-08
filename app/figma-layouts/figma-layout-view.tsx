"use client";
import { useViewport } from "../device-hint";
import React, { type CSSProperties, type ReactNode } from "react";
import Link, { PublicAnchor } from "./visitor-navigation";
import "./figma-layout.css";

/** Approved Figma frame data (scripts/figma-layouts.mjs). Each element keeps its Figma node
 * id, position and size; pages bind real records, links and controls onto named nodes. */
export type Paint = {
  type: string;
  imageHash?: string;
  color?: { r: number; g: number; b: number };
  opacity?: number;
  gradientStops?: Array<{
    position: number;
    color: { r: number; g: number; b: number; a: number };
  }>;
};
type Measure = { unit: string; value?: number };
type Effect = {
  type: string;
  color?: { r: number; g: number; b: number; a: number };
  offset?: { x: number; y: number };
  radius?: number;
  spread?: number;
};
export type FrameStyle = {
  type: string;
  fills: Paint[];
  strokes: Paint[];
  strokeWeight?: number;
  strokeAlign?: string;
  strokeTopWeight?: number;
  strokeBottomWeight?: number;
  strokeLeftWeight?: number;
  strokeRightWeight?: number;
  /** A dashed stroke's pattern (Figma strokeDashes: dash, gap, ...). */
  strokeDashes?: number[];
  cornerRadius?: number;
  topLeftRadius?: number;
  topRightRadius?: number;
  bottomLeftRadius?: number;
  bottomRightRadius?: number;
  opacity?: number;
  clipsContent?: boolean;
  effects?: Effect[];
  fontSize?: number;
  fontWeight?: number;
  lineHeight?: Measure;
  letterSpacing?: Measure;
  textAlignHorizontal?: string;
  textAlignVertical?: string;
  textDecoration?: string;
  textTruncation?: string;
  textAutoResize?: string;
};
type Segment = { start: number; end: number; fontSize: number; fontWeight: number; fills: Paint[] };
export type LayoutNode = {
  id: string;
  parent: string | null;
  visible: boolean;
  box: number[] | null;
  style: number;
  text: string | null;
  name: string;
  textCase?: string;
  segments?: Segment[];
  /** Header symbol exported independently from its surrounding live control. */
  artwork?: string;
  component?: string;
  vector?: [string, number, number, number, number];
};
export type FrameLayout = { id: string; styles: FrameStyle[]; nodes: LayoutNode[] };
export type Device = "phone" | "desktop" | "tv";
export type RouteLayouts = {
  route: string;
  mode: string | null;
  phone: FrameLayout;
  desktop: FrameLayout;
  tv: FrameLayout;
};

/** Serializable bindings computed by the page on the server. */
export type NodeBinding = {
  /** Identity of a live subtree shared by successive interaction frames. */
  renderKey?: string;
  /** Paint a fixed rounded surface using its fractional frame coordinates. */
  surfaceAsset?: string;
  /** An independently exported symbol supplies the paint of its vector children. */
  symbolAsset?: string;
  /** Preserve fractional edge coverage within a fixed row or a horizontal swipe viewport. */
  surfaceClip?: "row" | "swipe";
  /** Reserve the layout box for a native player control rendered in its own layer. */
  externalSlot?: boolean;
  /** Text supplied by a CMS record for this frame slot. */
  cmsText?: boolean;
  /** Isolated decoration for a static frame node, painted on the root pixel grid. */
  decoration?: { surface: string; offsetX?: number };
  text?: string;
  href?: string;
  memberAction?: boolean;
  /** `behind`: the image fills the node under its own layers (a banner holding the channel
   * name); only the frame's size label is hidden. Otherwise the image replaces the node's layers. */
  image?: {
    src: string;
    srcSet?: string;
    sizes?: string;
    alt: string;
    fit?: "cover" | "contain";
    padding?: number;
    behind?: boolean;
    eager?: boolean;
    fetchPriority?: "high" | "auto" | "low";
    priority?: boolean;
  };
  /** A text field over the frame's Input. With `form`, it belongs to a page-level form (by id). */
  input?: {
    name: string;
    type?: string;
    label: string;
    action?: string;
    value?: string;
    autoComplete?: string;
    form?: string;
    required?: boolean;
    multiline?: boolean;
  };
  /** A submit button for a page-level form (by id). */
  submit?: string;
  links?: Array<{ text: string; href?: string }>;
  /** A clipped container whose frame lays slides out side by side becomes a swipeable carousel. */
  scroller?: boolean;
  /** A live control (e.g. a client component such as Follow) drawn over the node's box. */
  element?: ReactNode;
  /** Client-side action (only from client components; never serialised from the server). */
  onClick?: () => void;
  disabled?: boolean;
  /** Placeholder kind for an empty media slot whose frame carries no size label. */
  placeholder?: string;
  /** In-page link target (element id). */
  anchor?: string;
  snap?: boolean;
  /** Carousel arrows: scroll the bound scroller by one slide, wrapping at either end. */
  scroll?: { target: string; direction: -1 | 1 };
  select?: {
    name: string;
    label: string;
    value?: string;
    options: Array<{ value: string; label: string }>;
    keep?: Record<string, string>;
  };
  heading?: "h1" | "h2" | "h3";
  label?: string;
  /** A list drawn over the node's box: each item is a copy of a template node from this frame,
   * stacked in a scrolling column at the frame's own spacing, with its own bindings (keyed by
   * the template's node ids). The frame's children keep their geometry but are hidden; copies
   * carry no data-figma-node, so any number of records fits the approved composition. */
  list?: Array<{ key: string; template: string; bindings?: Record<string, NodeBinding> }>;
  /** How list copies flow: a column (default), a sideways-scrolling row of tiles, or wrapping
   * rows (e.g. two list items per row). With `grow`, a longer list extends the page instead of
   * scrolling inside the frame's box: the frame, the list's ancestors and every layer below it
   * move down by the extra height (the approved geometry is kept whenever the records fit). */
  listLayout?: {
    /** `place`: each copy keeps its template's place in the node, moved along it by its own
     * `along` binding (markers on a timeline). */
    direction?: "column" | "row" | "wrap" | "place";
    columnGap?: number;
    grow?: boolean;
    fit?: boolean;
  };
  /** Text or an element longer than its frame box (an article body, a form) extends the page:
   * the box, its ancestors and the frame grow, and the layers below move down. */
  grow?: boolean;
  /** Live content drawn over this node by the page (FigmaLayoutView `overlay`): the frame's
   * children keep their geometry but are hidden, and no placeholder card is drawn. Set false
   * when a transparent live control uses the frame’s original label. */
  covered?: boolean;
  /** A progress track: the frame's fill keeps its geometry but is hidden, and a fill of the
   * same paint is drawn at the record's value (0–100). */
  meter?: { value: number; label: string };
  /** A bar pinned to the bottom of the screen (e.g. the phone navigation bar). */
  pin?: "bottom";
  /** A switch drawn by the frame (e.g. "Toggle"): its knob keeps its geometry but is hidden, and
   * the switch shows the record's on/off state. */
  switch?: boolean;
  /** A left-anchored text layer may extend to the right up to this width (px) when the record
   * is longer than the frame's sample (e.g. a channel name), then ends in an ellipsis. */
  widen?: number;
  /** A right-anchored text layer (e.g. a time beside a name) may extend leftwards to this width
   * (px) when the record is longer than the frame's sample, over empty space in its row. */
  growLeft?: number;
  /** A row of controls (buttons, tabs) whose labels are records or states longer than the
   * frame's sample (e.g. "Following" for "Follow"): each control keeps the frame's height, paint,
   * gap and label inset but sizes to its label, and the controls after it move along the row. */
  flow?: boolean;
  /** Visible "pressed" state for tabs and toggles. */
  pressed?: boolean;
  /** Places the node along its parent's width, 0 at the start and 1 at the end, keeping its own
   * size and vertical place (a playhead or a marker at a moment of a timeline). */
  along?: number;
};
export type DeviceBindings = Partial<Record<Device, Record<string, NodeBinding>>>;

const routes: Record<string, string> = {
  Home: "/",
  Watch: "/watch",
  Brands: "/brands",
  Creators: "/creators",
  Academy: "/academy",
  News: "/news",
  Account: "/account",
  "Your account": "/account",
  "Sign in": "/sign-in",
  "Join TNGO": "/sign-up",
  "TNGO TV": "/",
  Legal: "/legal",
  Terms: "/legal/terms",
  Privacy: "/legal/privacy",
  Contact: "/advertise",
  "Partner with TNGO": "/advertise",
  "Teach on TNGO": "/academy/teach",
  "Become a creator": "/creators/sign-up",
  Search: "/search",
  Calendar: "/calendar",
};

const grid = (value: number) => Math.round(value * 64) / 64;
function rgba(color: { r: number; g: number; b: number }, opacity = 1) {
  return `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${opacity})`;
}
function paint(value?: Paint) {
  if (!value) return undefined;
  if (value.type === "SOLID" && value.color) return rgba(value.color, value.opacity ?? 1);
  if (value.type.startsWith("GRADIENT") && value.gradientStops)
    return `linear-gradient(${value.gradientStops.map((stop) => `${rgba(stop.color, stop.color.a)} ${stop.position * 100}%`).join(",")})`;
}
// Each transparent decoration contains only the independently exported Figma stroke.
// The fractional position determines how the native export covers the pixel grid.
const socialOutlinesByName: Record<
  string,
  {
    asset: string;
    width: number;
    backdrop: string;
    phases: string[];
  }
> = {
  "Report / Profile": {
    asset: "report-profile",
    width: 86,
    backdrop: "rgba(21,24,22,1)",
    phases: ["0-0", "5-0", "11-0"],
  },
  "Report / Flare": {
    asset: "report-flare",
    width: 86,
    backdrop: "rgba(11,13,12,1)",
    phases: ["0-0", "3-0", "6-0", "10-0", "13-0", "0-8"],
  },
  "Button / Save draft": {
    asset: "save-draft",
    width: 111,
    backdrop: "rgba(21,24,22,1)",
    phases: ["0-0", "0-8"],
  },
  Button: { asset: "header-tv", width: 101, backdrop: "rgba(5,6,5,1)", phases: ["0-8"] },
};

function socialOutline(
  node: LayoutNode,
  style: FrameStyle,
  byId: Map<string, LayoutNode>,
  layout: FrameLayout,
) {
  const decoration = socialOutlinesByName[node.name];
  if (
    !decoration ||
    style.cornerRadius !== 999 ||
    style.strokeWeight !== 1.5 ||
    style.strokeAlign !== "INSIDE" ||
    [
      style.strokeTopWeight,
      style.strokeRightWeight,
      style.strokeBottomWeight,
      style.strokeLeftWeight,
    ].some((weight) => weight !== undefined && weight !== style.strokeWeight) ||
    style.fills.length ||
    style.effects?.length ||
    style.strokeDashes?.length ||
    style.strokes.length !== 1 ||
    paint(style.strokes[0]) !== "rgba(48,54,48,1)"
  )
    return;
  const [, , width, height] = node.box!;
  if (height !== 39 || width !== decoration.width) return;
  let ancestor = node.parent ? byId.get(node.parent) : undefined;
  while (ancestor && !layout.styles[ancestor.style].fills.length)
    ancestor = ancestor.parent ? byId.get(ancestor.parent) : undefined;
  if (!ancestor || paint(layout.styles[ancestor.style].fills[0]) !== decoration.backdrop) return;
  return decoration;
}

function outlinePaint(
  decoration: (typeof socialOutlinesByName)[string],
  x: number,
  y: number,
  columnPaintOffset = 0,
) {
  // A repeated fractional-width column can end up one layout unit shy of a whole pixel.
  const originX = Math.floor(x + 1 / 32);
  const originY = Math.floor(y + 1 / 32);
  const dx = x - originX;
  const dy = y - originY;
  const phase = `${Math.round(dx * 16)}-${Math.round(dy * 16)}`;
  if (!decoration.phases.includes(phase)) return;
  return {
    "--figma-outline": `url("/figma-assets/social-outlines/${decoration.asset}-${phase}.png")`,
    // The asset is sampled at the design coordinate; Chromium places its origin on the layout grid.
    "--figma-outline-offset": `translate(${originX - grid(x) - columnPaintOffset}px, ${originY - grid(y)}px)`,
  };
}

function textCase(value?: string): CSSProperties["textTransform"] {
  return value === "UPPER"
    ? "uppercase"
    : value === "LOWER"
      ? "lowercase"
      : value === "TITLE"
        ? "capitalize"
        : undefined;
}
function lineHeightPx(style: FrameStyle) {
  const size = style.fontSize ?? 16;
  if (style.lineHeight?.unit === "PERCENT") return (size * style.lineHeight.value!) / 100;
  if (style.lineHeight?.unit === "PIXELS") return style.lineHeight.value!;
  return size * 1.26;
}

function nodeStyle(
  node: LayoutNode,
  parent: LayoutNode | undefined,
  style: FrameStyle,
): CSSProperties {
  const [x, y, w, h] = node.box!.map(grid);
  const text = style.type === "TEXT";
  const fill = style.fills[0];
  const shadows: string[] = [];
  const stroke = style.strokes[0];
  // A dashed stroke is drawn as the frame draws it: its own dash pattern along the box and its
  // corner radius, as a vector the size of the box (CSS dashes have no settable length).
  let dashes: string | undefined;
  if (
    stroke?.type === "SOLID" &&
    !text &&
    style.strokeAlign !== "OUTSIDE" &&
    style.strokeDashes?.length &&
    style.strokeWeight
  ) {
    const weight = style.strokeWeight,
      inset = style.strokeAlign === "CENTER" ? 0 : weight / 2,
      radius = Math.max((style.cornerRadius ?? 0) - inset, 0);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<rect x="${inset}" y="${inset}" width="${Math.max(w - inset * 2, 0)}" height="${Math.max(h - inset * 2, 0)}" ` +
      `rx="${radius}" fill="none" stroke="${paint(stroke)}" stroke-width="${weight}" ` +
      `stroke-dasharray="${style.strokeDashes.join(" ")}"/></svg>`;
    dashes = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 0 0 / 100% 100% no-repeat`;
  } else if (stroke && !text) {
    const color = paint(stroke);
    const sides = [
      style.strokeTopWeight,
      style.strokeRightWeight,
      style.strokeBottomWeight,
      style.strokeLeftWeight,
    ];
    if (sides.some((value) => value !== undefined) && new Set(sides).size > 1) {
      if (style.strokeTopWeight) shadows.push(`inset 0 ${style.strokeTopWeight}px 0 ${color}`);
      if (style.strokeBottomWeight)
        shadows.push(`inset 0 -${style.strokeBottomWeight}px 0 ${color}`);
      if (style.strokeLeftWeight) shadows.push(`inset ${style.strokeLeftWeight}px 0 0 ${color}`);
      if (style.strokeRightWeight) shadows.push(`inset -${style.strokeRightWeight}px 0 0 ${color}`);
    } else if (style.strokeWeight)
      shadows.push(
        style.strokeAlign === "OUTSIDE"
          ? `0 0 0 ${style.strokeWeight}px ${color}`
          : `inset 0 0 0 ${style.strokeWeight}px ${color}`,
      );
  }
  for (const effect of style.effects ?? [])
    if (effect.type === "DROP_SHADOW" && effect.color)
      shadows.push(
        `${effect.offset?.x ?? 0}px ${effect.offset?.y ?? 0}px ${effect.radius ?? 0}px ${effect.spread ?? 0}px ${rgba(effect.color, effect.color.a)}`,
      );
  const radius = style.cornerRadius ?? undefined;
  const background = text ? undefined : paint(fill);
  return {
    position: parent ? "absolute" : "relative",
    left: parent ? 0 : undefined,
    top: parent ? 0 : undefined,
    transform: parent
      ? `translate(${x - grid(parent.box![0])}px, ${y - grid(parent.box![1])}px)`
      : undefined,
    width: w,
    height: h,
    margin: 0,
    padding: 0,
    border: 0,
    boxSizing: "border-box",
    background: dashes ? [dashes, background].filter(Boolean).join(", ") : background,
    color: text ? paint(fill) : undefined,
    borderRadius:
      radius ??
      (style.topLeftRadius !== undefined
        ? `${style.topLeftRadius}px ${style.topRightRadius}px ${style.bottomRightRadius}px ${style.bottomLeftRadius}px`
        : undefined),
    opacity: style.opacity === 1 ? undefined : style.opacity,
    overflow: style.clipsContent ? "hidden" : undefined,
    boxShadow: shadows.length ? shadows.join(",") : undefined,
    fontFamily: text ? '"Plus Jakarta Sans", sans-serif' : undefined,
    fontWeight: style.fontWeight,
    fontSize: style.fontSize,
    lineHeight: text ? `${lineHeightPx(style)}px` : undefined,
    textTransform: textCase(node.textCase),
    letterSpacing:
      style.letterSpacing?.unit === "PIXELS"
        ? style.letterSpacing.value
        : style.letterSpacing?.unit === "PERCENT" && style.fontSize
          ? (style.fontSize * style.letterSpacing.value!) / 100
          : undefined,
    textAlign:
      style.textAlignHorizontal === "JUSTIFIED"
        ? "justify"
        : (style.textAlignHorizontal?.toLowerCase() as CSSProperties["textAlign"]),
    textDecoration: style.textDecoration === "UNDERLINE" ? "underline" : undefined,
  };
}

const subscribeToEntry = () => () => {};
const serverFrame = () => true;
const clientFrame = () => false;
const pendingEntry = new WeakMap<HTMLDialogElement, Promise<void>>();

function FrameSection({ draw }: { draw: () => ReactNode }) {
  const hydrating = React.useSyncExternalStore(subscribeToEntry, clientFrame, serverFrame);
  if (hydrating && typeof document !== "undefined") {
    const dialog = document.querySelector<HTMLDialogElement>("#brands-root dialog.age[open]");
    if (dialog) {
      let pending = pendingEntry.get(dialog);
      if (!pending) {
        pending = new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            if (dialog.open && dialog.isConnected) return;
            observer.disconnect();
            resolve();
          });
          observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
          if (dialog.parentNode) observer.observe(dialog.parentNode, { childList: true });
        });
        pendingEntry.set(dialog, pending);
      }
      React.use(pending);
    }
  }
  return draw();
}

/** The width a frame box is drawn at, as a `sizes` value. The frame is zoomed to the viewport
 * (see FigmaLayoutView): the phone frame up to 700 px wide, the computer frame up to 1919 px, so
 * the box is drawn at its share of the viewport width, not at its width in the frame. At the
 * frame's own width the value equals the box width, rounded down by under a hundredth of a pixel. */
function drawnWidth(boxWidth: number, layout: FrameLayout, device: Device) {
  const frameWidth = layout.nodes[0].box![2];
  const box = Math.ceil(boxWidth);
  const share = `${Math.floor((box / frameWidth) * 1e6) / 1e4}vw`;
  const widest = device === "phone" ? 700 : device === "desktop" ? 1919 : 0;
  return widest ? `min(${share}, ${Math.ceil((box * widest) / frameWidth)}px)` : share;
}

/**
 * The site header (app/site-header.tsx) is the only header on the site. A frame's own drawn
 * header and phone bottom bar are left out, and the frame moves up by the header's height.
 */
export function frameSiteChrome(layout: FrameLayout) {
  const root = layout.nodes[0];
  const hidden = new Set<string>();
  let top = 0;
  let bottom = 0;
  if (!root?.box) return { hidden, top, bottom };
  const byId = new Map(layout.nodes.map((node) => [node.id, node]));
  const rootTop = root.box[1];
  const rootBottom = root.box[1] + root.box[3];
  for (const node of layout.nodes) {
    if (!node.visible || !node.box || node === root) continue;
    if (node.name.startsWith("Header /")) {
      // A same-size wrapper ("Site header", "Header") goes with it.
      let outer = node;
      for (let parent = byId.get(outer.parent ?? ""); parent && parent !== root;) {
        if (!parent.box || parent.box[3] > node.box[3] + 2) break;
        outer = parent;
        parent = byId.get(outer.parent ?? "");
      }
      if (Math.abs(outer.box![1] - rootTop) > 1) continue;
      hidden.add(outer.id);
      top = Math.max(top, outer.box![3]);
    } else if (node.name === "Bottom bar / Phone") {
      hidden.add(node.id);
      if (Math.abs(node.box[1] + node.box[3] - rootBottom) <= 1)
        bottom = Math.max(bottom, node.box[3]);
    }
  }
  return { hidden, top, bottom };
}

const FrameView = React.memo(function FrameView({
  hiddenChrome,
  socialOutlines,
  layout,
  selected,
  bindings,
  brandFrame,
  roundLineHeight,
}: {
  hiddenChrome: Set<string>;
  socialOutlines: boolean;
  layout: FrameLayout;
  selected: Device;
  bindings: Record<string, NodeBinding>;
  brandFrame: boolean;
  roundLineHeight: boolean;
}) {
  const byId = new Map(layout.nodes.map((node) => [node.id, node]));
  const children = new Map<string, LayoutNode[]>();
  for (const node of layout.nodes)
    if (node.parent) children.set(node.parent, [...(children.get(node.parent) ?? []), node]);
  const firstHeading = layout.nodes
    .filter((node) => node.text !== null && node.visible)
    .sort(
      (a, b) => (layout.styles[b.style]?.fontSize ?? 0) - (layout.styles[a.style]?.fontSize ?? 0),
    )[0]?.id;
  // The frame's own size label and chip name the slot (lib/domain/media-placeholders.ts kinds).
  const placeholderKind = (node: LayoutNode) => {
    const texts = (children.get(node.id) ?? [])
      .flatMap((child) => [
        child.text,
        ...(children.get(child.id) ?? []).map((grand) => grand.text),
      ])
      .filter(Boolean)
      .join(" ");
    if (/Banner/i.test(texts)) return "banner";
    if (/Logo|Mark/i.test(texts)) return "logo";
    if (/App screen/i.test(texts)) return "app-screen";
    if (/FLARE|Flare/.test(texts)) return "flare";
    if (/9:16/.test(texts)) return "story";
    if (/VIDEO|Film/.test(texts)) return "film";
    return "image";
  };
  const label = (node: LayoutNode): string | undefined =>
    node.text ?? (children.get(node.id) ?? []).map(label).find(Boolean);
  const decorationAnchor = (node: LayoutNode) =>
    "--frame-stroke-" + node.id.replace(/[^a-z0-9-]/gi, "-");
  function render(
    node: LayoutNode,
    insideLink: boolean,
    concealed = false,
    copy?: Record<string, NodeBinding>,
    copyRoot: false | "offset" | "flow" = false,
    copyTop = 0,
  ): ReactNode {
    if (!node.visible || !node.box || hiddenChrome.has(node.id)) return null;
    const style = layout.styles[node.style];
    const parent = node.parent && !copyRoot ? byId.get(node.parent) : undefined;
    const scope = copy ?? bindings;
    const binding = scope[node.id] ?? {};
    const css = nodeStyle(node, parent, style);
    if (binding.externalSlot)
      return (
        <div
          key={node.id}
          id={binding.anchor}
          aria-hidden="true"
          style={{ ...css, opacity: 0, pointerEvents: "none" }}
        />
      );
    if (binding.decoration && !copy) css.anchorName = decorationAnchor(node);
    // Controls in a flow row size to their labels (see NodeBinding.flow).
    const flowRow = parent ? scope[parent.id]?.flow : false;
    const flowOwner = parent?.parent ? byId.get(parent.parent) : undefined;
    const inFlowControl = Boolean(parent && flowOwner && scope[flowOwner.id]?.flow);
    const outline =
      socialOutlines &&
      !flowRow &&
      binding.along === undefined &&
      socialOutline(node, style, byId, layout);
    const initialPaint = outline && outlinePaint(outline, node.box[0], node.box[1]);
    if (initialPaint) Object.assign(css, initialPaint);
    // A live record can reuse the first column's template in a later column.
    // Read its placed position after React commits the list, keeping its geometry untouched.
    const placeCopyOutline =
      copy && outline
        ? (element: HTMLElement | null) => {
            if (!element) return;
            const rect = element.getBoundingClientRect();
            // Chromium snaps a flex item's paint origin before applying the
            // transforms inside it. CSSOM still reports its fractional layout origin.
            const column = element.closest(".figmaBoundList > *");
            const columnX = column ? column.getBoundingClientRect().x + window.scrollX : 0;
            const decoration = outlinePaint(
              outline,
              rect.x + window.scrollX,
              rect.y + window.scrollY,
              Math.round(columnX) - columnX,
            );
            if (decoration) {
              element.dataset.figmaOutline = outline.asset;
              for (const [key, value] of Object.entries(decoration))
                element.style.setProperty(key, value);
            } else {
              delete element.dataset.figmaOutline;
            }
          }
        : undefined;
    if (binding.flow) {
      const items = (children.get(node.id) ?? []).filter((child) => child.visible && child.box);
      Object.assign(css, {
        display: "flex",
        alignItems: "flex-start",
        paddingLeft: items[0] ? grid(items[0].box![0]) - grid(node.box[0]) : 0,
        gap: items[1]
          ? Math.max(0, grid(items[1].box![0]) - grid(items[0].box![0]) - grid(items[0].box![2]))
          : 0,
      });
    }
    if (flowRow && parent?.box) {
      const labelNode = (children.get(node.id) ?? []).find((child) => child.text !== null);
      Object.assign(css, {
        position: "relative",
        transform: undefined,
        left: undefined,
        top: undefined,
        flex: "none",
        marginTop: grid(node.box[1]) - grid(parent.box[1]),
        width: "auto",
        minWidth: grid(node.box[2]),
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        paddingInline: labelNode?.box ? grid(labelNode.box[0]) - grid(node.box[0]) : 0,
        paddingTop: labelNode?.box ? grid(labelNode.box[1]) - grid(node.box[1]) : 0,
      });
    } else if (inFlowControl && parent?.box) {
      if (node.text !== null)
        Object.assign(css, {
          position: "relative",
          transform: undefined,
          left: undefined,
          top: undefined,
          width: "auto",
          height: "auto",
          whiteSpace: "pre",
        });
      else
        Object.assign(css, {
          left: "50%",
          transform: `translate(-50%, ${grid(node.box[1]) - grid(parent.box[1])}px)`,
        });
    }
    if (binding.along !== undefined && parent?.box) {
      const span = grid(parent.box[2]) - grid(node.box[2]);
      const at = Math.max(0, Math.min(1, binding.along));
      css.transform = `translate(${at * span}px, ${grid(node.box[1]) - grid(parent.box[1])}px)`;
    }
    if (copyRoot)
      Object.assign(css, {
        flex: "none",
        marginTop: copyTop || undefined,
        marginLeft:
          copyRoot === "offset" ? grid(node.box[0]) - grid(byId.get(node.parent!)!.box![0]) : 0,
      });
    // Placeholder chips under published media keep their frame geometry but are not shown.
    if (concealed) css.visibility = "hidden";
    // Longer channel names can use the empty banner space without resizing the approved frame nodes.
    if (binding.widen) css.overflow = "visible";
    // A vector's own paint is drawn by its exported SVG.
    if (
      node.vector ||
      ["VECTOR", "BOOLEAN_OPERATION", "ELLIPSE", "STAR", "LINE", "POLYGON"].includes(style.type)
    ) {
      css.background = undefined;
      css.boxShadow = undefined;
    }
    const headerMark = selected === "phone" ? "phone" : "desktop";
    const headerAsset =
      node.artwork === "player-phone-wordmark"
        ? "/figma-assets/player-phone-wordmark.png"
        : node.artwork === "header-search"
          ? "/homepage/desktop-imgVector.svg"
          : node.artwork
            ? `/homepage/${headerMark}-wordmark-1x.png`
            : `/homepage/${selected}-imgTngoWordmark.png`;
    const isText = style.type === "TEXT";
    const labelNode = (children.get(node.id) ?? []).find((child) => child.text !== null);
    const directText = labelNode?.text ?? undefined;
    const automatic =
      node.name === "TNGO wordmark"
        ? "/"
        : node.name === "Icon/Search"
          ? "/search"
          : ["Button", "Tab", "Bottom bar item"].includes(node.name) && directText
            ? routes[directText]
            : undefined;
    const href = insideLink ? undefined : (binding.href ?? automatic);
    // Frame rows named "… swipe" scroll sideways through their tiles.
    if (/swipe/i.test(node.name) && style.clipsContent)
      Object.assign(css, { overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none" });
    if (binding.scroller)
      Object.assign(css, {
        overflowX: "auto",
        overflowY: "hidden",
        scrollSnapType: "x mandatory",
        scrollbarWidth: "none",
        overscrollBehaviorX: "contain",
      });
    if (binding.snap) css.scrollSnapAlign = "start";
    const baseName = node.name.split(" · ")[0];
    const isMedia =
      !binding.covered &&
      (Boolean(binding.placeholder) ||
        (!isText &&
          (["Media", "Media slot", "Placeholder"].includes(baseName) ||
            (children.get(node.id) ?? []).some(
              (child) => child.name === "Slot type" || child.name === "Size label",
            ))));
    if (binding.surfaceClip === "row") {
      css.overflow = "clip";
      css.overflowClipMargin = "1px";
    }
    const scrollPaint = binding.surfaceClip === "swipe";
    if (scrollPaint) {
      css.overflowX = "visible";
      css.overflowY = "visible";
    }
    const surface =
      !binding.image &&
      !binding.element &&
      !concealed &&
      (binding.surfaceAsset ?? binding.symbolAsset);
    if (surface) {
      css.background = undefined;
      css.boxShadow = undefined;
      // The native paint includes partial pixels on the outside of the layout box.
      css.overflow = "visible";
    }
    let content: ReactNode;
    if (isText) {
      const value = binding.text ?? node.text ?? "";
      const lineHeight = lineHeightPx(style);
      const singleLine = node.box[3] < lineHeight * 1.5;
      // A hugging text layer keeps its frame box; a longer record grows away from the side it is
      // anchored to (the nearer edge of its parent) instead of being cut off.
      const hugging =
        binding.text !== undefined &&
        style.textAutoResize === "WIDTH_AND_HEIGHT" &&
        style.textTruncation !== "ENDING" &&
        node.box[3] < lineHeightPx(style) * 1.5;
      const anchoredRight =
        hugging &&
        !binding.widen &&
        parent?.box &&
        node.box[0] + node.box[2] / 2 > parent.box[0] + parent.box[2] / 2 &&
        style.textAlignHorizontal !== "CENTER";
      // It may grow only up to the next layer beside it on that side (or its parent's edge).
      const room = (() => {
        if (!hugging || !parent?.box) return undefined;
        if (binding.widen) return binding.widen;
        if (anchoredRight && binding.growLeft) return binding.growLeft;
        const [x, y, w, h] = node.box;
        const beside = (children.get(parent.id) ?? []).filter(
          (other) =>
            other.id !== node.id &&
            other.visible &&
            other.box &&
            other.box[1] < y + h &&
            other.box[1] + other.box[3] > y,
        );
        if (anchoredRight)
          return (
            x +
            w -
            Math.max(
              parent.box[0],
              ...beside
                .filter((other) => other.box![0] + other.box![2] <= x)
                .map((other) => other.box![0] + other.box![2] + 8),
            )
          );
        return (
          Math.min(
            parent.box[0] + parent.box[2],
            ...beside.filter((other) => other.box![0] >= x + w).map((other) => other.box![0] - 8),
          ) - x
        );
      })();
      if (
        !binding.widen &&
        !hugging &&
        (binding.text !== undefined || style.textTruncation === "ENDING")
      ) {
        css.overflow = "hidden";
        css.textOverflow = "ellipsis";
      }
      css.whiteSpace = singleLine ? "pre" : "pre-wrap";
      // A record longer than its line ends in "…" rather than being cut through a letter.
      const ellipsis: CSSProperties = {
        overflowX: "clip",
        overflowY: "visible",
        textOverflow: "ellipsis",
      };
      const fontSize = style.fontSize ?? 16;
      const baseline = Math.round(
        (singleLine && roundLineHeight ? Math.round(lineHeight) : lineHeight) / 2 +
          (fontSize * (1.038 - 0.222)) / 2,
      );
      const parts: ReactNode = binding.links
        ? binding.links.map((part, index) => (
            <React.Fragment key={index}>
              {part.href && !insideLink ? (
                <Link
                  prefetch={false}
                  href={part.href}
                  // On a baseline-drawn line (line-height 0) the link is padded back out to the full
                  // line, so it stays a full-height target; equal negative margins keep the line itself
                  // at zero height, so the text still sits on the frame baseline.
                  style={
                    singleLine && !inFlowControl && !binding.grow && !binding.element
                      ? {
                          display: "inline-block",
                          padding: `${baseline}px 0 ${lineHeight - baseline}px`,
                          margin: `${-baseline}px 0 ${baseline - lineHeight}px`,
                        }
                      : undefined
                  }
                >
                  {part.text}
                </Link>
              ) : (
                part.text
              )}
            </React.Fragment>
          ))
        : node.segments && binding.text === undefined
          ? node.segments.map((segment) => (
              <span
                key={segment.start}
                style={{
                  fontSize: segment.fontSize,
                  fontWeight: segment.fontWeight,
                  color: paint(segment.fills[0]),
                }}
              >
                {value.slice(segment.start, segment.end)}
              </span>
            ))
          : value;
      content = inFlowControl ? (
        parts
      ) : binding.element ? (
        <div className="figmaBoundElement" data-grow-content={binding.grow ? "true" : undefined}>
          {binding.element}
        </div>
      ) : binding.grow ? (
        <span className="figmaGrowContent" data-grow-content="true">
          {parts}
        </span>
      ) : singleLine ? (
        <span
          className="figmaExactText"
          style={
            hugging
              ? {
                  top: baseline,
                  width: "auto",
                  maxWidth: room !== undefined ? Math.max(room, node.box[2]) : undefined,
                  clipPath: "inset(-200px 0 -200px 0)",
                  ...ellipsis,
                  left: anchoredRight ? "auto" : 0,
                  right: anchoredRight ? 0 : "auto",
                }
              : {
                  top: baseline,
                  width: binding.widen,
                  ...(binding.text !== undefined || style.textTruncation === "ENDING"
                    ? ellipsis
                    : {}),
                }
          }
        >
          {parts}
        </span>
      ) : roundLineHeight ? (
        <span className="figmaWrappedFrameText">{parts}</span>
      ) : (
        parts
      );
    } else {
      content = (
        <>
          {surface && (
            <img
              src={surface}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                maxWidth: "none",
                pointerEvents: "none",
                transform: `translate(${Math.floor(grid(node.box[0])) - grid(node.box[0])}px, ${Math.floor(grid(node.box[1])) - grid(node.box[1])}px)`,
              }}
            />
          )}
          {node.vector && !binding.symbolAsset && (
            <img
              className="figmaExactVector"
              src={`/figma-assets/${node.vector[0]}.svg`}
              srcSet={`/figma-assets/${node.vector[0]}.svg 1x`}
              fetchPriority="low"
              width={Math.ceil(node.vector[3])}
              height={Math.ceil(node.vector[4])}
              loading="lazy"
              decoding="async"
              alt=""
              style={{
                left: node.vector[1],
                top: node.vector[2],
                width: node.vector[3],
                height: node.vector[4],
              }}
            />
          )}
          {(node.artwork || node.name === "TNGO wordmark") &&
            !binding.image &&
            !binding.symbolAsset && (
              <img
                className="figmaExactAsset"
                src={headerAsset}
                srcSet={
                  node.artwork === "player-phone-wordmark"
                    ? undefined
                    : node.artwork && node.artwork !== "header-search"
                      ? [1, 2, 3]
                          .map(
                            (scale) => `/homepage/${headerMark}-wordmark-${scale}x.png ${scale}x`,
                          )
                          .join(", ")
                      : `${headerAsset} 1x`
                }
                width={Math.ceil(node.box[2])}
                height={Math.ceil(node.box[3])}
                loading="lazy"
                alt={node.name === "TNGO wordmark" ? "TNGO" : ""}
              />
            )}
          {binding.image && (
            <img
              className="figmaBoundImage"
              data-figma-bound-media="true"
              src={binding.image.src}
              alt={binding.image.alt}
              srcSet={binding.image.srcSet ?? `${binding.image.src} 1x`}
              sizes={
                binding.image.sizes ??
                (binding.image.srcSet ? drawnWidth(node.box[2], layout, selected) : undefined)
              }
              width={Math.ceil(node.box[2])}
              height={Math.ceil(node.box[3])}
              loading={binding.image.priority || binding.image.eager ? "eager" : "lazy"}
              fetchPriority={binding.image.priority ? "high" : binding.image.fetchPriority}
              decoding={binding.image.priority ? "sync" : "async"}
              style={{
                objectFit: binding.image.fit,
                padding: binding.image.padding,
                boxSizing: "border-box",
              }}
            />
          )}
          {(children.get(node.id) ?? []).map((child) => {
            const draw = () =>
              render(
                child,
                insideLink || Boolean(href),
                concealed ||
                  Boolean(node.artwork || binding.symbolAsset) ||
                  (Boolean(binding.image) &&
                    (!binding.image?.behind || ["Size label", "Slot type"].includes(child.name))) ||
                  (Boolean(binding.element) && binding.covered !== false) ||
                  Boolean(binding.list) ||
                  Boolean(binding.covered) ||
                  Boolean(binding.meter) ||
                  binding.switch !== undefined,
                copy,
              );
            // These independently sized sections are inert behind the native gate.
            // Keep their server markup while React hydrates the hero, header and controls.
            if (
              brandFrame &&
              (child.name === "Channel content" ||
                child.name === "Brands list" ||
                child.name.startsWith("Curved carousel"))
            ) {
              return (
                <React.Suspense key={child.id} fallback={null}>
                  <FrameSection draw={draw} />
                </React.Suspense>
              );
            }
            return draw();
          })}
          {binding.meter
            ? (() => {
                const fill = (children.get(node.id) ?? []).find(
                  (child) => child.visible && child.box,
                );
                const value = Math.max(0, Math.min(100, binding.meter.value));
                return (
                  <div
                    className="figmaBoundMeter"
                    role="progressbar"
                    aria-label={binding.meter.label}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(value)}
                    style={{
                      width: `${value}%`,
                      background: fill ? paint(layout.styles[fill.style]?.fills[0]) : undefined,
                      borderRadius: fill ? layout.styles[fill.style]?.cornerRadius : undefined,
                    }}
                  />
                );
              })()
            : null}
          {binding.element ? (
            <div
              className="figmaBoundElement"
              data-figma-control-label={!copy && node.name === "Button" ? labelNode?.id : undefined}
              data-grow-content={binding.grow ? "true" : undefined}
            >
              {binding.element}
            </div>
          ) : null}
          {binding.list
            ? (() => {
                const rows = (children.get(node.id) ?? []).filter(
                  (child) => child.visible && child.box,
                );
                const direction = binding.listLayout?.direction ?? "column";
                // Placed copies keep their template's geometry in this node (see `along`).
                if (direction === "place")
                  return (
                    <div className="figmaBoundList" data-place="true">
                      {binding.list.map((item) => {
                        const template = byId.get(item.template);
                        return template ? (
                          <React.Fragment key={item.key}>
                            {render(template, insideLink, false, item.bindings ?? {})}
                          </React.Fragment>
                        ) : null;
                      })}
                    </div>
                  );
                const top = rows[0] ? grid(rows[0].box![1]) - grid(node.box![1]) : 0;
                const left =
                  direction === "column"
                    ? 0
                    : Math.min(...rows.map((row) => grid(row.box![0]) - grid(node.box![0])));
                const horizontalTemplates =
                  direction === "wrap" &&
                  rows.length > 1 &&
                  rows.every((row) => row.box![1] === rows[0].box![1]);
                const gap =
                  direction === "row" || horizontalTemplates
                    ? rows[1]
                      ? Math.max(
                          0,
                          grid(rows[1].box![0]) - grid(rows[0].box![0]) - grid(rows[0].box![2]),
                        )
                      : 0
                    : rows[1]
                      ? Math.max(
                          0,
                          grid(rows[1].box![1]) - grid(rows[0].box![1]) - grid(rows[0].box![3]),
                        )
                      : 0;
                const style: CSSProperties =
                  direction === "row"
                    ? {
                        flexDirection: "row",
                        overflowX: "auto",
                        overflowY: "hidden",
                        paddingLeft: left,
                        paddingTop: top,
                        gap,
                        scrollbarWidth: "none",
                      }
                    : direction === "wrap"
                      ? {
                          flexDirection: "row",
                          flexWrap: "wrap",
                          alignContent: "flex-start",
                          paddingLeft: left,
                          paddingTop: top,
                          rowGap: gap,
                          columnGap: binding.listLayout?.columnGap ?? gap,
                        }
                      : {
                          paddingTop: top,
                          gap:
                            binding.listLayout?.fit && binding.list.length > 1
                              ? // Fit a column of records into the frame's own box by sharing out the space between them.
                                Math.max(
                                  4,
                                  Math.min(
                                    gap,
                                    (grid(node.box![3]) -
                                      top * 2 -
                                      binding.list.reduce(
                                        (sum, item) =>
                                          sum + grid(byId.get(item.template)?.box?.[3] ?? 0),
                                        0,
                                      )) /
                                      (binding.list.length - 1),
                                  ),
                                )
                              : gap,
                        };
                // Vertical spacing follows the frame: each record sits where its layer sits below the
                // previous one; repeated records keep the spacing between the frame's repeated layers.
                const outer = (template: LayoutNode) => {
                  let current = template;
                  while (current.parent && current.parent !== node.id)
                    current = byId.get(current.parent)!;
                  return current;
                };
                const below = (a: LayoutNode, b: LayoutNode) =>
                  grid(b.box![1]) - grid(a.box![1]) - grid(a.box![3]);
                const repeat = (template: LayoutNode) => {
                  const row = outer(template),
                    siblings = rows.filter((other) => other.name === row.name),
                    at = siblings.indexOf(row);
                  return siblings[at + 1]
                    ? below(row, siblings[at + 1])
                    : siblings[at - 1]
                      ? below(siblings[at - 1], row)
                      : gap;
                };
                const spaced =
                  direction !== "row" && !horizontalTemplates && !binding.listLayout?.fit;
                if (spaced) {
                  delete style.gap;
                  style.rowGap = 0;
                }
                return (
                  <div
                    className="figmaBoundList"
                    data-grow={binding.listLayout?.grow ? "true" : undefined}
                    style={style}
                  >
                    {(() => {
                      let runStart = 0,
                        rowMargin = 0;
                      return binding.list!.map((item, index) => {
                        const template = byId.get(item.template);
                        if (!template) return null;
                        const previous = index
                          ? byId.get(binding.list![index - 1].template)
                          : undefined;
                        if (previous !== template) runStart = index;
                        // Records laid out in rows (e.g. two list items per row) start a new row every `columns`.
                        const row = outer(template),
                          columns =
                            direction === "wrap" && row !== template
                              ? Math.max(
                                  1,
                                  (children.get(row.id) ?? []).filter(
                                    (other) => other.visible && other.name === template.name,
                                  ).length,
                                )
                              : 1;
                        const position = index - runStart;
                        if (position % columns === 0) {
                          // After a run of records, a layer keeps the frame's own gap above it (from the layer before it in the frame).
                          const before = rows
                            .filter(
                              (other) =>
                                other !== row &&
                                grid(other.box![1]) + grid(other.box![3]) <=
                                  grid(row.box![1]) + 0.5,
                            )
                            .sort(
                              (a, b) =>
                                grid(b.box![1]) +
                                grid(b.box![3]) -
                                grid(a.box![1]) -
                                grid(a.box![3]),
                            )[0];
                          rowMargin =
                            !spaced || !previous
                              ? 0
                              : position
                                ? repeat(template)
                                : Math.max(
                                    0,
                                    below(before && before !== row ? before : outer(previous), row),
                                  );
                        }
                        return (
                          <React.Fragment key={item.key}>
                            {render(
                              template,
                              insideLink,
                              false,
                              item.bindings ?? {},
                              direction === "column" ? "offset" : "flow",
                              rowMargin,
                            )}
                          </React.Fragment>
                        );
                      });
                    })()}
                  </div>
                );
              })()
            : null}
          {binding.select && (
            <form className="figmaBoundForm" method="get">
              {Object.entries(binding.select.keep ?? {}).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <select
                className="figmaBoundSelect"
                name={binding.select.name}
                aria-label={binding.select.label}
                defaultValue={binding.select.value ?? ""}
                onChange={(event) => event.currentTarget.form?.requestSubmit()}
              >
                {binding.select.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </form>
          )}
          {binding.input &&
            (binding.input.form ? (
              binding.input.multiline ? (
                <textarea
                  className="figmaBoundInput"
                  form={binding.input.form}
                  name={binding.input.name}
                  aria-label={binding.input.label}
                  placeholder=" "
                  defaultValue={binding.input.value}
                  required={binding.input.required}
                />
              ) : (
                <input
                  className="figmaBoundInput"
                  form={binding.input.form}
                  name={binding.input.name}
                  type={binding.input.type ?? "text"}
                  aria-label={binding.input.label}
                  defaultValue={binding.input.value}
                  autoComplete={binding.input.autoComplete}
                  placeholder=" "
                  required={binding.input.required}
                />
              )
            ) : (
              <form
                className="figmaBoundForm"
                action={binding.input.action}
                method="get"
                role="search"
              >
                <input
                  className="figmaBoundInput"
                  name={binding.input.name}
                  type={binding.input.type ?? "text"}
                  aria-label={binding.input.label}
                  defaultValue={binding.input.value}
                  autoComplete={binding.input.autoComplete}
                />
              </form>
            ))}
        </>
      );
    }
    if (scrollPaint) {
      // Align the scroll compositor to a whole pixel. Its children retain their frame origin.
      const inset = grid(node.box[1]) - Math.floor(grid(node.box[1]));
      content = (
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: "100%",
            height: Math.ceil(inset + grid(node.box[3])),
            transform: `translateY(${-inset}px)`,
            overflowX: "auto",
            overflowY: "hidden",
            scrollbarWidth: "none",
          }}
        >
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
              transform: `translateY(${inset}px)`,
            }}
          >
            {content}
          </div>
        </div>
      );
    }
    const props = {
      ref: placeCopyOutline,
      "data-figma-outline": outline && initialPaint ? outline.asset : undefined,
      "data-figma-outline-clip":
        socialOutlines && node.name === "Actions" && style.clipsContent ? "" : undefined,
      id: binding.anchor,
      style: css,
      "data-figma-node": copy ? undefined : node.id,
      "data-figma-bound-content":
        isText && binding.cmsText && binding.text ? "cms-text" : undefined,
      "aria-pressed": binding.pressed,
      className: binding.switch !== undefined ? "figmaBoundSwitch" : undefined,
      "data-decoration": copy || binding.disabled ? undefined : binding.decoration?.surface,
      "data-pin": binding.pin,
      "data-on": binding.switch === undefined ? undefined : String(binding.switch),
      "data-grow": binding.grow ? "true" : undefined,
      "data-placecard": isMedia && !binding.image ? "true" : undefined,
      "data-placeholder-kind":
        isMedia && !binding.image ? (binding.placeholder ?? placeholderKind(node)) : undefined,
      "aria-label": binding.label ?? (isMedia && !binding.image ? label(node) : undefined),
    };
    // A text layer holding an element or growing copy cannot be a <p>: block content inside a
    // paragraph is re-parented by the browser and breaks hydration.
    const textTag =
      binding.heading ??
      (copy
        ? "p"
        : node.id === firstHeading
          ? "h1"
          : (style.fontSize ?? 0) >= 24
            ? "h2"
            : (style.fontSize ?? 0) >= 18
              ? "h3"
              : "p");
    const Tag: React.ElementType = isText
      ? textTag === "p" && (binding.element || binding.grow)
        ? "div"
        : textTag
      : node.name.startsWith("Header /")
        ? "header"
        : node.name === "Footer"
          ? "footer"
          : node.name === "Menu" || node.name.startsWith("Bottom bar /")
            ? "nav"
            : "div";
    if (isText && binding.heading && binding.widen) {
      const Heading = binding.heading;
      return (
        <div key={binding.renderKey ?? node.id} {...props}>
          <Heading
            style={{
              position: "relative",
              width: binding.widen,
              height: "100%",
              margin: 0,
              font: "inherit",
              color: "inherit",
            }}
          >
            {content}
          </Heading>
        </div>
      );
    }
    if (binding.submit)
      return (
        <button
          key={binding.renderKey ?? node.id}
          type="submit"
          form={binding.submit}
          {...props}
          aria-label={binding.label}
          className="figmaBoundButton"
          disabled={binding.disabled}
        >
          {content}
        </button>
      );
    if (binding.onClick) {
      const action = binding.onClick;
      return (
        <button
          key={binding.renderKey ?? node.id}
          type="button"
          {...props}
          aria-label={binding.label}
          className="figmaBoundButton"
          disabled={binding.disabled}
          onClick={() => action()}
        >
          {content}
        </button>
      );
    }
    if (binding.scroll) {
      const { target, direction } = binding.scroll;
      return (
        <button
          key={binding.renderKey ?? node.id}
          type="button"
          {...props}
          aria-label={binding.label ?? (direction < 0 ? "Previous" : "Next")}
          className="figmaBoundButton"
          onClick={() => {
            const scroller = document.querySelector<HTMLElement>(
              `[data-figma-node="${CSS.escape(target)}"]`,
            );
            if (!scroller) return;
            const width = scroller.clientWidth,
              end = scroller.scrollWidth - width;
            const next = scroller.scrollLeft + direction * width;
            scroller.scrollTo({
              left: next < -1 ? end : next > end + 1 ? 0 : next,
              behavior: "smooth",
            });
          }}
        >
          {content}
        </button>
      );
    }
    if (href?.startsWith("#"))
      return (
        <PublicAnchor
          key={binding.renderKey ?? node.id}
          {...props}
          href={href}
          forceJoin={binding.memberAction}
        >
          {content}
        </PublicAnchor>
      );
    if (href)
      return (
        <Link
          key={binding.renderKey ?? node.id}
          {...props}
          prefetch={false}
          href={href}
          forceJoin={binding.memberAction}
          aria-label={props["aria-label"] ?? (node.name === "Icon/Search" ? "Search" : undefined)}
        >
          {content}
        </Link>
      );
    return (
      <Tag key={binding.renderKey ?? node.id} {...props}>
        {content}
      </Tag>
    );
  }
  const root = React.useRef<HTMLDivElement>(null);
  // A growing list extends the page: its ancestors and the frame grow by the extra height and
  // every layer below the list moves down by it. Nothing moves while the records fit the frame.
  // A pinned bar stays at the bottom of the screen whenever the frame is taller than the screen.
  React.useLayoutEffect(() => {
    const host = root.current,
      frame = host?.firstElementChild as HTMLElement | null;
    const pins = host ? Array.from(host.querySelectorAll<HTMLElement>("[data-pin=bottom]")) : [];
    if (!frame || !pins.length) return;
    const update = () => {
      const pinned = frame.getBoundingClientRect().height > innerHeight + 1;
      for (const pin of pins) pin.classList.toggle("figmaPinned", pinned);
    };
    update();
    addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(frame);
    return () => {
      removeEventListener("resize", update);
      observer.disconnect();
    };
  });
  // Growing lists, text and elements extend the page. Each grower's box, its ancestors and the
  // frame grow by the extra height, and every layer below a grown box (in the frame's own
  // positions) moves down by it. Nothing moves while the content fits its frame box.
  React.useLayoutEffect(() => {
    const host = root.current;
    if (!host) return;
    const growers = Array.from(
      host.querySelectorAll<HTMLElement>(".figmaBoundList[data-grow], [data-grow-content]"),
    );
    if (!growers.length) return;
    // Heights and positions come from the frame data (style), never from rounded measurements.
    const original = (element: HTMLElement) =>
      Number((element.dataset.figmaHeight ??= element.style.height).replace("px", "")) || 0;
    const top = (element: HTMLElement) =>
      Number(
        (element.dataset.figmaTop ??=
          /translate\([^,]+,\s*(-?[\d.]+)px\)/.exec(element.style.transform)?.[1] ?? "0"),
      );
    const apply = () => {
      const heights = new Map<HTMLElement, number>(),
        shifts = new Map<HTMLElement, number>();
      for (const grower of growers) {
        const box = grower.parentElement;
        if (!box) continue;
        const content = grower.classList.contains("figmaBoundList")
          ? grower.scrollHeight
          : grower.offsetHeight + grower.offsetTop;
        const overflow = content - original(box);
        const extra = overflow > 1 ? Math.ceil(overflow) : 0;
        if (!extra) continue;
        for (
          let element: HTMLElement | null = box;
          element && element !== host;
          element = element.parentElement
        ) {
          if (!element.dataset.figmaNode) continue;
          heights.set(element, (heights.get(element) ?? 0) + extra);
          const parent: HTMLElement | null = element.parentElement,
            bottom = top(element) + original(element);
          if (parent)
            for (const sibling of Array.from(parent.children) as Element[])
              if (
                sibling !== element &&
                sibling instanceof HTMLElement &&
                sibling.dataset.figmaNode &&
                !sibling.dataset.pin &&
                top(sibling) >= bottom - 1
              )
                shifts.set(sibling, (shifts.get(sibling) ?? 0) + extra);
        }
      }
      // style.height reads back rounded, so it is only rewritten when grown (and restored after).
      for (const element of Array.from(host.querySelectorAll<HTMLElement>("[data-figma-grown]")))
        if (!heights.has(element)) {
          element.style.height = element.dataset.figmaHeight!;
          delete element.dataset.figmaGrown;
        }
      for (const [element, extra] of heights) {
        element.style.height = `${original(element) + extra}px`;
        element.dataset.figmaGrown = "true";
      }
      for (const element of Array.from(host.querySelectorAll<HTMLElement>("[data-figma-shifted]")))
        if (!shifts.has(element)) {
          element.style.translate = "";
          delete element.dataset.figmaShifted;
        }
      for (const [element, shift] of shifts) {
        element.style.translate = `0 ${shift}px`;
        element.dataset.figmaShifted = "true";
      }
    };
    apply();
    const observer = new ResizeObserver(apply);
    for (const grower of growers) {
      observer.observe(grower);
      for (const child of Array.from(grower.children)) observer.observe(child);
    }
    return () => observer.disconnect();
  });
  return (
    <div ref={root} className="figmaFrameHost">
      {render(layout.nodes[0], false)}
      {Object.entries(bindings).map(([id, binding]) => {
        const node = byId.get(id);
        if (
          !binding.decoration ||
          binding.disabled ||
          !node ||
          (node.parent && bindings[node.parent]?.list)
        )
          return null;
        return (
          <i
            key={id}
            aria-hidden="true"
            data-frame-decoration={binding.decoration.surface}
            style={{
              positionAnchor: decorationAnchor(node),
              backgroundPositionX: binding.decoration.offsetX,
            }}
          />
        );
      })}
    </div>
  );
});

/** Renders the approved frame for the current device (phone ≤700px, TV ≥1920px, desktop
 * otherwise). At widths other than the frame's own, the composition is scaled to fit. */
/** `overlay` keeps one live element (e.g. an H5P player whose session must survive a change of
 * state frame) mounted at a stable place, drawn over the named node of whichever frame shows. */
export function FigmaLayoutView({
  layouts,
  bindings = {},
  overlay,
}: {
  layouts: RouteLayouts;
  bindings?: DeviceBindings;
  overlay?: {
    nodes: Partial<Record<Device, string>>;
    element: ReactNode;
    label?: string;
    place?: "over" | "below" | "rendered-slot";
  };
}) {
  const { device: selected, width: viewport } = useViewport();
  const layout = layouts[selected];
  const chrome = React.useMemo(
    () =>
      // Studio keeps its own shell; Social's frames carry the Social section menu (being rebuilt).
      layouts.route.startsWith("/studio") || layouts.route.startsWith("/social")
        ? { hidden: new Set<string>(), top: 0, bottom: 0 }
        : frameSiteChrome(layout),
    [layout, layouts.route],
  );
  const frameWidth = layout.nodes[0].box![2];
  const zoom =
    viewport === frameWidth
      ? undefined
      : Math.min(viewport, selected === "desktop" ? 1919 : viewport) / frameWidth;
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const slotId = overlay?.place === "rendered-slot" ? overlay.nodes[selected] : undefined;
  React.useLayoutEffect(() => {
    const player = overlayRef.current;
    const main = player?.parentElement;
    if (!slotId || !main || !player) return;
    const slot = main.querySelector<HTMLElement>(`[data-figma-node="${CSS.escape(slotId)}"]`);
    if (!slot) return;
    // Match the live slot after text reflow, including transforms on its ancestors.
    // Keep the player mounted so changing viewport does not reset playback or answers.
    const align = () => {
      const box = slot.getBoundingClientRect();
      const origin = main.getBoundingClientRect();
      const scale = zoom ?? 1;
      Object.assign(player.style, {
        left: `${(box.left - origin.left) / scale}px`,
        top: `${(box.top - origin.top) / scale}px`,
        width: `${box.width / scale}px`,
        height: `${box.height / scale}px`,
      });
    };
    const movement = new MutationObserver(align);
    for (let node: HTMLElement | null = slot; node && node !== main; node = node.parentElement)
      movement.observe(node, { attributes: true, attributeFilter: ["style", "class"] });
    const size = new ResizeObserver(align);
    size.observe(slot);
    align();
    return () => {
      movement.disconnect();
      size.disconnect();
    };
  }, [layout, slotId, zoom]);
  return (
    <main
      className="figmaExact"
      data-figma-route={layouts.route}
      data-figma-device={selected}
      style={{
        zoom,
        marginTop: chrome.top ? -chrome.top : undefined,
        marginBottom: chrome.bottom ? -chrome.bottom : undefined,
      }}
    >
      <FrameView
        hiddenChrome={chrome.hidden}
        key={bindings[selected]?.[layout.nodes[0].id]?.renderKey ?? selected}
        roundLineHeight={layouts.route === "/brand-studio"}
        brandFrame={layouts.route === "/brands" || layouts.route === "/brands/[slug]"}
        socialOutlines={
          zoom === undefined && ["/social/discover", "/social/create"].includes(layouts.route)
        }
        layout={layout}
        selected={selected}
        bindings={bindings[selected] ?? {}}
      />
      {overlay
        ? (() => {
            const anchor = layout.nodes
              .find((node) => node.id === overlay.nodes[selected])
              ?.box?.map(grid);
            // "below": the empty frame space under the named node, down to the bottom of its parent.
            const parentBox = layout.nodes
              .find(
                (node) =>
                  node.id ===
                  layout.nodes.find((other) => other.id === overlay.nodes[selected])?.parent,
              )
              ?.box?.map(grid);
            const box =
              anchor && overlay.place === "below" && parentBox
                ? [
                    anchor[0],
                    anchor[1] + anchor[3] + 24,
                    anchor[2],
                    Math.max(0, parentBox[1] + parentBox[3] - anchor[1] - anchor[3] - 48),
                  ]
                : anchor;
            return (
              <div
                ref={overlayRef}
                className="figmaBoundOverlay"
                data-place={overlay.place}
                role="region"
                aria-label={overlay.label}
                hidden={!box}
                style={
                  box ? { left: box[0], top: box[1], width: box[2], height: box[3] } : undefined
                }
              >
                {overlay.element}
              </div>
            );
          })()
        : null}
    </main>
  );
}
