// Converts connected Figma frame exports into the layout data the site renders
// (app/figma-layouts/data/*.json), the vector assets it uses (public/figma-assets)
// and the checker's connected-export references (--references directory).
//
// Usage: node scripts/figma-layouts.mjs <raw-export-dir> <reference-out-dir> [route ...]
// The raw directory holds <node>.raw.json ({exportedAt, document}), svg/<hash>.svg and
// vectors.json written from the connected Figma export. Routes default to every mapped
// route whose three frames are present.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, copyFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [rawDir, referenceDir, ...only] = process.argv.slice(2);
if (!rawDir || !referenceDir)
  throw new Error(
    "Usage: node scripts/figma-layouts.mjs <raw-export-dir> <reference-out-dir> [route ...]",
  );
const map = JSON.parse(await readFile(path.join(root, "docs/figma/page-map.json"), "utf8"));
const vectors = JSON.parse(
  await readFile(path.join(rawDir, "vectors.json"), "utf8").catch(() => "{}"),
);
const sessionId = process.env.TNGO_FIGMA_SESSION ?? "connected-figma-session";
const devices = { 390: "phone", 1440: "desktop", 1920: "tv" };

export function slugForRoute(route) {
  return route === "/"
    ? "home"
    : route
        .slice(1)
        .replace(/\[\[\.\.\.(\w+)\]\]/g, "_$1")
        .replace(/\[(\w+)\]/g, "_$1")
        .replaceAll("/", "--");
}
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );

function copyStrokeDashes(node, target) {
  // A dashed stroke's pattern: strokeDashes in a REST export, dashPattern in a plugin export.
  const dashes = node.strokeDashes ?? node.dashPattern;
  if (Array.isArray(dashes) && dashes.length) target.strokeDashes = dashes;
}

function styleOf(node) {
  const style = { type: node.type };
  for (const key of [
    "strokeWeight",
    "strokeAlign",
    "opacity",
    "clipsContent",
    "strokeTopWeight",
    "strokeBottomWeight",
    "strokeLeftWeight",
    "strokeRightWeight",
    "cornerRadius",
    "topLeftRadius",
    "topRightRadius",
    "bottomLeftRadius",
    "bottomRightRadius",
  ])
    if (node[key] !== undefined && node[key] !== null) style[key] = node[key];
  style.fills = node.fills ?? [];
  style.strokes = node.strokes ?? [];
  copyStrokeDashes(node, style);
  if (node.effects?.length) style.effects = node.effects;
  if (node.style) {
    const {
      fontSize,
      fontWeight,
      lineHeight,
      letterSpacing,
      textAlignHorizontal,
      textAlignVertical,
      textDecoration,
      textTruncation,
      textAutoResize,
    } = node.style;
    Object.assign(style, {
      fontSize,
      fontWeight,
      lineHeight,
      letterSpacing,
      textAlignHorizontal,
      textAlignVertical,
      textDecoration,
      textTruncation,
      textAutoResize,
    });
  }
  return style;
}

function layoutFor(document) {
  const styles = [],
    keys = new Map(),
    nodes = [];
  const origin = document.absoluteBoundingBox;
  (function visit(node, parent) {
    const visible = node.visible !== false;
    let style = -1;
    if (visible) {
      const value = styleOf(node),
        key = JSON.stringify(value);
      if (!keys.has(key)) {
        keys.set(key, styles.length);
        styles.push(value);
      }
      style = keys.get(key);
    }
    const box = node.absoluteBoundingBox
      ? [
          node.absoluteBoundingBox.x - origin.x,
          node.absoluteBoundingBox.y - origin.y,
          node.absoluteBoundingBox.width,
          node.absoluteBoundingBox.height,
        ]
      : null;
    const entry = {
      id: node.id,
      parent,
      visible,
      box,
      style,
      text: node.characters ?? null,
      name: node.name,
    };
    if (node.style?.textCase && node.style.textCase !== "ORIGINAL")
      entry.textCase = node.style.textCase;
    if (node.segments) entry.segments = node.segments;
    if (node.componentId) entry.component = node.componentId;
    if (vectors[node.id]) entry.vector = vectors[node.id];
    nodes.push(entry);
    if (visible) for (const child of node.children ?? []) visit(child, node.id);
  })(document, null);
  return { id: document.id, styles, nodes };
}

// The checker's reference: Figma ids, names, boxes, visibility and font requirements.
function referenceDocument(node) {
  const result = { id: node.id, name: node.name, type: node.type };
  if (node.visible === false) {
    result.visible = false;
    return result;
  }
  if (node.absoluteBoundingBox) result.absoluteBoundingBox = node.absoluteBoundingBox;
  for (const key of [
    "style",
    "fills",
    "strokes",
    "strokeWeight",
    "effects",
    "layoutMode",
    "blendMode",
    "opacity",
    "isMask",
    "strokeTopWeight",
    "strokeBottomWeight",
    "strokeLeftWeight",
    "strokeRightWeight",
    "characters",
    "segments",
    "characterStyleOverrides",
    "styleOverrideTable",
  ]) {
    if (node[key] !== undefined) result[key] = node[key];
  }
  copyStrokeDashes(node, result);
  if (node.children) result.children = node.children.map(referenceDocument);
  return result;
}

await mkdir(path.join(root, "app/figma-layouts/data"), { recursive: true });
await mkdir(path.join(root, "public/figma-assets"), { recursive: true });
await mkdir(referenceDir, { recursive: true });
const written = [];
async function writeLayouts(frames, route, mode, slug) {
  const raw = {};
  for (const frame of frames) {
    const file = path.join(rawDir, `${frame.node.replace(":", "-")}.raw.json`);
    if (await exists(file)) raw[frame.width] = JSON.parse(await readFile(file, "utf8"));
  }
  if (Object.keys(raw).length !== 3) return false;
  const layouts = {};
  for (const frame of frames) {
    const { document, exportedAt } = raw[frame.width];
    layouts[devices[frame.width]] = layoutFor(document);
    for (const node of layouts[devices[frame.width]].nodes)
      if (node.vector) {
        const target = path.join(root, "public/figma-assets", `${node.vector[0]}.svg`);
        if (!(await exists(target)))
          await copyFile(path.join(rawDir, "svg", `${node.vector[0]}.svg`), target);
      }
    const reference = referenceDocument(document);
    const metadata = {
      file: frame.file,
      document: reference,
      provenance: "connected-figma-export",
      sessionId,
      exportedAt,
      geometrySha256: createHash("sha256").update(JSON.stringify(reference)).digest("hex"),
    };
    const base = `${frame.file}-${frame.node.replace(":", "-")}`;
    const png = path.join(referenceDir, `${base}.png`);
    if (await exists(png))
      metadata.pngSha256 = createHash("sha256")
        .update(await readFile(png))
        .digest("hex");
    await writeFile(path.join(referenceDir, `${base}.json`), JSON.stringify(metadata));
  }
  await writeFile(
    path.join(root, "app/figma-layouts/data", `${slug}.json`),
    JSON.stringify({ route, mode, ...layouts }),
  );
  written.push(`${route} → app/figma-layouts/data/${slug}.json`);
  return true;
}
for (const [name, page] of Object.entries(map.pages)) {
  if (page.route === "/" || (only.length && !only.includes(page.route) && !only.includes(name)))
    continue;
  const slug = slugForRoute(page.route);
  if (!(await writeLayouts(page.frames, page.route, page.colorScheme ?? null, slug)) && only.length)
    console.error(`${page.route}: missing exports`);
  // Interaction states (e.g. H5P learner.quizPassed) each have their own approved frames.
  for (const state of page.h5pStates ?? [])
    if (JSON.stringify(state.frames) !== JSON.stringify(page.frames))
      if (
        !(await writeLayouts(
          state.frames,
          page.route,
          page.colorScheme ?? null,
          `${slug}--${state.state.replace(/\W+/g, "-")}`,
        ))
      )
        console.error(`${page.route} ${state.state}: missing exports`);
}
console.log(written.join("\n"));
