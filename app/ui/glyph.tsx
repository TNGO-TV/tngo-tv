/**
 * Small UI marks drawn as SVG. Barlow has no arrows, ticks or play triangles, so typing them as
 * text makes the browser borrow another typeface. Use this instead of a symbol character.
 */
const PATHS = {
  left: "M13 8H3M7 4 3 8l4 4",
  right: "M3 8h10M9 4l4 4-4 4",
  up: "M8 13V3M4 7l4-4 4 4",
  down: "M8 3v10M4 9l4 4 4-4",
  out: "M5 11 11 5M6 5h5v5",
  check: "M3 8.5 6.5 12 13 4.5",
  close: "M4 4l8 8M12 4l-8 8",
  play: "M5 3v10l8-5z",
} as const;

export function Glyph({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill={name === "play" ? "currentColor" : "none"}
      stroke={name === "play" ? "none" : "currentColor"}
      strokeWidth="1.75"
      aria-hidden="true"
      focusable="false"
      style={{ display: "inline-block", flex: "none", verticalAlign: "-0.125em" }}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
