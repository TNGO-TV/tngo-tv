import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  TNGO_ICON_ACTIVE_LIME,
  TNGO_ICON_GRID,
  TNGO_ICON_NAMES,
  TNGO_ICON_OUTER_RADIUS,
  TNGO_ICON_SPECS,
  TNGO_ICON_STROKE_LINECAP,
  TNGO_ICON_STROKE_LINEJOIN,
  TNGO_ICON_STROKE_RADIUS,
  TNGO_ICON_STROKE_WIDTH,
  TNGO_ICON_VIEWBOX,
  renderTngoIconSvgMarkup,
} from "../lib/icons/tngo-icon-specs.ts";

const ROOT = process.cwd();
const SVG_DIR = join(ROOT, "lib/icons/svg");
const WEB_ICONS = join(ROOT, "components/icons/tngo-icons.tsx");
const MOBILE_ICONS = join(ROOT, "mobile/src/icons/tngo-icons.tsx");
const SHEET_HTML = join(ROOT, "mobile/review/tngo-icons-contact-sheet.html");
const SHEET_PNG = join(ROOT, "mobile/review/tngo-icons-sheet.png");

/**
 * Strictly parses an SVG path `d` string supporting M, L, H, V, Q, A, Z commands
 * and validates every coordinate & arc radius stays cleanly inside the 24x24 viewport.
 */
function parseAndValidatePath(d, context) {
  assert.equal(typeof d, "string", `${context}: path d must be a string`);
  assert.ok(d.length > 0, `${context}: path d must not be empty`);
  assert.ok(d.startsWith("M"), `${context}: path must start with M command`);

  const tokens = d.match(/[MLHVQAZ]|-?\d+(?:\.\d+)?/g) ?? [];
  assert.equal(
    tokens.join("").replace(/\s+/g, ""),
    d.replace(/[\s,]+/g, ""),
    `${context}: malformed token in path "${d}"`,
  );

  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const nextNum = () => {
    assert.ok(i < tokens.length, `${context}: unexpected end of path after ${cmd}`);
    const value = Number(tokens[i++]);
    assert.ok(Number.isFinite(value), `${context}: invalid numeric coordinate`);
    return value;
  };

  const record = (px, py) => {
    minX = Math.min(minX, px);
    maxX = Math.max(maxX, px);
    minY = Math.min(minY, py);
    maxY = Math.max(maxY, py);
  };

  while (i < tokens.length) {
    if (/^[MLHVQAZ]$/.test(tokens[i])) {
      cmd = tokens[i++];
      if (cmd === "Z") continue;
    }
    if (cmd === "M" || cmd === "L") {
      x = nextNum();
      y = nextNum();
      record(x, y);
    } else if (cmd === "H") {
      x = nextNum();
      record(x, y);
    } else if (cmd === "V") {
      y = nextNum();
      record(x, y);
    } else if (cmd === "Q") {
      const cx = nextNum();
      const cy = nextNum();
      x = nextNum();
      y = nextNum();
      record(cx, cy);
      record(x, y);
    } else if (cmd === "A") {
      const rx = nextNum();
      const ry = nextNum();
      const rot = nextNum();
      const largeArc = nextNum();
      const sweep = nextNum();
      x = nextNum();
      y = nextNum();
      assert.ok(rx > 0 && ry > 0, `${context}: arc radii must be positive`);
      assert.equal(rot, 0, `${context}: expected axis-aligned corner arc`);
      assert.ok(largeArc === 0 || largeArc === 1, `${context}: invalid largeArc flag`);
      assert.ok(sweep === 0 || sweep === 1, `${context}: invalid sweep flag`);
      record(x, y);
    } else {
      assert.fail(`${context}: unsupported SVG path command "${cmd}"`);
    }
  }

  assert.ok(
    minX >= 1 && maxX <= TNGO_ICON_GRID - 1 && minY >= 1 && maxY <= TNGO_ICON_GRID - 1,
    `${context}: coordinates [${minX}, ${minY}]..[${maxX}, ${maxY}] exceed 24x24 safe live area`,
  );

  return { minX, maxX, minY, maxY };
}

test("all 27 TNGO icons follow the official rounded-square profile (rx=2.8 on 20x20, #C6D92C lime)", () => {
  assert.equal(TNGO_ICON_NAMES.length, 27);
  assert.equal(TNGO_ICON_VIEWBOX, "0 0 24 24");
  assert.equal(TNGO_ICON_STROKE_WIDTH, 2);
  assert.equal(TNGO_ICON_STROKE_LINECAP, "round");
  assert.equal(TNGO_ICON_STROKE_LINEJOIN, "round");
  assert.equal(TNGO_ICON_OUTER_RADIUS, 2.8);
  assert.equal(TNGO_ICON_STROKE_RADIUS, 1.8);
  assert.equal(TNGO_ICON_ACTIVE_LIME, "#C6D92C");

  const requiredIcons = [
    "hit",
    "miss",
    "flip",
    "bunker",
    "home",
    "feed",
    "watch",
    "store",
    "events",
    "squad",
    "range-day",
    "featured",
    "academy",
    "messages",
    "group-squad",
    "e2ee-lock",
    "disappearing-timer",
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
  ];
  assert.deepEqual([...TNGO_ICON_NAMES], requiredIcons);

  for (const name of TNGO_ICON_NAMES) {
    const spec = TNGO_ICON_SPECS[name];
    assert.ok(spec, `Missing spec for ${name}`);
    assert.ok(spec.idle.length > 0, `${name} idle must contain paths`);
    assert.ok(spec.active.length > 0, `${name} active must contain paths`);

    for (const state of ["idle", "active"]) {
      const paths = spec[state];
      let stateMinX = Infinity;
      let stateMaxX = -Infinity;
      let stateMinY = Infinity;
      let stateMaxY = -Infinity;

      for (let idx = 0; idx < paths.length; idx++) {
        const path = paths[idx];
        const ctx = `${name}.${state}[${idx}]`;
        const bounds = parseAndValidatePath(path.d, ctx);
        if (path.mode === "fill") {
          assert.ok(path.d.endsWith("Z"), `${ctx}: filled path must be closed with Z`);
        }
        stateMinX = Math.min(stateMinX, bounds.minX);
        stateMaxX = Math.max(stateMaxX, bounds.maxX);
        stateMinY = Math.min(stateMinY, bounds.minY);
        stateMaxY = Math.max(stateMaxY, bounds.maxY);
      }

      assert.ok(
        stateMaxX - stateMinX >= 10 && stateMaxY - stateMinY >= 4,
        `${name}.${state}: optical footprint too narrow (${stateMaxX - stateMinX}x${stateMaxY - stateMinY})`,
      );
    }
  }
});

test("framed TNGO icons share the exact same 20x20 rounded-square outer silhouette in idle and active states", () => {
  // Watch, Miss, and Offline Saved all use the full 20x20 TNGO rounded-square frame
  for (const name of ["watch", "miss", "offline-saved"]) {
    const spec = TNGO_ICON_SPECS[name];
    assert.match(
      spec.idle[0].d,
      /A1\.8 1\.8 0 0 1/,
      `${name}.idle must use canonical 18x18 stroke r=1.8 (outer 20x20 rx=2.8)`,
    );
    assert.match(
      spec.active[0].d,
      /A2\.8 2\.8 0 0 1/,
      `${name}.active must use canonical 20x20 fill rx=2.8`,
    );
  }
  // Watch Play triangle must use smoothly radiused Q corners on all 3 vertices
  assert.equal((TNGO_ICON_SPECS.watch.idle[1].d.match(/Q/g) ?? []).length, 3);
  assert.equal((TNGO_ICON_SPECS.watch.active[0].d.match(/Q/g) ?? []).length, 3);
});

test("all 54 master SVG files in lib/icons/svg/ match the single-source-of-truth specs byte-for-byte", () => {
  const files = readdirSync(SVG_DIR)
    .filter((file) => file.endsWith(".svg"))
    .sort();
  assert.equal(files.length, TNGO_ICON_NAMES.length * 2);

  for (const name of TNGO_ICON_NAMES) {
    for (const active of [false, true]) {
      const file = active ? `${name}-active.svg` : `${name}.svg`;
      const actual = readFileSync(join(SVG_DIR, file), "utf8");
      const expected = `${renderTngoIconSvgMarkup(name, { active })}\n`;
      assert.equal(actual, expected, `${file} drifted from lib/icons/tngo-icon-specs.ts`);
      assert.match(actual, /viewBox="0 0 24 24"/);
    }
  }
});

test("Web and Mobile icon packages stay synchronized on the shared spec and export every component", () => {
  const webSource = readFileSync(WEB_ICONS, "utf8");
  const mobileSource = readFileSync(MOBILE_ICONS, "utf8");

  assert.match(webSource, /from "\.\.\/\.\.\/lib\/icons\/tngo-icon-specs"/);
  assert.match(mobileSource, /from "react-native-svg"/);
  assert.match(mobileSource, /from "\.\.\/\.\.\/\.\.\/lib\/icons\/tngo-icon-specs\.ts"/);

  for (const source of [webSource, mobileSource]) {
    assert.doesNotMatch(source, /lucide-react|heroicons|@expo\/vector-icons/i);
    assert.match(source, /export function TngoIcon\(/);
    for (const name of TNGO_ICON_NAMES) {
      const componentName = TNGO_ICON_SPECS[name].componentName;
      assert.match(
        source,
        new RegExp(`export const ${componentName} = makeIcon\\("${name}"\\);`),
        `Missing exported component ${componentName}`,
      );
    }
  }
});

test("visual sign-off contact sheet HTML and high-resolution PNG screenshot are present and complete", () => {
  assert.ok(existsSync(SHEET_HTML), "mobile/review/tngo-icons-contact-sheet.html must exist");
  assert.ok(existsSync(SHEET_PNG), "mobile/review/tngo-icons-sheet.png must exist");

  const html = readFileSync(SHEET_HTML, "utf8");
  assert.match(html, /#FFFFFF/);
  assert.match(html, /#F6F7F4/);
  assert.match(html, /#0B0D0C/);
  assert.match(html, /#C6D92C/);
  for (const name of TNGO_ICON_NAMES) {
    assert.ok(
      html.includes(TNGO_ICON_SPECS[name].componentName),
      `Contact sheet missing ${TNGO_ICON_SPECS[name].componentName}`,
    );
  }

  const png = readFileSync(SHEET_PNG);
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "Invalid PNG header");
  const pngWidth = png.readUInt32BE(16);
  const pngHeight = png.readUInt32BE(20);
  assert.ok(
    pngWidth >= 1500 && pngHeight >= 2000,
    `Expected high-res contact sheet PNG, got ${pngWidth}x${pngHeight}`,
  );
});
