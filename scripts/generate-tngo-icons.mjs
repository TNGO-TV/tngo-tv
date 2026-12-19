import { existsSync, mkdirSync, writeFileSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TNGO_ICON_NAMES,
  TNGO_ICON_SPECS,
  renderTngoIconSvgMarkup,
} from "../lib/icons/tngo-icon-specs.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const SVG_DIR = join(ROOT, "lib/icons/svg");
const REVIEW_DIR = join(ROOT, "mobile/review");
const HTML_OUT = join(REVIEW_DIR, "tngo-icons-contact-sheet.html");
const PNG_OUT = join(REVIEW_DIR, "tngo-icons-sheet.png");

const SIZES = [16, 20, 24, 32];

const SECTIONS = [
  {
    id: "hero-social",
    title: "Part 1 — Hero Proprietary Social Action Icons",
    subtitle: "Signature TNGO hardware actions — idle outline & active locked/filled states.",
  },
  {
    id: "primary-tabs",
    title: "Part 2A — 5 Primary Bottom Tabs",
    subtitle: "Navigation bar anchors — outline idle and solid active states.",
  },
  {
    id: "watch-subtabs",
    title: "Part 2B — Watch Sub-Tabs & Content",
    subtitle:
      "Squad formation, steel silhouette drill mark, broadcast frame, and Academy mastery crest.",
  },
  {
    id: "messaging-security",
    title: "Part 2C — Messaging & Zero-Access Security",
    subtitle:
      "TNGO rounded-square comms frames, armored square-shackle E2EE padlock, and disappearing timer.",
  },
  {
    id: "commerce-utility",
    title: "Part 2D — Commerce, Events & Utility",
    subtitle:
      "Optic reticle search, precision signal bell, DOPE stage guide, FFL shield, and tactical controls.",
  },
];

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function generateMasterSvgs() {
  mkdirSync(SVG_DIR, { recursive: true });
  const expectedFiles = new Set();

  for (const name of TNGO_ICON_NAMES) {
    const idleFile = `${name}.svg`;
    const activeFile = `${name}-active.svg`;
    expectedFiles.add(idleFile);
    expectedFiles.add(activeFile);

    writeFileSync(
      join(SVG_DIR, idleFile),
      `${renderTngoIconSvgMarkup(name, { active: false })}\n`,
      "utf8",
    );
    writeFileSync(
      join(SVG_DIR, activeFile),
      `${renderTngoIconSvgMarkup(name, { active: true })}\n`,
      "utf8",
    );
  }

  // Remove any stale SVGs no longer in the registry
  for (const file of readdirSync(SVG_DIR)) {
    if (file.endsWith(".svg") && !expectedFiles.has(file)) {
      unlinkSync(join(SVG_DIR, file));
    }
  }

  return expectedFiles.size;
}

function renderScaleStrip(name, active, color) {
  return SIZES.map(
    (size) => `
      <span class="scale-cell" title="${size}px ${active ? "active" : "idle"}">
        <span class="icon-box" style="width:${size}px;height:${size}px">${renderTngoIconSvgMarkup(name, { active, size, color })}</span>
        <span class="px-tag">${size}</span>
      </span>`,
  ).join("");
}

function renderHeroCard(name) {
  const spec = TNGO_ICON_SPECS[name];
  const darkActiveColor = spec.semanticActiveDark ?? "#C6D92C";
  const lightActiveColor = spec.semanticActiveLight ?? "#0B0D0C";

  return `
    <article class="hero-card">
      <div class="hero-head">
        <div>
          <span class="hero-kicker">${escapeHtml(spec.componentName)}</span>
          <h3>${escapeHtml(spec.label)}</h3>
        </div>
        <code class="hero-slug">${escapeHtml(spec.name)}</code>
      </div>
      <p class="hero-desc">${escapeHtml(spec.description)}</p>
      <div class="hero-macro-grid">
        <div class="macro-tile macro-light">
          <span class="macro-tag">IDLE · #FFFFFF</span>
          <div class="macro-stage grid-light">
            ${renderTngoIconSvgMarkup(name, { active: false, size: 56, color: "#0B0D0C" })}
          </div>
        </div>
        <div class="macro-tile macro-light">
          <span class="macro-tag">ACTIVE · #FFFFFF</span>
          <div class="macro-stage grid-light">
            ${renderTngoIconSvgMarkup(name, { active: true, size: 56, color: lightActiveColor })}
          </div>
        </div>
        <div class="macro-tile macro-dark">
          <span class="macro-tag">IDLE · #0B0D0C</span>
          <div class="macro-stage grid-dark">
            ${renderTngoIconSvgMarkup(name, { active: false, size: 56, color: "#F4F5EF" })}
          </div>
        </div>
        <div class="macro-tile macro-dark">
          <span class="macro-tag">ACTIVE · ${escapeHtml(darkActiveColor)}</span>
          <div class="macro-stage grid-dark">
            ${renderTngoIconSvgMarkup(name, { active: true, size: 56, color: darkActiveColor })}
          </div>
        </div>
      </div>
    </article>`;
}

function renderMatrixRow(name) {
  const spec = TNGO_ICON_SPECS[name];
  const lightActive = spec.semanticActiveLight ?? "#0B0D0C";
  const darkActive = spec.semanticActiveDark ?? "#C6D92C";

  return `
    <tr>
      <td class="col-meta">
        <div class="meta-name">${escapeHtml(spec.label)}</div>
        <div class="meta-comp">${escapeHtml(spec.componentName)}</div>
        <div class="meta-slug">${escapeHtml(spec.name)}.svg</div>
      </td>
      <td class="surf-white">
        <div class="state-row">
          <span class="state-pill pill-light">IDLE</span>
          <div class="scale-strip">${renderScaleStrip(name, false, "#0B0D0C")}</div>
        </div>
        <div class="state-row">
          <span class="state-pill pill-light-solid">ACT</span>
          <div class="scale-strip">${renderScaleStrip(name, true, lightActive)}</div>
        </div>
      </td>
      <td class="surf-stone">
        <div class="state-row">
          <span class="state-pill pill-stone">IDLE</span>
          <div class="scale-strip">${renderScaleStrip(name, false, "#0B0D0C")}</div>
        </div>
        <div class="state-row">
          <span class="state-pill pill-stone-solid">ACT</span>
          <div class="scale-strip">${renderScaleStrip(name, true, lightActive)}</div>
        </div>
      </td>
      <td class="surf-black">
        <div class="state-row">
          <span class="state-pill pill-dark">IDLE</span>
          <div class="scale-strip">${renderScaleStrip(name, false, "#F4F5EF")}</div>
        </div>
        <div class="state-row">
          <span class="state-pill pill-lime">LIME</span>
          <div class="scale-strip">${renderScaleStrip(name, true, "#C6D92C")}</div>
        </div>
        ${
          spec.semanticActiveDark
            ? `<div class="state-row">
          <span class="state-pill pill-crimson">ALT</span>
          <div class="scale-strip">${renderScaleStrip(name, true, darkActive)}</div>
        </div>`
            : ""
        }
      </td>
    </tr>`;
}

function buildContactSheetHtml() {
  const heroIcons = TNGO_ICON_NAMES.filter(
    (name) => TNGO_ICON_SPECS[name].category === "hero-social",
  );

  const sectionTables = SECTIONS.map((section) => {
    const names = TNGO_ICON_NAMES.filter((name) => TNGO_ICON_SPECS[name].category === section.id);
    return `
      <section class="sheet-section" id="sec-${section.id}">
        <div class="section-head">
          <div>
            <h2>${escapeHtml(section.title)}</h2>
            <p>${escapeHtml(section.subtitle)}</p>
          </div>
          <span class="section-count">${names.length} ICONS · ${names.length * 2} STATES</span>
        </div>
        <table class="icon-matrix">
          <thead>
            <tr>
              <th class="col-meta-head">Icon / Symbol</th>
              <th class="th-white">Crisp White · #FFFFFF (16 · 20 · 24 · 32px)</th>
              <th class="th-stone">Soft Stone · #F6F7F4 (16 · 20 · 24 · 32px)</th>
              <th class="th-black">Cinema Black · #0B0D0C + #C6D92C Active Lime</th>
            </tr>
          </thead>
          <tbody>
            ${names.map(renderMatrixRow).join("\n")}
          </tbody>
        </table>
      </section>`;
  }).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TNGO Proprietary Hardware Icon System — Visual Sign-Off Contact Sheet</title>
  <style>
    :root {
      --ink: #0B0D0C;
      --panel: #141715;
      --border: #262A28;
      --white: #FFFFFF;
      --stone: #F6F7F4;
      --stone-border: #D9DDD6;
      --lime: #C6D92C;
      --crimson: #D94B43;
      --muted: #8C958E;
      --text-dark: #F4F5EF;
      --text-light: #0B0D0C;
      --text-light-muted: #525B54;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #080A09;
      color: var(--text-dark);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    .sheet {
      max-width: 1540px;
      margin: 0 auto;
      padding: 36px 32px 56px;
    }
    .sheet-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 24px;
      padding-bottom: 24px;
      border-bottom: 2px solid var(--border);
      margin-bottom: 28px;
    }
    .brand-eyebrow {
      display: inline-block;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--lime);
      margin-bottom: 8px;
    }
    h1 {
      margin: 0;
      font-size: 32px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: var(--white);
      line-height: 1.1;
    }
    .header-sub {
      margin: 8px 0 0;
      font-size: 14px;
      color: var(--muted);
      max-width: 78ch;
    }
    .spec-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      justify-content: flex-end;
    }
    .spec-pill {
      padding: 6px 10px;
      border: 1px solid var(--border);
      background: var(--panel);
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      color: var(--text-dark);
      white-space: nowrap;
    }
    .spec-pill strong { color: var(--lime); }

    /* Context Hardware Strips */
    .context-bar-grid {
      display: grid;
      grid-template-columns: 1.25fr 1fr 1fr;
      gap: 16px;
      margin-bottom: 32px;
    }
    .ctx-card {
      border: 1px solid var(--border);
      background: var(--panel);
      padding: 16px 18px;
    }
    .ctx-label {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--muted);
      margin-bottom: 12px;
    }
    .tab-bar-demo {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      background: var(--ink);
      border: 1px solid var(--border);
      padding: 10px 6px;
    }
    .tab-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 700;
      color: #A5ADA5;
    }
    .tab-item.is-active { color: var(--lime); }
    .e2ee-banner {
      display: flex;
      align-items: center;
      gap: 12px;
      background: var(--ink);
      border: 1px solid #303828;
      border-left: 3px solid var(--lime);
      padding: 12px 14px;
    }
    .e2ee-banner-copy strong {
      display: block;
      font-size: 13px;
      color: var(--white);
    }
    .e2ee-banner-copy span {
      font-size: 12px;
      color: var(--muted);
    }
    .social-rail-demo {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      background: var(--ink);
      border: 1px solid var(--border);
      padding: 10px;
    }
    .rail-chip {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 6px 4px;
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
      color: var(--text-dark);
    }
    .rail-chip.lime { border-color: var(--lime); color: var(--lime); }
    .rail-chip.crimson { border-color: var(--crimson); color: var(--crimson); }

    /* Hero Macro Section */
    .hero-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      margin-bottom: 36px;
    }
    .hero-card {
      border: 1px solid var(--border);
      background: var(--panel);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .hero-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
    }
    .hero-kicker {
      display: block;
      font-size: 11px;
      font-weight: 700;
      color: var(--lime);
      letter-spacing: 0.06em;
    }
    .hero-card h3 {
      margin: 2px 0 0;
      font-size: 20px;
      font-weight: 800;
      color: var(--white);
    }
    .hero-slug {
      font-size: 11px;
      padding: 3px 6px;
      background: var(--ink);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .hero-desc {
      margin: 0;
      font-size: 12px;
      line-height: 1.45;
      color: #B9C1BA;
      min-height: 52px;
    }
    .hero-macro-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 8px;
    }
    .macro-tile {
      padding: 8px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .macro-light {
      background: var(--white);
      color: var(--text-light);
      border: 1px solid var(--stone-border);
    }
    .macro-dark {
      background: var(--ink);
      color: var(--text-dark);
      border: 1px solid var(--border);
    }
    .macro-tag {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.06em;
      opacity: 0.78;
    }
    .macro-stage {
      width: 72px;
      height: 72px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .grid-light {
      background-image:
        linear-gradient(to right, rgba(11, 13, 12, 0.06) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(11, 13, 12, 0.06) 1px, transparent 1px);
      background-size: 9px 9px;
      border: 1px solid rgba(11, 13, 12, 0.12);
    }
    .grid-dark {
      background-image:
        linear-gradient(to right, rgba(255, 255, 255, 0.07) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.07) 1px, transparent 1px);
      background-size: 9px 9px;
      border: 1px solid rgba(255, 255, 255, 0.12);
    }

    /* Full 27-Icon Matrix */
    .sheet-section {
      margin-bottom: 32px;
    }
    .section-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      margin-bottom: 12px;
    }
    .section-head h2 {
      margin: 0;
      font-size: 18px;
      font-weight: 800;
      letter-spacing: 0.01em;
      color: var(--white);
    }
    .section-head p {
      margin: 3px 0 0;
      font-size: 13px;
      color: var(--muted);
    }
    .section-count {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.1em;
      color: var(--lime);
      border: 1px solid var(--border);
      background: var(--panel);
      padding: 5px 9px;
      white-space: nowrap;
    }
    .icon-matrix {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid var(--border);
      table-layout: fixed;
    }
    .icon-matrix thead th {
      padding: 11px 14px;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      text-align: left;
      border-bottom: 2px solid var(--border);
    }
    .col-meta-head { width: 220px; background: var(--panel); color: var(--text-dark); }
    .th-white { background: #F0F1EE; color: var(--text-light); border-left: 1px solid var(--stone-border); }
    .th-stone { background: #EAECE6; color: var(--text-light); border-left: 1px solid var(--stone-border); }
    .th-black { background: #141715; color: var(--lime); border-left: 1px solid var(--border); }

    .icon-matrix tbody tr {
      border-bottom: 1px solid var(--border);
    }
    .col-meta {
      background: var(--panel);
      padding: 12px 14px;
      vertical-align: middle;
    }
    .meta-name {
      font-size: 15px;
      font-weight: 800;
      color: var(--white);
    }
    .meta-comp {
      font-size: 12px;
      font-weight: 600;
      color: var(--lime);
      margin-top: 2px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .meta-slug {
      font-size: 11px;
      color: var(--muted);
      margin-top: 2px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .surf-white {
      background: var(--white);
      color: var(--text-light);
      padding: 10px 14px;
      border-left: 1px solid var(--stone-border);
      border-bottom: 1px solid #E6E8E3;
      vertical-align: middle;
    }
    .surf-stone {
      background: var(--stone);
      color: var(--text-light);
      padding: 10px 14px;
      border-left: 1px solid var(--stone-border);
      border-bottom: 1px solid #DFE2DB;
      vertical-align: middle;
    }
    .surf-black {
      background: var(--ink);
      color: var(--text-dark);
      padding: 10px 14px;
      border-left: 1px solid var(--border);
      vertical-align: middle;
    }
    .state-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 4px 0;
    }
    .state-row + .state-row {
      border-top: 1px dashed rgba(128, 136, 130, 0.24);
      margin-top: 4px;
      padding-top: 7px;
    }
    .state-pill {
      display: inline-block;
      width: 42px;
      text-align: center;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.06em;
      padding: 3px 0;
      flex-shrink: 0;
    }
    .pill-light { border: 1px solid #B7BDB8; color: #363D38; background: #FFFFFF; }
    .pill-light-solid { border: 1px solid #0B0D0C; color: #FFFFFF; background: #0B0D0C; }
    .pill-stone { border: 1px solid #B7BDB8; color: #363D38; background: #F6F7F4; }
    .pill-stone-solid { border: 1px solid #0B0D0C; color: #FFFFFF; background: #0B0D0C; }
    .pill-dark { border: 1px solid #39403B; color: #D8DFD9; background: #141715; }
    .pill-lime { border: 1px solid var(--lime); color: #0B0D0C; background: var(--lime); }
    .pill-crimson { border: 1px solid var(--crimson); color: #FFFFFF; background: var(--crimson); }

    .scale-strip {
      display: flex;
      align-items: flex-end;
      gap: 20px;
      flex: 1;
    }
    .scale-cell {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      min-width: 34px;
    }
    .icon-box {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      line-height: 0;
    }
    .px-tag {
      font-size: 10px;
      font-weight: 700;
      opacity: 0.56;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    .sheet-footer {
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="sheet-header">
      <div>
        <span class="brand-eyebrow">TNGO.TV · PROPRIETARY HARDWARE ICON SYSTEM</span>
        <h1>Visual Sign-Off Contact Sheet</h1>
        <p class="header-sub">
          Single-source-of-truth 24×24 TNGO machined rounded-square SVG icons (matching <code>Profile_Frame2.png</code> 13–14% corner radius identically across idle and active silhouettes), shared across Web (<code>components/icons/tngo-icons.tsx</code>), Mobile (<code>mobile/src/icons/tngo-icons.tsx</code>), and raw master SVGs (<code>lib/icons/svg/*.svg</code>).
        </p>
      </div>
      <div class="spec-pills">
        <span class="spec-pill">GRID <strong>24×24</strong></span>
        <span class="spec-pill">OUTER RX <strong>2.8 (14%)</strong></span>
        <span class="spec-pill">STROKE <strong>2.0PX</strong></span>
        <span class="spec-pill">CAP/JOIN <strong>ROUND</strong></span>
        <span class="spec-pill">LIME <strong>#C6D92C</strong></span>
        <span class="spec-pill">SET <strong>${TNGO_ICON_NAMES.length} × 2 = ${TNGO_ICON_NAMES.length * 2} SVGS</strong></span>
      </div>
    </header>

    <section class="context-bar-grid" aria-label="Live surface context previews">
      <div class="ctx-card">
        <div class="ctx-label">Cinema Black Bottom Tab Bar · 24px (Active: Watch #C6D92C)</div>
        <div class="tab-bar-demo">
          <div class="tab-item">${renderTngoIconSvgMarkup("home", { active: false, size: 24, color: "#A5ADA5" })}<span>Home</span></div>
          <div class="tab-item">${renderTngoIconSvgMarkup("feed", { active: false, size: 24, color: "#A5ADA5" })}<span>Feed</span></div>
          <div class="tab-item is-active">${renderTngoIconSvgMarkup("watch", { active: true, size: 24, color: "#C6D92C" })}<span>Watch</span></div>
          <div class="tab-item">${renderTngoIconSvgMarkup("store", { active: false, size: 24, color: "#A5ADA5" })}<span>Store</span></div>
          <div class="tab-item">${renderTngoIconSvgMarkup("events", { active: false, size: 24, color: "#A5ADA5" })}<span>Events</span></div>
        </div>
      </div>

      <div class="ctx-card">
        <div class="ctx-label">Zero-Access Messaging Banner · 20px / 16px</div>
        <div class="e2ee-banner">
          ${renderTngoIconSvgMarkup("e2ee-lock", { active: true, size: 24, color: "#C6D92C" })}
          <div class="e2ee-banner-copy">
            <strong>Zero-Access End-to-End Encrypted</strong>
            <span>Keys remain strictly on-device · Disappearing timer ready</span>
          </div>
          ${renderTngoIconSvgMarkup("disappearing-timer", { active: false, size: 20, color: "#A5ADA5" })}
        </div>
      </div>

      <div class="ctx-card">
        <div class="ctx-label">Hero Social Action Rail · 20px Active States</div>
        <div class="social-rail-demo">
          <div class="rail-chip lime">${renderTngoIconSvgMarkup("hit", { active: true, size: 20, color: "#C6D92C" })}<span>Hit</span></div>
          <div class="rail-chip crimson">${renderTngoIconSvgMarkup("miss", { active: true, size: 20, color: "#D94B43" })}<span>Miss</span></div>
          <div class="rail-chip lime">${renderTngoIconSvgMarkup("flip", { active: true, size: 20, color: "#C6D92C" })}<span>Flip</span></div>
          <div class="rail-chip lime">${renderTngoIconSvgMarkup("bunker", { active: true, size: 20, color: "#C6D92C" })}<span>Bunker</span></div>
        </div>
      </div>
    </section>

    <section class="hero-grid" aria-label="Hero action icon macro inspection">
      ${heroIcons.map(renderHeroCard).join("\n")}
    </section>

    ${sectionTables}

    <footer class="sheet-footer">
      <span>TNGO.TV Proprietary Icon System · Zero Lucide / Heroicons / Emoji · True Even-Odd Negative-Space Cutouts</span>
      <span>Surfaces verified: #FFFFFF · #F6F7F4 · #0B0D0C + #C6D92C</span>
    </footer>
  </main>
</body>
</html>
`;
}

async function renderPngScreenshot() {
  const { chromium } = await import("playwright");
  const executablePath =
    process.env.TNGO_CHROMIUM_PATH ||
    ["/usr/bin/chromium", "/opt/google/chrome/chrome", "/usr/bin/google-chrome"].find(existsSync);
  const browser = await chromium.launch(
    executablePath ? { executablePath, args: ["--disable-dev-shm-usage"] } : {},
  );
  try {
    const page = await browser.newPage({
      viewport: { width: 1580, height: 1000 },
      deviceScaleFactor: 2,
    });
    await page.goto(`file://${HTML_OUT}`, { waitUntil: "load" });
    await page.screenshot({ path: PNG_OUT, fullPage: true });

    // Also render cropped inspection strips for close-up visual QA when requested via --qa-dir
    const qaFlagIndex = process.argv.indexOf("--qa-dir");
    if (qaFlagIndex !== -1 && process.argv[qaFlagIndex + 1]) {
      const qaDir = resolve(process.argv[qaFlagIndex + 1]);
      mkdirSync(qaDir, { recursive: true });
      await page.locator(".hero-grid").screenshot({ path: join(qaDir, "01-hero-macro.png") });
      await page
        .locator(".context-bar-grid")
        .screenshot({ path: join(qaDir, "00-context-bars.png") });
      for (const section of SECTIONS) {
        await page
          .locator(`#sec-${section.id}`)
          .screenshot({ path: join(qaDir, `sec-${section.id}.png`) });
      }
    }
  } finally {
    await browser.close();
  }
}

async function main() {
  const svgCount = generateMasterSvgs();
  mkdirSync(REVIEW_DIR, { recursive: true });
  writeFileSync(HTML_OUT, buildContactSheetHtml(), "utf8");
  console.log(`Generated ${svgCount} master SVGs in lib/icons/svg/`);
  console.log(`Generated contact sheet HTML at mobile/review/tngo-icons-contact-sheet.html`);

  if (process.argv.includes("--render-png")) {
    await renderPngScreenshot();
    console.log(`Rendered high-res contact sheet PNG at mobile/review/tngo-icons-sheet.png`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
