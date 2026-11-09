"use client";
import React, { type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import "./figma-layout.css";

/** Approved Figma frame data (scripts/figma-layouts.mjs). Each element keeps its Figma node
 * id, position and size; pages bind real records, links and controls onto named nodes. */
export type Paint = { type: string; color?: { r: number; g: number; b: number }; opacity?: number; gradientStops?: Array<{ position: number; color: { r: number; g: number; b: number; a: number } }> };
type Measure = { unit: string; value?: number };
type Effect = { type: string; color?: { r: number; g: number; b: number; a: number }; offset?: { x: number; y: number }; radius?: number; spread?: number };
export type FrameStyle = { type: string; fills: Paint[]; strokes: Paint[]; strokeWeight?: number; strokeAlign?: string; strokeTopWeight?: number; strokeBottomWeight?: number; strokeLeftWeight?: number; strokeRightWeight?: number;
  cornerRadius?: number; topLeftRadius?: number; topRightRadius?: number; bottomLeftRadius?: number; bottomRightRadius?: number; opacity?: number; clipsContent?: boolean; effects?: Effect[];
  fontSize?: number; fontWeight?: number; lineHeight?: Measure; letterSpacing?: Measure; textAlignHorizontal?: string; textAlignVertical?: string; textDecoration?: string; textTruncation?: string; textAutoResize?: string };
type Segment = { start: number; end: number; fontSize: number; fontWeight: number; fills: Paint[] };
export type LayoutNode = { id: string; parent: string | null; visible: boolean; box: number[] | null; style: number; text: string | null; name: string; textCase?: string; segments?: Segment[]; component?: string; vector?: [string, number, number, number, number] };
export type FrameLayout = { id: string; styles: FrameStyle[]; nodes: LayoutNode[] };
export type Device = "phone" | "desktop" | "tv";
export type RouteLayouts = { route: string; mode: string | null; phone: FrameLayout; desktop: FrameLayout; tv: FrameLayout };

/** Serializable bindings computed by the page on the server. */
export type NodeBinding = {
  text?: string;
  href?: string;
  image?: { src: string; alt: string };
  /** A text field over the frame's Input. With `form`, it belongs to a page-level form (by id). */
  input?: { name: string; type?: string; label: string; action?: string; value?: string; autoComplete?: string; form?: string; required?: boolean; multiline?: boolean };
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
  select?: { name: string; label: string; value?: string; options: Array<{ value: string; label: string }>; keep?: Record<string, string> };
  heading?: "h1" | "h2" | "h3";
  label?: string;
};
export type DeviceBindings = Partial<Record<Device, Record<string, NodeBinding>>>;

const routes: Record<string, string> = {
  Home: "/", Watch: "/watch", Brands: "/brands", Creators: "/creators", Academy: "/academy", News: "/news", Account: "/account", "Your account": "/account",
  "Sign in": "/sign-in", "Join TNGO": "/sign-up", "TNGO TV": "/", Legal: "/legal", Terms: "/legal/terms", Privacy: "/legal/privacy", Contact: "/advertise",
  "Partner with TNGO": "/advertise", "Teach on TNGO": "/academy/teach", "Become a creator": "/creators/sign-up", Search: "/search", Calendar: "/calendar",
};

function subscribe(callback: () => void) { window.addEventListener("resize", callback); return () => window.removeEventListener("resize", callback); }
function device(): Device { return window.innerWidth <= 700 ? "phone" : window.innerWidth >= 1920 ? "tv" : "desktop"; }
function width(): number { return window.innerWidth; }
const grid = (value: number) => Math.round(value * 64) / 64;
function rgba(color: { r: number; g: number; b: number }, opacity = 1) { return `rgba(${Math.round(color.r * 255)},${Math.round(color.g * 255)},${Math.round(color.b * 255)},${opacity})`; }
function paint(value?: Paint) {
  if (!value) return undefined;
  if (value.type === "SOLID" && value.color) return rgba(value.color, value.opacity ?? 1);
  if (value.type.startsWith("GRADIENT") && value.gradientStops) return `linear-gradient(${value.gradientStops.map(stop => `${rgba(stop.color, stop.color.a)} ${stop.position * 100}%`).join(",")})`;
}
function textCase(value?: string): CSSProperties["textTransform"] {
  return value === "UPPER" ? "uppercase" : value === "LOWER" ? "lowercase" : value === "TITLE" ? "capitalize" : undefined;
}
function lineHeightPx(style: FrameStyle) {
  const size = style.fontSize ?? 16;
  if (style.lineHeight?.unit === "PERCENT") return size * style.lineHeight.value! / 100;
  if (style.lineHeight?.unit === "PIXELS") return style.lineHeight.value!;
  return size * 1.26;
}

function nodeStyle(node: LayoutNode, parent: LayoutNode | undefined, style: FrameStyle): CSSProperties {
  const [x, y, w, h] = node.box!.map(grid);
  const text = style.type === "TEXT";
  const fill = style.fills[0];
  const shadows: string[] = [];
  const stroke = style.strokes[0];
  if (stroke && !text) {
    const color = paint(stroke);
    const sides = [style.strokeTopWeight, style.strokeRightWeight, style.strokeBottomWeight, style.strokeLeftWeight];
    if (sides.some(value => value !== undefined) && new Set(sides).size > 1) {
      if (style.strokeTopWeight) shadows.push(`inset 0 ${style.strokeTopWeight}px 0 ${color}`);
      if (style.strokeBottomWeight) shadows.push(`inset 0 -${style.strokeBottomWeight}px 0 ${color}`);
      if (style.strokeLeftWeight) shadows.push(`inset ${style.strokeLeftWeight}px 0 0 ${color}`);
      if (style.strokeRightWeight) shadows.push(`inset -${style.strokeRightWeight}px 0 0 ${color}`);
    } else if (style.strokeWeight) shadows.push(style.strokeAlign === "OUTSIDE" ? `0 0 0 ${style.strokeWeight}px ${color}` : `inset 0 0 0 ${style.strokeWeight}px ${color}`);
  }
  for (const effect of style.effects ?? []) if (effect.type === "DROP_SHADOW" && effect.color)
    shadows.push(`${effect.offset?.x ?? 0}px ${effect.offset?.y ?? 0}px ${effect.radius ?? 0}px ${effect.spread ?? 0}px ${rgba(effect.color, effect.color.a)}`);
  const radius = style.cornerRadius ?? undefined;
  const background = text ? undefined : paint(fill);
  return {
    position: parent ? "absolute" : "relative", left: parent ? 0 : undefined, top: parent ? 0 : undefined,
    transform: parent ? `translate(${x - grid(parent.box![0])}px, ${y - grid(parent.box![1])}px)` : undefined,
    width: w, height: h, margin: 0, padding: 0, border: 0, boxSizing: "border-box",
    background, color: text ? paint(fill) : undefined,
    borderRadius: radius ?? (style.topLeftRadius !== undefined ? `${style.topLeftRadius}px ${style.topRightRadius}px ${style.bottomRightRadius}px ${style.bottomLeftRadius}px` : undefined),
    opacity: style.opacity === 1 ? undefined : style.opacity,
    overflow: style.clipsContent ? "hidden" : undefined,
    boxShadow: shadows.length ? shadows.join(",") : undefined,
    fontFamily: text ? '"Plus Jakarta Sans", sans-serif' : undefined, fontWeight: style.fontWeight, fontSize: style.fontSize,
    lineHeight: text ? `${lineHeightPx(style)}px` : undefined,
    textTransform: textCase(node.textCase),
    letterSpacing: style.letterSpacing?.unit === "PIXELS" ? style.letterSpacing.value : style.letterSpacing?.unit === "PERCENT" && style.fontSize ? style.fontSize * style.letterSpacing.value! / 100 : undefined,
    textAlign: style.textAlignHorizontal === "JUSTIFIED" ? "justify" : style.textAlignHorizontal?.toLowerCase() as CSSProperties["textAlign"],
    textDecoration: style.textDecoration === "UNDERLINE" ? "underline" : undefined,
  };
}

function FrameView({ layout, selected, bindings }: { layout: FrameLayout; selected: Device; bindings: Record<string, NodeBinding> }) {
  const byId = new Map(layout.nodes.map(node => [node.id, node]));
  const children = new Map<string, LayoutNode[]>();
  for (const node of layout.nodes) if (node.parent) children.set(node.parent, [...(children.get(node.parent) ?? []), node]);
  const firstHeading = layout.nodes.filter(node => node.text !== null && node.visible).sort((a, b) => (layout.styles[b.style]?.fontSize ?? 0) - (layout.styles[a.style]?.fontSize ?? 0))[0]?.id;
  // The frame's own size label and chip name the slot (lib/domain/media-placeholders.ts kinds).
  const placeholderKind = (node: LayoutNode) => {
    const texts = (children.get(node.id) ?? []).flatMap(child => [child.text, ...(children.get(child.id) ?? []).map(grand => grand.text)]).filter(Boolean).join(" ");
    if (/Banner/i.test(texts)) return "banner";
    if (/Logo|Mark/i.test(texts)) return "logo";
    if (/App screen/i.test(texts)) return "app-screen";
    if (/FLARE|Flare/.test(texts)) return "flare";
    if (/9:16/.test(texts)) return "story";
    if (/VIDEO|Film/.test(texts)) return "film";
    return "image";
  };
  const label = (node: LayoutNode): string | undefined => node.text ?? (children.get(node.id) ?? []).map(label).find(Boolean);
  function render(node: LayoutNode, insideLink: boolean, concealed = false): ReactNode {
    if (!node.visible || !node.box) return null;
    const style = layout.styles[node.style];
    const parent = node.parent ? byId.get(node.parent) : undefined;
    const binding = bindings[node.id] ?? {};
    const css = nodeStyle(node, parent, style);
    // Placeholder chips under published media keep their frame geometry but are not shown.
    if (concealed) css.visibility = "hidden";
    // A vector's own paint is drawn by its exported SVG.
    if (node.vector || ["VECTOR", "BOOLEAN_OPERATION", "ELLIPSE", "STAR", "LINE", "POLYGON"].includes(style.type)) { css.background = undefined; css.boxShadow = undefined; }
    const isText = style.type === "TEXT";
    const directText = (children.get(node.id) ?? []).find(child => child.text !== null)?.text ?? undefined;
    const automatic = node.name === "TNGO wordmark" ? "/" : node.name === "Icon/Search" ? "/search"
      : ["Button", "Tab", "Bottom bar item"].includes(node.name) && directText ? routes[directText] : undefined;
    const href = insideLink ? undefined : binding.href ?? automatic;
    // Frame rows named "… swipe" scroll sideways through their tiles.
    if (/swipe/i.test(node.name) && style.clipsContent) Object.assign(css, { overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none" });
    if (binding.scroller) Object.assign(css, { overflowX: "auto", overflowY: "hidden", scrollSnapType: "x mandatory", scrollbarWidth: "none", overscrollBehaviorX: "contain" });
    if (binding.snap) css.scrollSnapAlign = "start";
    const baseName = node.name.split(" · ")[0];
    const isMedia = Boolean(binding.placeholder) || (!isText && (["Media", "Media slot", "Placeholder"].includes(baseName) || (children.get(node.id) ?? []).some(child => child.name === "Slot type" || child.name === "Size label")));
    let content: ReactNode;
    if (isText) {
      const value = binding.text ?? node.text ?? "";
      const lineHeight = lineHeightPx(style);
      const singleLine = node.box[3] < lineHeight * 1.5;
      if (binding.text !== undefined || style.textTruncation === "ENDING") { css.overflow = "hidden"; css.textOverflow = "ellipsis"; }
      css.whiteSpace = singleLine ? "pre" : "pre-wrap";
      const fontSize = style.fontSize ?? 16;
      const baseline = Math.round(lineHeight / 2 + fontSize * (1.038 - 0.222) / 2);
      const parts: ReactNode = binding.links ? binding.links.map((part, index) => <React.Fragment key={index}>{part.href && !insideLink ? <Link prefetch={false} href={part.href}>{part.text}</Link> : part.text}</React.Fragment>)
        : node.segments && binding.text === undefined ? node.segments.map(segment => <span key={segment.start} style={{ fontSize: segment.fontSize, fontWeight: segment.fontWeight, color: paint(segment.fills[0]) }}>{value.slice(segment.start, segment.end)}</span>)
        : value;
      content = singleLine && !binding.links ? <span className="figmaExactText" style={{ top: baseline }}>{parts}</span> : parts;
    } else {
      content = <>
        {node.vector && <img className="figmaExactVector" src={`/figma-assets/${node.vector[0]}.svg`} alt="" style={{ left: node.vector[1], top: node.vector[2], width: node.vector[3], height: node.vector[4] }} />}
        {node.name === "TNGO wordmark" && <img className="figmaExactAsset" src={`/homepage/${selected}-imgTngoWordmark.png`} alt="TNGO" />}
        {binding.image && <img className="figmaBoundImage" src={binding.image.src} alt={binding.image.alt} />}
        {(children.get(node.id) ?? []).map(child => render(child, insideLink || Boolean(href), concealed || Boolean(binding.image) || Boolean(binding.element)))}
        {binding.element ? <div className="figmaBoundElement">{binding.element}</div> : null}
        {binding.select && <form className="figmaBoundForm" method="get">
          {Object.entries(binding.select.keep ?? {}).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <select className="figmaBoundSelect" name={binding.select.name} aria-label={binding.select.label} defaultValue={binding.select.value ?? ""} onChange={event => event.currentTarget.form?.requestSubmit()}>
            {binding.select.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </form>}
        {binding.input && (binding.input.form
          ? binding.input.multiline
            ? <textarea className="figmaBoundInput" form={binding.input.form} name={binding.input.name} aria-label={binding.input.label} placeholder=" " defaultValue={binding.input.value} required={binding.input.required} />
            : <input className="figmaBoundInput" form={binding.input.form} name={binding.input.name} type={binding.input.type ?? "text"} aria-label={binding.input.label} defaultValue={binding.input.value} autoComplete={binding.input.autoComplete} placeholder=" " required={binding.input.required} />
          : <form className="figmaBoundForm" action={binding.input.action} method="get" role="search">
            <input className="figmaBoundInput" name={binding.input.name} type={binding.input.type ?? "text"} aria-label={binding.input.label} defaultValue={binding.input.value} autoComplete={binding.input.autoComplete} />
          </form>)}
      </>;
    }
    const props = {
      id: binding.anchor, style: css, "data-figma-node": node.id,
      "data-placecard": isMedia && !binding.image ? "true" : undefined,
      "data-placeholder-kind": isMedia && !binding.image ? binding.placeholder ?? placeholderKind(node) : undefined,
      "aria-label": binding.label ?? (isMedia && !binding.image ? label(node) : undefined),
    };
    const Tag: React.ElementType = isText ? (binding.heading ?? (node.id === firstHeading ? "h1" : (style.fontSize ?? 0) >= 24 ? "h2" : (style.fontSize ?? 0) >= 18 ? "h3" : "p"))
      : node.name.startsWith("Header /") ? "header" : node.name === "Footer" ? "footer" : node.name === "Menu" || node.name.startsWith("Bottom bar /") ? "nav" : "div";
    if (binding.submit) return <button key={node.id} type="submit" form={binding.submit} {...props} aria-label={binding.label} className="figmaBoundButton" disabled={binding.disabled}>{content}</button>;
    if (binding.onClick) {
      const action = binding.onClick;
      return <button key={node.id} type="button" {...props} aria-label={binding.label} className="figmaBoundButton" disabled={binding.disabled} onClick={() => action()}>{content}</button>;
    }
    if (binding.scroll) {
      const { target, direction } = binding.scroll;
      return <button key={node.id} type="button" {...props} aria-label={binding.label ?? (direction < 0 ? "Previous" : "Next")} className="figmaBoundButton" onClick={() => {
        const scroller = document.querySelector<HTMLElement>(`[data-figma-node="${CSS.escape(target)}"]`);
        if (!scroller) return;
        const width = scroller.clientWidth, end = scroller.scrollWidth - width;
        const next = scroller.scrollLeft + direction * width;
        scroller.scrollTo({ left: next < -1 ? end : next > end + 1 ? 0 : next, behavior: "smooth" });
      }}>{content}</button>;
    }
    if (href) return <Link key={node.id} {...props} prefetch={false} href={href} aria-label={props["aria-label"] ?? (node.name === "Icon/Search" ? "Search" : undefined)}>{content}</Link>;
    return <Tag key={node.id} {...props}>{content}</Tag>;
  }
  return <>{render(layout.nodes[0], false)}</>;
}

/** Renders the approved frame for the current device (phone ≤700px, TV ≥1920px, desktop
 * otherwise). At widths other than the frame's own, the composition is scaled to fit. */
export function FigmaLayoutView({ layouts, bindings = {} }: { layouts: RouteLayouts; bindings?: DeviceBindings }) {
  const selected = React.useSyncExternalStore(subscribe, device, () => "desktop" as Device);
  const viewport = React.useSyncExternalStore(subscribe, width, () => 1440);
  const layout = layouts[selected];
  const frameWidth = layout.nodes[0].box![2];
  const zoom = viewport === frameWidth ? undefined : Math.min(viewport, selected === "desktop" ? 1919 : viewport) / frameWidth;
  return <main className="figmaExact" data-figma-route={layouts.route} data-figma-device={selected} style={{ zoom }}>
    <FrameView key={selected} layout={layout} selected={selected} bindings={bindings[selected] ?? {}} />
  </main>;
}
