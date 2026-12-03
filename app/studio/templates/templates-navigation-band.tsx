import type { CSSProperties, ReactNode } from "react";
import { frameTree } from "../../figma-layouts/bind";
import type { Device, FrameLayout, LayoutNode, Paint } from "../../figma-layouts/figma-layout-view";
import Link from "../../figma-layouts/visitor-navigation";

const grid = (value: number) => Math.round(value * 64) / 64;

const destinations: Record<string, string> = {
  Home: "/",
  Watch: "/watch",
  Brands: "/brands",
  Academy: "/academy",
  News: "/news",
  Account: "/account",
  "Sign in": "/sign-in",
  "Join TNGO": "/sign-up",
};

const navigationIcons: Record<string, string> = {
  "61:80": "/homepage/desktop-imgVector.svg",
  "61:57": "/homepage/phone-imgVector.svg",
  "61:60": "/homepage/phone-imgVector1.svg",
  "61:64": "/homepage/phone-imgVector2.svg",
  "61:68": "/homepage/phone-imgVector3.svg",
  "61:72": "/homepage/phone-imgVector4.svg",
  "61:76": "/homepage/phone-imgVector5.svg",
};

function colour(paint?: Paint) {
  if (!paint?.color) return undefined;
  const { r, g, b } = paint.color;
  return `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${paint.opacity ?? 1})`;
}

/** Two navigation landmarks in normal document flow, so expanding an operator
 * tool moves the phone navigation down with the live catalogue. */
export function TemplatesNavigationBand({
  layout,
  band,
  width,
  device,
}: {
  layout: FrameLayout;
  band: LayoutNode;
  width: number;
  device: Device;
}) {
  const tree = frameTree(layout);
  function draw(node: LayoutNode, parent: LayoutNode, insideIcon = false): ReactNode {
    const [x, y, w, h] = node.box!;
    const style = layout.styles[node.style];
    const fill = colour(style.fills[0]);
    const stroke = colour(style.strokes[0]);
    const label = tree.textIn(node)?.text;
    const wordmark = node.name === "TNGO wordmark";
    const href = wordmark
      ? "/"
      : node.name === "Icon/Search"
        ? "/search"
        : ["Bottom bar item", "Tab", "Button"].includes(node.name) && label
          ? destinations[label]
          : undefined;
    const css: CSSProperties = {
      position: "absolute",
      left: 0,
      top: 0,
      transform: `translate(${grid(x) - grid(parent.box![0])}px, ${grid(y) - grid(parent.box![1])}px)`,
      width: w,
      height: h,
      background: node.text || node.vector ? undefined : fill,
      color: node.text ? fill : undefined,
      borderRadius: style.cornerRadius,
      boxShadow:
        stroke && !node.vector ? `inset 0 0 0 ${style.strokeWeight}px ${stroke}` : undefined,
      fontFamily: "Plus Jakarta Sans, sans-serif",
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      lineHeight:
        style.lineHeight?.unit === "PERCENT"
          ? (style.lineHeight.value ?? 100) / 100
          : node.text
            ? h + "px"
            : undefined,
      whiteSpace: "pre",
    };
    const navIcon = node.component && navigationIcons[node.component];
    const kids = tree
      .children(node)
      .map((child) => draw(child, node, insideIcon || Boolean(navIcon)));
    if (navIcon)
      kids.push(
        <svg
          key="glyph"
          aria-hidden="true"
          focusable="false"
          width={w}
          height={h}
          fill="none"
          viewBox="0 0 24 24"
        >
          <use href={`${navIcon}#Vector`} />
        </svg>,
      );
    if (node.vector && !insideIcon && !navIcon) {
      const [id, left, top, width, height] = node.vector;
      kids.push(
        <img
          key="vector"
          src={`/figma-assets/${id}.svg`}
          alt=""
          style={{ position: "absolute", left, top, width, height, maxWidth: "none" }}
        />,
      );
    }
    if (wordmark)
      kids.push(
        <img
          key="wordmark"
          src={`/homepage/${device === "phone" ? "phone" : "desktop"}-wordmark-1x.png`}
          srcSet={[1, 2, 3]
            .map(
              (scale) =>
                `/homepage/${device === "phone" ? "phone" : "desktop"}-wordmark-${scale}x.png ${scale}x`,
            )
            .join(", ")}
          alt=""
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
        />,
      );
    const props = { style: css, "data-figma-node": node.id };
    if (node.name === "Menu")
      return (
        <nav key={node.id} {...props} aria-label="Primary navigation">
          {kids}
        </nav>
      );
    return href ? (
      <Link
        key={node.id}
        {...props}
        aria-label={
          wordmark ? "TNGO TV home" : node.name === "Icon/Search" ? "Search" : (label ?? undefined)
        }
        href={href}
        prefetch={false}
      >
        {kids}
      </Link>
    ) : (
      <span key={node.id} {...props}>
        {node.text ? <span className="templateText">{node.text}</span> : kids}
      </span>
    );
  }
  const Tag = band.name.startsWith("Header") ? "header" : "nav";
  const [, , w, h] = band.box!;
  return (
    <Tag
      className="templateNavigationBand"
      aria-label={Tag === "nav" ? "Phone navigation" : "Site navigation"}
      data-figma-node={band.id}
      style={{
        width: w,
        height: h,
        zoom: width / w,
        background: colour(layout.styles[band.style].fills[0]),
      }}
    >
      {tree.children(band).map((child) => draw(child, band))}
    </Tag>
  );
}
