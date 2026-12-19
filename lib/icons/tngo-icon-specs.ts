/**
 * TNGO Proprietary Hardware Icon System — Single Source of Truth
 *
 * Brand Geometry Rules (locked to Profile_Frame2.png):
 * - Strict 24x24 pixel grid (`viewBox="0 0 24 24"`), 2px optical safe padding (`[2..22]` 20x20 live frame).
 * - Exact TNGO outer rounded-square profile: 13–14% smooth machined corner radius (`rx="2.8"` on the 20x20
 *   outer envelope; `r="1.8"` on the centered 18x18 2px stroke path so idle outline and active solid share
 *   the exact same 20x20 `rx="2.8"` outer silhouette with zero shift).
 * - Uniform 2.0px stroke weight, `strokeLinecap="round"`, `strokeLinejoin="round"`, with smoothly machined
 *   interior corners (`r ≈ 0.8–1.2px`) on triangles, chevrons, arrows, shields, and latches.
 * - True negative-space active cutouts (`fillRule="evenodd"`) so every active icon renders cleanly on
 *   Crisp White (#FFFFFF), Soft Stone (#F6F7F4), and Cinema Black (#0B0D0C) with #C6D92C active lime.
 *
 * Shared directly by:
 * - Master SVGs: `lib/icons/svg/*.svg`
 * - Web React components: `components/icons/tngo-icons.tsx`
 * - Mobile React Native components: `mobile/src/icons/tngo-icons.tsx`
 */

export const TNGO_ICON_GRID = 24 as const;
export const TNGO_ICON_VIEWBOX = "0 0 24 24" as const;
export const TNGO_ICON_STROKE_WIDTH = 2 as const;
export const TNGO_ICON_STROKE_LINECAP = "round" as const;
export const TNGO_ICON_STROKE_LINEJOIN = "round" as const;
export const TNGO_ICON_OUTER_RADIUS = 2.8 as const;
export const TNGO_ICON_STROKE_RADIUS = 1.8 as const;
export const TNGO_ICON_ACTIVE_LIME = "#C6D92C" as const;

export type TngoIconCategory =
  "hero-social" | "primary-tabs" | "watch-subtabs" | "messaging-security" | "commerce-utility";

export interface TngoIconPathSpec {
  readonly d: string;
  readonly mode: "stroke" | "fill";
  readonly fillRule?: "nonzero" | "evenodd";
  readonly strokeWidth?: number;
}

export const TNGO_ICON_NAMES = [
  // Part 1 — Hero Proprietary Social Action Icons
  "hit",
  "miss",
  "flip",
  "bunker",
  // Part 2A — 5 Primary Bottom Tabs
  "home",
  "feed",
  "watch",
  "store",
  "events",
  // Part 2B — Watch Sub-Tabs & Content
  "squad",
  "range-day",
  "featured",
  "academy",
  // Part 2C — Messaging & Zero-Access Security
  "messages",
  "group-squad",
  "e2ee-lock",
  "disappearing-timer",
  // Part 2D — Commerce, Events & Utility
  "search",
  "alerts",
  "stage-guide",
  "offline-saved",
  "ffl-shield",
  "external-handoff",
  "more-menu",
  "report-flag",
  "block-user",
  "share",
] as const;

export type TngoIconName = (typeof TNGO_ICON_NAMES)[number];

export interface TngoIconSpec {
  readonly name: TngoIconName;
  readonly componentName: string;
  readonly label: string;
  readonly category: TngoIconCategory;
  readonly description: string;
  /** Optional semantic active preview swatch on light/dark review sheets (e.g. muted crimson for Miss). */
  readonly semanticActiveDark?: string;
  readonly semanticActiveLight?: string;
  readonly idle: readonly TngoIconPathSpec[];
  readonly active: readonly TngoIconPathSpec[];
}

// -----------------------------------------------------------------------------
// Precision Geometry Helpers (Zero Eyeballing — Guaranteed Identical Profiles)
// -----------------------------------------------------------------------------

function fmt(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

/**
 * Generates a clockwise smooth rounded-rectangle SVG path identical to `<rect rx={r} ry={r} />`.
 * For a 20x20 live frame:
 * - Idle outline (strokeWidth=2): `roundedRect(3, 3, 18, 18, 1.8)` -> outer rendered edge is 20x20, rx=2.8
 * - Active solid (fill):          `roundedRect(2, 2, 20, 20, 2.8)` -> exact same 20x20, rx=2.8 outer silhouette
 */
function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  const cr = Math.min(r, w / 2, h / 2);
  const x2 = x + w;
  const y2 = y + h;
  return [
    `M${fmt(x + cr)} ${fmt(y)}`,
    `H${fmt(x2 - cr)}`,
    `A${fmt(cr)} ${fmt(cr)} 0 0 1 ${fmt(x2)} ${fmt(y + cr)}`,
    `V${fmt(y2 - cr)}`,
    `A${fmt(cr)} ${fmt(cr)} 0 0 1 ${fmt(x2 - cr)} ${fmt(y2)}`,
    `H${fmt(x + cr)}`,
    `A${fmt(cr)} ${fmt(cr)} 0 0 1 ${fmt(x)} ${fmt(y2 - cr)}`,
    `V${fmt(y + cr)}`,
    `A${fmt(cr)} ${fmt(cr)} 0 0 1 ${fmt(x + cr)} ${fmt(y)}`,
    "Z",
  ].join("");
}

/**
 * Generates a closed polygon path with smooth quadratic Bezier fillets on every vertex.
 * Accepts either a uniform radius or an array of per-vertex radii.
 */
function roundedPolygon(
  points: readonly (readonly [number, number])[],
  radius: number | readonly number[],
): string {
  const n = points.length;
  const parts: string[] = [];

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const rWanted = typeof radius === "number" ? radius : (radius[i] ?? 0);

    const dx1 = prev[0] - curr[0];
    const dy1 = prev[1] - curr[1];
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const len2 = Math.hypot(dx2, dy2);

    const r = Math.min(rWanted, len1 * 0.45, len2 * 0.45);
    const p1x = curr[0] + (dx1 / len1) * r;
    const p1y = curr[1] + (dy1 / len1) * r;
    const p2x = curr[0] + (dx2 / len2) * r;
    const p2y = curr[1] + (dy2 / len2) * r;

    if (i === 0) {
      parts.push(`M${fmt(p1x)} ${fmt(p1y)}`);
    } else {
      parts.push(`L${fmt(p1x)} ${fmt(p1y)}`);
    }
    if (r > 0) {
      parts.push(`Q${fmt(curr[0])} ${fmt(curr[1])} ${fmt(p2x)} ${fmt(p2y)}`);
    }
  }

  parts.push("Z");
  return parts.join("");
}

/**
 * Generates an open polyline path with smooth quadratic Bezier fillets at interior corners.
 */
function roundedPolyline(
  points: readonly (readonly [number, number])[],
  radius: number | readonly number[],
): string {
  const n = points.length;
  const parts: string[] = [`M${fmt(points[0][0])} ${fmt(points[0][1])}`];

  for (let i = 1; i < n - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const rWanted = typeof radius === "number" ? radius : (radius[i] ?? 0);

    const dx1 = prev[0] - curr[0];
    const dy1 = prev[1] - curr[1];
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const len2 = Math.hypot(dx2, dy2);

    const r = Math.min(rWanted, len1 * 0.45, len2 * 0.45);
    const p1x = curr[0] + (dx1 / len1) * r;
    const p1y = curr[1] + (dy1 / len1) * r;
    const p2x = curr[0] + (dx2 / len2) * r;
    const p2y = curr[1] + (dy2 / len2) * r;

    parts.push(`L${fmt(p1x)} ${fmt(p1y)}`);
    if (r > 0) {
      parts.push(`Q${fmt(curr[0])} ${fmt(curr[1])} ${fmt(p2x)} ${fmt(p2y)}`);
    }
  }

  parts.push(`L${fmt(points[n - 1][0])} ${fmt(points[n - 1][1])}`);
  return parts.join("");
}

/**
 * Builds a rounded-end thick diagonal slash cutout polygon (for Miss active evenodd).
 */
function roundedDiagonalSlash(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  halfWidth: number,
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  const nx = (-dy / len) * halfWidth;
  const ny = (dx / len) * halfWidth;
  const r = halfWidth;

  return [
    `M${fmt(x1 + nx)} ${fmt(y1 + ny)}`,
    `L${fmt(x2 + nx)} ${fmt(y2 + ny)}`,
    `A${fmt(r)} ${fmt(r)} 0 0 0 ${fmt(x2 - nx)} ${fmt(y2 - ny)}`,
    `L${fmt(x1 - nx)} ${fmt(y1 - ny)}`,
    `A${fmt(r)} ${fmt(r)} 0 0 0 ${fmt(x1 + nx)} ${fmt(y1 + ny)}`,
    "Z",
  ].join("");
}

/**
 * Builds a thick stroke-like filled chevron polygon (for Academy active cutouts) with rounded joints.
 */
function filledChevronCutout(
  cx: number,
  tipY: number,
  halfSpan: number,
  drop: number,
  thickness: number,
): string {
  return roundedPolygon(
    [
      [cx, tipY],
      [cx + halfSpan, tipY + drop],
      [cx + halfSpan - thickness * 0.72, tipY + drop + thickness * 0.92],
      [cx, tipY + thickness * 1.18],
      [cx - halfSpan + thickness * 0.72, tipY + drop + thickness * 0.92],
      [cx - halfSpan, tipY + drop],
    ],
    0.55,
  );
}

// Canonical TNGO 20x20 rounded-square envelopes (rx=2.8 outer / r=1.8 centered 2px stroke)
const TNGO_FRAME_IDLE = roundedRect(3, 3, 18, 18, TNGO_ICON_STROKE_RADIUS);
const TNGO_FRAME_ACTIVE = roundedRect(2, 2, 20, 20, TNGO_ICON_OUTER_RADIUS);

// Canonical 4 TNGO rounded-square corner brackets (outer envelope = 20x20, rx=2.8)
const TNGO_CORNER_BRACKETS: readonly TngoIconPathSpec[] = [
  { mode: "stroke", d: "M3 8V4.8A1.8 1.8 0 0 1 4.8 3H8" },
  { mode: "stroke", d: "M16 3H19.2A1.8 1.8 0 0 1 21 4.8V8" },
  { mode: "stroke", d: "M21 16V19.2A1.8 1.8 0 0 1 19.2 21H16" },
  { mode: "stroke", d: "M8 21H4.8A1.8 1.8 0 0 1 3 19.2V16" },
];

// Canonical smoothly rounded Watch Play triangle (identical geometry idle & active)
const WATCH_PLAY_IDLE = roundedPolygon(
  [
    [9.6, 8.2],
    [16.2, 12],
    [9.6, 15.8],
  ],
  0.9,
);
const WATCH_PLAY_ACTIVE_CUTOUT = roundedPolygon(
  [
    [9.2, 7.6],
    [16.8, 12],
    [9.2, 16.4],
  ],
  1.1,
);

export const TNGO_ICON_SPECS: Record<TngoIconName, TngoIconSpec> = {
  // ---------------------------------------------------------------------------
  // PART 1 — HERO PROPRIETARY SOCIAL ACTION ICONS
  // ---------------------------------------------------------------------------
  hit: {
    name: "hit",
    componentName: "TngoHitIcon",
    label: "Hit",
    category: "hero-social",
    description:
      "Machined TNGO rounded-square optic reticle brackets with center impact ring (idle) locking into a solid center impact strike + cardinal bore ticks (active).",
    idle: [...TNGO_CORNER_BRACKETS, { mode: "stroke", d: roundedRect(8, 8, 8, 8, 1.5) }],
    active: [
      ...TNGO_CORNER_BRACKETS,
      { mode: "stroke", d: "M12 2.5V4.5M12 19.5V21.5M2.5 12H4.5M19.5 12H21.5" },
      { mode: "fill", d: roundedRect(7.4, 7.4, 9.2, 9.2, 2.0) },
    ],
  },

  miss: {
    name: "miss",
    componentName: "TngoMissIcon",
    label: "Miss",
    category: "hero-social",
    description:
      "TNGO rounded-square steel target silhouette with cardinal bore notches and an angled deflection slash across the bore axis — identical outer silhouette idle and active.",
    semanticActiveDark: "#D94B43",
    semanticActiveLight: "#B8322A",
    idle: [
      { mode: "stroke", d: TNGO_FRAME_IDLE },
      { mode: "stroke", d: "M12 3V5.5M12 18.5V21M3 12H5.5M18.5 12H21" },
      { mode: "stroke", d: "M6.4 17.6L17.6 6.4" },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${TNGO_FRAME_ACTIVE}${roundedDiagonalSlash(6.8, 17.2, 17.2, 6.8, 1.15)}`,
      },
    ],
  },

  flip: {
    name: "flip",
    componentName: "TngoFlipIcon",
    label: "Flip",
    category: "hero-social",
    description:
      "Opposing machined tactical relay bars with TNGO rounded 90-degree bends and subtly radiused chevrons for instant Feed re-broadcast.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [4, 11],
            [4, 6.2],
            [18.8, 6.2],
          ],
          1.8,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [15.6, 3.2],
            [19.2, 6.2],
            [15.6, 9.2],
          ],
          0.7,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [20, 13],
            [20, 17.8],
            [5.2, 17.8],
          ],
          1.8,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8.4, 14.8],
            [4.8, 17.8],
            [8.4, 20.8],
          ],
          0.7,
        ),
      },
    ],
    active: [
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [3, 11],
            [3, 5],
            [14.2, 5],
            [14.2, 2.2],
            [21.2, 6.5],
            [14.2, 10.8],
            [14.2, 8],
            [6.2, 8],
            [6.2, 11],
          ],
          [0.9, 2.2, 0.4, 0.8, 1.0, 0.8, 0.4, 0.8, 0.9],
        ),
      },
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [21, 13],
            [21, 19],
            [9.8, 19],
            [9.8, 21.8],
            [2.8, 17.5],
            [9.8, 13.2],
            [9.8, 16],
            [17.8, 16],
            [17.8, 13],
          ],
          [0.9, 2.2, 0.4, 0.8, 1.0, 0.8, 0.4, 0.8, 0.9],
        ),
      },
    ],
  },

  bunker: {
    name: "bunker",
    componentName: "TngoBunkerIcon",
    label: "Bunker",
    category: "hero-social",
    description:
      "Armored TNGO rounded-square ammo-can / vault emblem with machined carry handle and horizontal locking latch bar.",
    idle: [
      { mode: "stroke", d: roundedRect(3, 6.5, 18, 13.5, 1.8) },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8.2, 6.5],
            [8.2, 3.2],
            [15.8, 3.2],
            [15.8, 6.5],
          ],
          1.2,
        ),
      },
      { mode: "stroke", d: "M3.2 11.5H20.8" },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [10, 11.5],
            [10, 15],
            [14, 15],
            [14, 11.5],
          ],
          0.8,
        ),
      },
    ],
    active: [
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8.2, 6.5],
            [8.2, 3.2],
            [15.8, 3.2],
            [15.8, 6.5],
          ],
          1.2,
        ),
      },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedRect(2, 5.5, 20, 15.5, 2.8)}${roundedPolygon(
          [
            [4.5, 10.6],
            [19.5, 10.6],
            [19.5, 12.6],
            [14.6, 12.6],
            [14.6, 15.8],
            [9.4, 15.8],
            [9.4, 12.6],
            [4.5, 12.6],
          ],
          [0.7, 0.7, 0.7, 0.4, 0.9, 0.9, 0.4, 0.7],
        )}`,
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // PART 2A — 5 PRIMARY BOTTOM TABS (EXACT SAME OUTER SILHOUETTE IDLE & ACTIVE)
  // ---------------------------------------------------------------------------
  home: {
    name: "home",
    componentName: "TngoHomeIcon",
    label: "Home",
    category: "primary-tabs",
    description:
      "Machined pitched outpost roof with smoothly radiused apex, TNGO rounded base corners, and armored doorway.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [3, 10.8],
            [12, 3.2],
            [21, 10.8],
          ],
          1.2,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [5, 9.6],
            [5, 20.5],
            [19, 20.5],
            [19, 9.6],
          ],
          1.8,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [9.8, 20.5],
            [9.8, 14.2],
            [14.2, 14.2],
            [14.2, 20.5],
          ],
          0.9,
        ),
      },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedPolygon(
          [
            [12, 2],
            [22, 10.5],
            [20, 12.2],
            [20, 21.5],
            [4, 21.5],
            [4, 12.2],
            [2, 10.5],
          ],
          [1.4, 0.9, 0.4, 2.8, 2.8, 0.4, 0.9],
        )}${roundedRect(9.8, 14, 4.4, 7.6, 0.9)}`,
      },
    ],
  },

  feed: {
    name: "feed",
    componentName: "TngoFeedIcon",
    label: "Feed",
    category: "primary-tabs",
    description:
      "TNGO rounded-square top media dispatch card above two crisp horizontal feed telemetry rails.",
    idle: [
      { mode: "stroke", d: roundedRect(3, 3, 18, 11, 1.8) },
      { mode: "stroke", d: "M3 17.5H14" },
      { mode: "stroke", d: "M3 21H21" },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedRect(2, 2, 20, 13, 2.8)}${roundedRect(7, 6.8, 10, 3.4, 0.9)}`,
      },
      { mode: "fill", d: roundedRect(2, 16.5, 13, 2, 1) },
      { mode: "fill", d: roundedRect(2, 20, 20, 2, 1) },
    ],
  },

  watch: {
    name: "watch",
    componentName: "TngoWatchIcon",
    label: "Watch",
    category: "primary-tabs",
    description:
      "TNGO official rounded-square broadcast frame (20x20, rx=2.8) paired with a smoothly radiused inner Play triangle.",
    idle: [
      { mode: "stroke", d: TNGO_FRAME_IDLE },
      { mode: "stroke", d: WATCH_PLAY_IDLE },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${TNGO_FRAME_ACTIVE}${WATCH_PLAY_ACTIVE_CUTOUT}`,
      },
    ],
  },

  store: {
    name: "store",
    componentName: "TngoStoreIcon",
    label: "Store",
    category: "primary-tabs",
    description:
      "Armored TNGO rounded-square gear satchel with smoothly curved square carry handle and front bar.",
    idle: [
      { mode: "stroke", d: roundedRect(3.2, 8, 17.6, 12.5, 1.8) },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8.2, 8],
            [8.2, 3.2],
            [15.8, 3.2],
            [15.8, 8],
          ],
          1.6,
        ),
      },
      { mode: "stroke", d: "M9 12.6H15" },
    ],
    active: [
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8.2, 8],
            [8.2, 3.2],
            [15.8, 3.2],
            [15.8, 8],
          ],
          1.6,
        ),
      },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedRect(2.2, 7, 19.6, 14.5, 2.8)}${roundedRect(8.4, 11.6, 7.2, 2, 0.9)}`,
      },
    ],
  },

  events: {
    name: "events",
    componentName: "TngoEventsIcon",
    label: "Events",
    category: "primary-tabs",
    description:
      "Machined TNGO rounded-square match-calendar plate with dual top lugs, header rail, and target date block.",
    idle: [
      { mode: "stroke", d: roundedRect(3, 5, 18, 15.5, 1.8) },
      { mode: "stroke", d: "M8 2.8V5.5M16 2.8V5.5" },
      { mode: "stroke", d: "M3.2 10H20.8" },
      { mode: "fill", d: roundedRect(13.5, 13.4, 4, 4, 0.9) },
    ],
    active: [
      { mode: "stroke", d: "M8 2.6V5M16 2.6V5" },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedRect(2, 4, 20, 17.5, 2.8)}${roundedRect(4.5, 9, 15, 2, 0.8)}${roundedRect(13.5, 13.4, 4, 4, 0.9)}`,
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // PART 2B — WATCH SUB-TABS & CONTENT
  // ---------------------------------------------------------------------------
  squad: {
    name: "squad",
    componentName: "TngoSquadIcon",
    label: "Squad",
    category: "watch-subtabs",
    description:
      "3-point tactical wedge formation — three smoothly radiused operator deltas with identical outer footprint idle and active.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [12, 3.2],
            [15.8, 9.4],
            [8.2, 9.4],
          ],
          0.9,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [6.2, 13.8],
            [10, 20],
            [2.4, 20],
          ],
          0.9,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [17.8, 13.8],
            [21.6, 20],
            [14, 20],
          ],
          0.9,
        ),
      },
    ],
    active: [
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [12, 2.2],
            [16.8, 10.2],
            [7.2, 10.2],
          ],
          1.1,
        ),
      },
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [6.2, 12.8],
            [11, 20.8],
            [1.4, 20.8],
          ],
          1.1,
        ),
      },
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [17.8, 12.8],
            [22.6, 20.8],
            [13, 20.8],
          ],
          1.1,
        ),
      },
    ],
  },

  "range-day": {
    name: "range-day",
    componentName: "TngoRangeDayIcon",
    label: "Range Day",
    category: "watch-subtabs",
    description:
      "Machined IPSC/PRS steel silhouette target with smoothly radiused shoulders and rounded center A-zone box.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [8.5, 3],
            [15.5, 3],
            [16.4, 7.2],
            [20, 9.8],
            [20, 17.5],
            [17, 21],
            [7, 21],
            [4, 17.5],
            [4, 9.8],
            [7.6, 7.2],
          ],
          1.2,
        ),
      },
      { mode: "stroke", d: roundedRect(9.5, 10.5, 5, 5.5, 0.9) },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedPolygon(
          [
            [7.8, 2],
            [16.2, 2],
            [17.2, 6.6],
            [21, 9.5],
            [21, 18],
            [17.5, 22],
            [6.5, 22],
            [3, 18],
            [3, 9.5],
            [6.8, 6.6],
          ],
          1.5,
        )}${roundedRect(9.4, 10.2, 5.2, 6.0, 1.0)}`,
      },
    ],
  },

  featured: {
    name: "featured",
    componentName: "TngoFeaturedIcon",
    label: "Featured",
    category: "watch-subtabs",
    description:
      "TNGO rounded-square broadcast viewfinder brackets framing a smoothly radiused 4-point diamond beacon.",
    idle: [
      ...TNGO_CORNER_BRACKETS,
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [12, 6.8],
            [14, 10],
            [17.2, 12],
            [14, 14],
            [12, 17.2],
            [10, 14],
            [6.8, 12],
            [10, 10],
          ],
          0.75,
        ),
      },
    ],
    active: [
      ...TNGO_CORNER_BRACKETS,
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [12, 5.6],
            [14.4, 9.6],
            [18.4, 12],
            [14.4, 14.4],
            [12, 18.4],
            [9.6, 14.4],
            [5.6, 12],
            [9.6, 9.6],
          ],
          0.95,
        ),
      },
    ],
  },

  academy: {
    name: "academy",
    componentName: "TngoAcademyIcon",
    label: "Academy",
    category: "watch-subtabs",
    description:
      "Smoothly radiused TNGO tactical training crest housing twin precision rounded mastery chevrons.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [3, 3],
            [21, 3],
            [21, 15.6],
            [12, 21],
            [3, 15.6],
          ],
          [1.8, 1.8, 1.6, 1.6, 1.6],
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8, 10.6],
            [12, 7.6],
            [16, 10.6],
          ],
          0.8,
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8, 15],
            [12, 12],
            [16, 15],
          ],
          0.8,
        ),
      },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedPolygon(
          [
            [2, 2],
            [22, 2],
            [22, 16.2],
            [12, 22],
            [2, 16.2],
          ],
          [2.8, 2.8, 2.0, 2.0, 2.0],
        )}${filledChevronCutout(12, 6.6, 4.4, 3.3, 1.9)}${filledChevronCutout(12, 11.4, 4.4, 3.3, 1.9)}`,
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // PART 2C — MESSAGING & ZERO-ACCESS SECURITY
  // ---------------------------------------------------------------------------
  messages: {
    name: "messages",
    componentName: "TngoMessagesIcon",
    label: "Messages",
    category: "messaging-security",
    description:
      "TNGO rounded-square tactical comms frame with smoothly radiused drop tail and dual transmission bars.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [3, 4],
            [21, 4],
            [21, 17],
            [10.2, 17],
            [5, 20.8],
            [5, 17],
            [3, 17],
          ],
          [1.8, 1.8, 1.8, 0.8, 0.9, 0.4, 1.4],
        ),
      },
      { mode: "stroke", d: "M7.5 9H16.5" },
      { mode: "stroke", d: "M7.5 12.8H13" },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedPolygon(
          [
            [2, 3],
            [22, 3],
            [22, 18],
            [10.5, 18],
            [4.2, 22],
            [4.2, 18],
            [2, 18],
          ],
          [2.8, 2.8, 2.8, 0.9, 1.0, 0.4, 1.8],
        )}${roundedRect(7, 8, 10, 2, 0.9)}${roundedRect(7, 11.8, 6.5, 2, 0.9)}`,
      },
    ],
  },

  "group-squad": {
    name: "group-squad",
    componentName: "TngoGroupSquadIcon",
    label: "Group Squad",
    category: "messaging-security",
    description:
      "Layered multi-operator TNGO rounded-square comms frames representing an encrypted squad room.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [3, 8],
            [17, 8],
            [17, 18],
            [9.2, 18],
            [5, 20.8],
            [5, 18],
            [3, 18],
          ],
          [1.8, 1.8, 1.8, 0.7, 0.8, 0.4, 1.2],
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [9, 7.8],
            [9, 3.2],
            [21, 3.2],
            [21, 14],
            [17.2, 14],
          ],
          1.8,
        ),
      },
      { mode: "stroke", d: "M7 13H13" },
    ],
    active: [
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [9, 7],
            [9, 3.2],
            [21, 3.2],
            [21, 14],
            [17.8, 14],
          ],
          1.8,
        ),
      },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedPolygon(
          [
            [2, 7],
            [18, 7],
            [18, 19],
            [9.5, 19],
            [4.2, 22],
            [4.2, 19],
            [2, 19],
          ],
          [2.6, 2.6, 2.6, 0.8, 0.9, 0.4, 1.6],
        )}${roundedRect(6.4, 12, 7.2, 2, 0.9)}`,
      },
    ],
  },

  "e2ee-lock": {
    name: "e2ee-lock",
    componentName: "TngoE2eeLockIcon",
    label: "E2EE Lock",
    category: "messaging-security",
    description:
      "Armored TNGO rounded-square padlock with machined square-shouldered shackle and smooth vertical keyhole — unmistakable on the Zero-Access banner.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [7.5, 10],
            [7.5, 3.4],
            [16.5, 3.4],
            [16.5, 10],
          ],
          2.2,
        ),
      },
      { mode: "stroke", d: roundedRect(3, 10, 18, 10.6, 1.8) },
      { mode: "stroke", d: "M12 13.5V17.2" },
    ],
    active: [
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [7.5, 9.6],
            [7.5, 3.4],
            [16.5, 3.4],
            [16.5, 9.6],
          ],
          2.2,
        ),
      },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedRect(2, 9, 20, 12.6, 2.8)}${roundedRect(10.8, 12.8, 2.4, 5.2, 1.0)}`,
      },
    ],
  },

  "disappearing-timer": {
    name: "disappearing-timer",
    componentName: "TngoDisappearingTimerIcon",
    label: "Disappearing Timer",
    category: "messaging-security",
    description:
      "TNGO rounded-square tactical countdown chronometer with top pusher crown and segmented left vanish arc.",
    idle: [
      { mode: "stroke", d: "M9.5 2.5H14.5M12 2.5V5" },
      {
        mode: "stroke",
        d: "M12 5H17.6A2.4 2.4 0 0 1 20 7.4V18.6A2.4 2.4 0 0 1 17.6 21H12",
      },
      { mode: "stroke", d: "M8.2 5.2H6.6A2.4 2.4 0 0 0 4.5 6.8" },
      { mode: "stroke", d: "M4 11V15" },
      { mode: "stroke", d: "M4.5 19.2A2.4 2.4 0 0 0 6.6 20.8H8.2" },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [12, 9],
            [12, 13],
            [15.4, 15],
          ],
          0.7,
        ),
      },
    ],
    active: [
      { mode: "stroke", d: "M9.5 2.5H14.5M12 2.5V5" },
      { mode: "stroke", d: "M8.2 5.2H6.6A2.4 2.4 0 0 0 4.5 6.8" },
      { mode: "stroke", d: "M4 11V15" },
      { mode: "stroke", d: "M4.5 19.2A2.4 2.4 0 0 0 6.6 20.8H8.2" },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `M11.6 4H18A3 3 0 0 1 21 7V19A3 3 0 0 1 18 22H11.6Z${roundedPolygon(
          [
            [13.4, 8.4],
            [15.2, 8.4],
            [15.2, 12.2],
            [18.2, 14.1],
            [17.1, 15.8],
            [13.4, 13.4],
          ],
          0.65,
        )}`,
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // PART 2D — COMMERCE, EVENTS & UTILITY
  // ---------------------------------------------------------------------------
  search: {
    name: "search",
    componentName: "TngoSearchIcon",
    label: "Search",
    category: "commerce-utility",
    description:
      "TNGO rounded-square optic lens housing with inward cardinal stadia reticle ticks and diagonal handle.",
    idle: [
      { mode: "stroke", d: roundedRect(3.5, 3.5, 13.2, 13.2, 2.2) },
      { mode: "stroke", d: "M10.1 3.7V5.8M10.1 14.4V16.5M3.7 10.1H5.8M14.4 10.1H16.5" },
      { mode: "stroke", d: "M15.8 15.8L20.5 20.5" },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedRect(2.5, 2.5, 15.2, 15.2, 3.0)}${roundedRect(6.5, 6.5, 7.2, 7.2, 1.4)}`,
      },
      { mode: "fill", d: roundedRect(9.0, 9.0, 2.2, 2.2, 0.7) },
      { mode: "stroke", d: "M16.2 16.2L20.5 20.5" },
    ],
  },

  alerts: {
    name: "alerts",
    componentName: "TngoAlertsIcon",
    label: "Alerts",
    category: "commerce-utility",
    description:
      "Machined TNGO precision signal bell with smoothly radiused shoulders, beveled base rim, and striker block.",
    idle: [
      { mode: "stroke", d: "M12 2.6V4.6" },
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [6, 5],
            [18, 5],
            [18, 14.8],
            [20.2, 17.5],
            [3.8, 17.5],
            [6, 14.8],
          ],
          [2.4, 2.4, 0.8, 0.9, 0.9, 0.8],
        ),
      },
      { mode: "stroke", d: "M9.8 20.6H14.2" },
    ],
    active: [
      { mode: "stroke", d: "M12 2.6V4.6" },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedPolygon(
          [
            [5, 4.2],
            [19, 4.2],
            [19, 14.6],
            [21.2, 18.2],
            [2.8, 18.2],
            [5, 14.6],
          ],
          [3.2, 3.2, 0.9, 1.0, 1.0, 0.9],
        )}${roundedRect(11, 8.8, 2, 5.2, 0.9)}`,
      },
      { mode: "fill", d: roundedRect(9.2, 19.6, 5.6, 2, 0.9) },
    ],
  },

  "stage-guide": {
    name: "stage-guide",
    componentName: "TngoStageGuideIcon",
    label: "Stage Guide",
    category: "commerce-utility",
    description:
      "TNGO rounded-square DOPE range card / stage clipboard with top steel clip and 3 elevation rows.",
    idle: [
      { mode: "stroke", d: roundedRect(8.8, 2.6, 6.4, 3.4, 0.9) },
      {
        mode: "stroke",
        d: "M15.4 4.5H18.2A1.8 1.8 0 0 1 20 6.3V19.2A1.8 1.8 0 0 1 18.2 21H5.8A1.8 1.8 0 0 1 4 19.2V6.3A1.8 1.8 0 0 1 5.8 4.5H8.6",
      },
      { mode: "stroke", d: "M7.6 10.2H16.4M7.6 14H16.4M7.6 17.8H12.8" },
    ],
    active: [
      { mode: "fill", d: roundedRect(8.2, 2, 7.6, 3.8, 1.1) },
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedRect(3, 3.8, 18, 18.2, 2.8)}${roundedRect(7.4, 3.8, 9.2, 2.8, 0.7)}${roundedRect(7, 9.4, 10, 1.9, 0.8)}${roundedRect(7, 13.2, 10, 1.9, 0.8)}${roundedRect(7, 17, 6.2, 1.9, 0.8)}`,
      },
    ],
  },

  "offline-saved": {
    name: "offline-saved",
    componentName: "TngoOfflineSavedIcon",
    label: "Offline Saved",
    category: "commerce-utility",
    description:
      "TNGO rounded-square range vault badge (20x20, rx=2.8) with smoothly rounded verification check and locked storage bar.",
    idle: [
      { mode: "stroke", d: TNGO_FRAME_IDLE },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [7.6, 11.4],
            [10.6, 14.2],
            [16.4, 8.4],
          ],
          0.7,
        ),
      },
      { mode: "stroke", d: "M7.5 17.4H16.5" },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${TNGO_FRAME_ACTIVE}${roundedPolygon(
          [
            [16.3, 7.1],
            [17.7, 8.5],
            [10.6, 15.6],
            [6.3, 11.3],
            [7.7, 9.9],
            [10.6, 12.8],
          ],
          0.6,
        )}${roundedRect(7, 16.6, 10, 2, 0.9)}`,
      },
    ],
  },

  "ffl-shield": {
    name: "ffl-shield",
    componentName: "TngoFflShieldIcon",
    label: "FFL Shield",
    category: "commerce-utility",
    description:
      "Armored TNGO FFL transfer verification crest with smoothly radiused shoulders and rounded check mark.",
    idle: [
      {
        mode: "stroke",
        d: roundedPolygon(
          [
            [12, 3],
            [20, 5.8],
            [20, 13.2],
            [12, 21],
            [4, 13.2],
            [4, 5.8],
          ],
          [1.4, 1.6, 1.8, 1.8, 1.8, 1.6],
        ),
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [8.4, 12],
            [11, 14.5],
            [15.8, 9.5],
          ],
          0.7,
        ),
      },
    ],
    active: [
      {
        mode: "fill",
        fillRule: "evenodd",
        d: `${roundedPolygon(
          [
            [12, 2],
            [21, 5.2],
            [21, 13.6],
            [12, 22],
            [3, 13.6],
            [3, 5.2],
          ],
          [1.6, 2.0, 2.2, 2.2, 2.2, 2.0],
        )}${roundedPolygon(
          [
            [16.1, 8.3],
            [17.5, 9.7],
            [11, 16.2],
            [7.3, 12.5],
            [8.7, 11.1],
            [11, 13.4],
          ],
          0.6,
        )}`,
      },
    ],
  },

  "external-handoff": {
    name: "external-handoff",
    componentName: "TngoExternalHandoffIcon",
    label: "External Handoff",
    category: "commerce-utility",
    description:
      "Open-aperture TNGO rounded-square frame (20x20, rx=2.8) paired with a smoothly radiused diagonal launch arrow.",
    idle: [
      {
        mode: "stroke",
        d: "M12 3H4.8A1.8 1.8 0 0 0 3 4.8V19.2A1.8 1.8 0 0 0 4.8 21H19.2A1.8 1.8 0 0 0 21 19.2V12",
      },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [14.5, 3],
            [21, 3],
            [21, 9.5],
          ],
          0.9,
        ),
      },
      { mode: "stroke", d: "M11.2 12.8L20.4 3.6" },
    ],
    active: [
      {
        mode: "stroke",
        d: "M11 3H4.8A1.8 1.8 0 0 0 3 4.8V19.2A1.8 1.8 0 0 0 4.8 21H19.2A1.8 1.8 0 0 0 21 19.2V13",
      },
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [13.4, 2.2],
            [21.8, 2.2],
            [21.8, 10.6],
            [18.6, 7.4],
            [12.6, 13.4],
            [10.6, 11.4],
            [16.6, 5.4],
          ],
          [0.9, 1.4, 0.9, 0.4, 0.9, 0.9, 0.4],
        ),
      },
    ],
  },

  "more-menu": {
    name: "more-menu",
    componentName: "TngoMoreMenuIcon",
    label: "More Menu",
    category: "commerce-utility",
    description:
      "Three TNGO rounded-square tactical pips replacing generic circles — identical outer envelope idle and active.",
    idle: [
      { mode: "stroke", d: roundedRect(3, 10, 4, 4, 0.9) },
      { mode: "stroke", d: roundedRect(10, 10, 4, 4, 0.9) },
      { mode: "stroke", d: roundedRect(17, 10, 4, 4, 0.9) },
    ],
    active: [
      { mode: "fill", d: roundedRect(2, 9, 6, 6, 1.5) },
      { mode: "fill", d: roundedRect(9, 9, 6, 6, 1.5) },
      { mode: "fill", d: roundedRect(16, 9, 6, 6, 1.5) },
    ],
  },

  "report-flag": {
    name: "report-flag",
    componentName: "TngoReportFlagIcon",
    label: "Report Flag",
    category: "commerce-utility",
    description:
      "Rigid vertical mast with a smoothly radiused notched range-safety warning pennant.",
    semanticActiveDark: "#D94B43",
    semanticActiveLight: "#B8322A",
    idle: [
      { mode: "stroke", d: "M5 3V21" },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [5, 4],
            [19.2, 4],
            [16.2, 8.6],
            [19.2, 13.2],
            [5, 13.2],
          ],
          0.9,
        ),
      },
    ],
    active: [
      { mode: "stroke", d: "M5 3V21" },
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [4.5, 3],
            [20.2, 3],
            [16.8, 8.6],
            [20.2, 14.2],
            [4.5, 14.2],
          ],
          [0.8, 1.1, 0.9, 1.1, 0.8],
        ),
      },
    ],
  },

  "block-user": {
    name: "block-user",
    componentName: "TngoBlockUserIcon",
    label: "Block User",
    category: "commerce-utility",
    description:
      "TNGO rounded-square operator silhouette paired with a smoothly capped angular deny cross.",
    semanticActiveDark: "#D94B43",
    semanticActiveLight: "#B8322A",
    idle: [
      { mode: "stroke", d: roundedRect(7, 3.8, 6.2, 6.2, 1.6) },
      {
        mode: "stroke",
        d: roundedPolyline(
          [
            [3, 20],
            [3, 13.5],
            [12, 13.5],
          ],
          2.2,
        ),
      },
      { mode: "stroke", d: "M14.8 14.6L20.2 20M20.2 14.6L14.8 20" },
    ],
    active: [
      { mode: "fill", d: roundedRect(6, 2.8, 8.2, 8.2, 2.4) },
      {
        mode: "fill",
        d: roundedPolygon(
          [
            [2, 21],
            [2, 12.5],
            [12.6, 12.5],
            [12.6, 21],
          ],
          [1.2, 3.0, 1.2, 1.2],
        ),
      },
      { mode: "stroke", d: "M15 14.6L20.4 20M20.4 14.6L15 20" },
    ],
  },

  share: {
    name: "share",
    componentName: "TngoShareIcon",
    label: "Share",
    category: "commerce-utility",
    description:
      "Three TNGO rounded-square relay nodes connected by crisp straight distribution rails.",
    idle: [
      { mode: "stroke", d: roundedRect(15, 3, 5, 5, 1.2) },
      { mode: "stroke", d: roundedRect(4, 9.5, 5, 5, 1.2) },
      { mode: "stroke", d: roundedRect(15, 16, 5, 5, 1.2) },
      { mode: "stroke", d: "M9 10.6L15 6.4M9 13.4L15 17.6" },
    ],
    active: [
      { mode: "fill", d: roundedRect(14, 2, 7, 7, 1.8) },
      { mode: "fill", d: roundedRect(3, 8.5, 7, 7, 1.8) },
      { mode: "fill", d: roundedRect(14, 15, 7, 7, 1.8) },
      { mode: "stroke", d: "M9.6 10.4L14.4 6.8M9.6 13.6L14.4 17.2" },
    ],
  },
};

export interface RenderSvgOptions {
  active?: boolean;
  size?: number;
  color?: string;
  ariaLabel?: string;
}

/**
 * Serializes any TNGO icon spec into a clean, standalone 24x24 SVG string.
 * Used to generate the master SVG files (`lib/icons/svg/*.svg`) and contact sheets.
 */
export function renderTngoIconSvgMarkup(
  name: TngoIconName,
  options: RenderSvgOptions = {},
): string {
  const spec = TNGO_ICON_SPECS[name];
  const { active = false, size = TNGO_ICON_GRID, color = "currentColor", ariaLabel } = options;
  const paths = active ? spec.active : spec.idle;
  const a11y = ariaLabel
    ? ` role="img" aria-label="${escapeXmlAttr(ariaLabel)}"`
    : ` aria-hidden="true"`;

  const body = paths
    .map((p) => {
      if (p.mode === "fill") {
        const fillRuleAttr = p.fillRule ? ` fill-rule="${p.fillRule}"` : "";
        return `  <path d="${p.d}" fill="${color}" stroke="none"${fillRuleAttr} />`;
      }
      const sw = p.strokeWidth ?? TNGO_ICON_STROKE_WIDTH;
      return `  <path d="${p.d}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="${TNGO_ICON_STROKE_LINECAP}" stroke-linejoin="${TNGO_ICON_STROKE_LINEJOIN}" />`;
    })
    .join("\n");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${TNGO_ICON_VIEWBOX}" width="${size}" height="${size}" fill="none"${a11y}>`,
    body,
    `</svg>`,
  ].join("\n");
}

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
