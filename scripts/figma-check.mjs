import { readFile, writeFile, mkdir, mkdtemp, rm, readdir, access } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { flattenNodes, compareGeometry, validatePage, frameViewport } from "./figma-check-core.mjs";
import { loadExportedReference } from "./figma-reference.mjs";

import { inspectText } from "./figma-browser-acceptance.mjs";
import {
  referenceRuns,
  compareText,
  compareRaster,
  mediaInteriors,
  replayInsideSlots,
  letterEdgeMask,
} from "./figma-acceptance.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const args = process.argv.slice(2);
const referenceIndex = args.indexOf("--references");
let referenceDirectory = referenceIndex < 0 ? null : args[referenceIndex + 1];
if (referenceIndex >= 0) args.splice(referenceIndex, 2);
const pageIndex = args.indexOf("--page");
const pageName = pageIndex >= 0 ? args[pageIndex + 1] : undefined;
const stateIndex = args.indexOf("--state");
const stateName = stateIndex >= 0 ? args[stateIndex + 1] : undefined;
if (stateIndex >= 0) args.splice(stateIndex, 2);
const statesIndex = args.indexOf("--states");
const allStates = statesIndex >= 0;
if (allStates) args.splice(statesIndex, 1);
const all = args.length === 1 && args[0] === "--all";
const output = path.join(root, "artifacts/figma-check");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
const report = {
  rules: {
    geometryGrid: "1/64px; round Figma values, exact actual equality",
    pixelThreshold: 0,
    letterEdgeOnly: true,
  },
  status: "BLOCKED",
  sourceSha: null,
  pages: [],
  errors: [],
  setup: {},
};
let browser, server, state;
let selected = [];
async function api(endpoint) {
  const response = await fetch(`https://api.figma.com/v1/${endpoint}`, {
    headers: { "X-Figma-Token": process.env.FIGMA_TOKEN },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Figma API returned ${response.status}`);
  return response.json();
}
async function startServer() {
  const log = await import("node:fs").then((fs) =>
    fs.openSync(path.join(output, "server.log"), "w"),
  );
  const config = path.join(root, "dist/server/wrangler.json");
  const settings = JSON.parse(await readFile(config, "utf8"));
  assert.equal(settings.d1_databases?.length, 1, "One local D1 binding required");
  assert.equal(
    settings.d1_databases[0].database_id,
    "00000000-0000-4000-8000-000000000000",
    "Generated local bindings required",
  );
  assert.deepEqual(settings.vars, {}, "Hosted variables must not enter the checker");
  const temporaryRoot =
    process.env.TNGO_FIGMA_TMPDIR ?? path.join(root, ".sites-runtime/figma-tmp");
  await mkdir(temporaryRoot, { recursive: true });
  state = await mkdtemp(path.join(temporaryRoot, "tngo-figma-"));
  const wrangler = path.join(root, "node_modules/wrangler/bin/wrangler.js");
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: path.join(state, "config"),
    WRANGLER_SEND_METRICS: "false",
    WRANGLER_LOG_PATH: path.join(output, "wrangler.log"),
  };
  delete env.FIGMA_TOKEN;
  // Initialise native D1 directly, with a process deadline, without loading a
  // second Wrangler CLI. Keep Wrangler's generated identity and storage path.
  const databaseStarted = performance.now();
  execFileSync(
    process.execPath,
    [
      path.join(root, "scripts/figma-local-d1.mjs"),
      path.join(state, "v3/d1"),
      settings.d1_databases[0].database_id,
      settings.compatibility_date,
    ],
    {
      cwd: root,
      env,
      stdio: ["ignore", log, log],
      timeout: 120000,
      killSignal: "SIGKILL",
    },
  );
  report.setup.databaseInitializationMs = Math.round(performance.now() - databaseStarted);
  const databaseDirectory = path.join(state, "v3/d1/miniflare-D1DatabaseObject");
  const candidates = [];
  for (const file of await readdir(databaseDirectory)) {
    if (!file.endsWith(".sqlite")) continue;
    const candidate = new DatabaseSync(path.join(databaseDirectory, file), { readOnly: true });
    try {
      if (
        candidate
          .prepare("SELECT name FROM sqlite_master WHERE name='figma_check_local_identity'")
          .get()
      )
        candidates.push(file);
    } finally {
      candidate.close();
    }
  }
  assert.equal(candidates.length, 1, "One disposable local DB required");
  const db = new DatabaseSync(path.join(databaseDirectory, candidates[0]));
  try {
    db.exec("DROP TABLE figma_check_local_identity; PRAGMA foreign_keys=ON");
    for (const file of (await readdir(path.join(root, "drizzle")))
      .filter((file) => /^\d.*\.sql$/.test(file))
      .sort()) {
      db.exec(await readFile(path.join(root, "drizzle", file), "utf8"));
      if (file.startsWith("0000_"))
        db.prepare("INSERT INTO organizations (id,slug,name,kind) VALUES (?,?,?,?)").run(
          "org_tngo",
          "tngo",
          "TNGO",
          "platform",
        );
    }
    // Checker fixtures (docs/figma/fixtures) give parameterised and signed-in pages the records
    // their approved frames show. They enter only this disposable database.
    for (const fixture of new Set(selected.map(([, page]) => page.fixture).filter(Boolean))) {
      assert.match(
        fixture,
        /^docs\/figma\/fixtures\/[\w-]+\.sql$/,
        "Fixtures live in docs/figma/fixtures",
      );
      db.exec(await readFile(path.join(root, fixture), "utf8"));
    }
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db.close();
  }
  const serverStarted = performance.now();
  server = spawn(
    process.execPath,
    [
      wrangler,
      "dev",
      "--local",
      "--config",
      config,
      "--persist-to",
      state,
      "--ip",
      "127.0.0.1",
      "--port",
      "4173",
    ],
    {
      cwd: root,
      env,
      stdio: ["ignore", log, log],
      detached: true,
    },
  );
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null) throw new Error("Built server exited; see server.log");
    try {
      await fetch("http://127.0.0.1:4173", { signal: AbortSignal.timeout(1000) });
      report.setup.serverStartupMs = Math.round(performance.now() - serverStarted);
      return;
    } catch {
      /* wait for startup */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Built server did not become ready");
}
try {
  report.sourceSha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (!all && (args.length !== 2 || pageIndex !== 0 || !pageName))
    throw new Error(
      "Usage: npm run figma:check -- --page <page> [--state <state> | --states] (or --all)",
    );
  const map = JSON.parse(await readFile("docs/figma/page-map.json", "utf8"));
  const entries = Object.entries(map.pages ?? {});
  if (all) {
    async function routes(directory) {
      const result = [];
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const target = path.join(directory, entry.name);
        if (entry.isDirectory()) result.push(...(await routes(target)));
        else if (/^page\.(tsx|ts|jsx|js)$/.test(entry.name))
          result.push(path.relative(root, target));
      }
      return result;
    }
    const sources = new Set(entries.map(([, page]) => page.source));
    const missing = (await routes(path.join(root, "app"))).filter((source) => !sources.has(source));
    if (missing.length) throw new Error(`Routes missing from PAGE-MAP: ${missing.join(", ")}`);
  }
  selected = all
    ? entries
    : entries.filter(([name, page]) => name === pageName || page.route === pageName);
  if (!selected.length)
    throw new Error("No approved page mapping found in docs/figma/page-map.json");
  for (const [name, page] of selected) {
    try {
      validatePage(page);
    } catch (error) {
      const message = `${name}: ${error.message}`;
      report.errors.push(message);
      for (const frame of page.frames?.length ? page.frames : [null])
        report.pages.push({
          page: name,
          route: page.route,
          frame,
          status: "BLOCKED",
          error: message,
          differences: null,
          pixels: null,
        });
    }
  }
  if (referenceIndex >= 0 && !referenceDirectory)
    throw new Error("--references requires an export directory");
  if (!referenceDirectory && !process.env.FIGMA_TOKEN) {
    const connectedExports = path.join(root, ".sites-runtime/figma-references");
    try {
      await access(connectedExports);
      referenceDirectory = connectedExports;
    } catch {
      /* require explicit authenticated references below */
    }
  }
  if (!referenceDirectory && !process.env.FIGMA_TOKEN)
    throw new Error(
      "FIGMA_TOKEN or --references <connected-export-directory> is required; no visual judgment was made",
    );
  const [{ chromium }, { PNG }] = await Promise.all([import("playwright"), import("pngjs")]);
  await startServer();
  let executablePath = process.env.TNGO_CHROMIUM_PATH;
  if (!executablePath) {
    for (const candidate of [
      chromium.executablePath(),
      "/opt/google/chrome/chrome",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
    ]) {
      try {
        await access(candidate);
        executablePath = candidate;
        break;
      } catch {
        /* try an installed browser */
      }
    }
  }
  if (!executablePath)
    throw new Error(
      "Chromium is unavailable; install the locked Playwright browser or set TNGO_CHROMIUM_PATH",
    );
  browser = await chromium.launch({ executablePath });
  report.browser = { executablePath, version: browser.version() };
  let failures = report.pages.length;
  for (const [name, mapping] of selected) {
    if (report.pages.some((result) => result.page === name && result.status === "BLOCKED"))
      continue;
    // The route's own frames, then (with --state/--states/--all) each approved interaction state,
    // reached from its checkPath by the steps PAGE-MAP records for it.
    const runs = stateName
      ? []
      : [
          {
            state: null,
            frames: mapping.frames,
            target: mapping.checkPath ?? mapping.route,
            steps: [],
          },
        ];
    for (const entry of mapping.h5pStates ?? []) {
      if (stateName ? entry.state !== stateName : !(allStates || all)) continue;
      if (JSON.stringify(entry.frames) === JSON.stringify(mapping.frames) && !stateName) continue;
      runs.push({
        state: entry.state,
        frames: entry.frames,
        target: entry.checkPath ?? mapping.checkPath ?? mapping.route,
        steps: entry.steps ?? [],
      });
    }
    if (stateName && !runs.length) throw new Error(`No state ${stateName} for ${name}`);
    for (const run of runs)
      for (const frame of run.frames) {
        const directory = path.join(
          output,
          name.replace(/[^a-zA-Z0-9_-]/g, "_"),
          ...(run.state ? [run.state] : []),
          String(frame.width),
        );
        await mkdir(directory, { recursive: true });
        let reference;
        if (referenceDirectory) reference = await loadExportedReference(referenceDirectory, frame);
        else {
          const nodesResponse = await api(
            `files/${frame.file}/nodes?ids=${encodeURIComponent(frame.node)}`,
          );
          if (!nodesResponse.version) throw new Error("Figma did not return a file version");
          const imageResponse = await api(
            `images/${frame.file}?ids=${encodeURIComponent(frame.node)}&format=png&scale=1&version=${encodeURIComponent(nodesResponse.version)}`,
          );
          const imageUrl = imageResponse.images?.[frame.node];
          if (!imageUrl) throw new Error(`Frame ${frame.node} could not be exported`);
          const response = await fetch(imageUrl, { signal: AbortSignal.timeout(60000) });
          if (!response.ok) throw new Error(`Frame PNG download returned ${response.status}`);
          reference = {
            document: nodesResponse.nodes?.[frame.node]?.document,
            png: Buffer.from(await response.arrayBuffer()),
            version: nodesResponse.version,
            reference: { mode: "figma-api", version: nodesResponse.version },
          };
        }
        const document = reference.document;
        if (!document?.absoluteBoundingBox)
          throw new Error(`Frame ${frame.node} is missing geometry`);
        const bounds = document.absoluteBoundingBox;
        const viewport = frameViewport(bounds, frame.width);
        const expectedBuffer = reference.png;
        await writeFile(path.join(directory, "expected.png"), expectedBuffer);
        const fonts = [];
        function collectFonts(node) {
          if (node.visible === false) return;
          for (const style of [node.style, ...Object.values(node.styleOverrideTable ?? {})]) {
            if (style?.fontFamily)
              fonts.push({
                family: style.fontFamily,
                size: style.fontSize ?? 16,
                weight: style.fontWeight ?? 400,
              });
          }
          for (const child of node.children ?? []) collectFonts(child);
        }
        collectFonts(document);
        const typography = {};
        const mediaSlots = new Map();
        function collectText(node) {
          if (node.visible === false) return;
          if (!node.type && !node.style)
            throw Error(`Re-export node types and typography for ${frame.node}`);
          // Only a media slot designated in the reference can exempt painted content.
          if (
            node.absoluteBoundingBox &&
            (/^(Media|Media slot|Placeholder|Mark slot|App screen|1 · Hero)( ·|$)/.test(
              node.name,
            ) ||
              node.children?.some((child) => ["Size label", "Slot type"].includes(child.name)))
          ) {
            const protectedIds = [];
            function protect(child) {
              if (
                child.visible === false ||
                ["Size label", "Slot type"].includes(child.name) ||
                /^\d+:\d+(?: ·|$)/.test(child.name)
              )
                return;
              if (child.absoluteBoundingBox) protectedIds.push(child.id);
              else for (const item of child.children ?? []) protect(item);
            }
            for (const child of node.children ?? []) protect(child);
            mediaSlots.set(node.id, {
              protectedIds,
              stroke: Math.max(
                node.strokeWeight ?? 0,
                node.strokeTopWeight ?? 0,
                node.strokeBottomWeight ?? 0,
                node.strokeLeftWeight ?? 0,
                node.strokeRightWeight ?? 0,
              ),
            });
          }
          if (node.type === "TEXT" || node.style?.fontFamily)
            typography[node.id] = referenceRuns(node);
          for (const child of node.children ?? []) collectText(child);
        }
        collectText(document);
        const nodes = flattenNodes(document);
        await writeFile(path.join(directory, "nodes.json"), JSON.stringify(nodes, null, 2));
        // Signed-in pages use the local trusted-ingress identity (lib/server/request.ts); hosted
        // Clerk sessions never apply to this disposable server.
        const identity = mapping.identity
          ? {
              "oai-authenticated-user-email": mapping.identity.email,
              "oai-authenticated-user-id": mapping.identity.id,
            }
          : undefined;
        const context = await browser.newContext({
          viewport,
          deviceScaleFactor: 1,
          reducedMotion: "reduce",
          colorScheme: mapping.colorScheme ?? "light",
          locale: "en-ZA",
          timezoneId: "Africa/Johannesburg",
          serviceWorkers: "block",
          extraHTTPHeaders: identity,
        });
        try {
          const page = await context.newPage();
          const target = run.target;
          const navigation = await page.goto(`http://127.0.0.1:4173${target}`, {
            waitUntil: "networkidle",
          });
          // A mapping may declare the status its frame is served with (e.g. a 404 page drawn from a frame).
          if (
            !(
              navigation?.ok() ||
              (mapping.expectStatus && navigation?.status() === mapping.expectStatus)
            ) ||
            new URL(page.url()).pathname !== new URL(target, "http://localhost").pathname
          )
            throw new Error(`Page ${name} failed or redirected`);
          // Exercise the ordinary entry journey before comparing the destination
          // frame. Do not inject storage or hide the gate with checker-only CSS.
          const ageButton = page.getByRole("button", { name: /^I am 18 or older/ });
          let ageConfirmation = "not-present";
          if (await ageButton.isVisible()) {
            await ageButton.click();
            await ageButton.waitFor({ state: "hidden" });
            ageConfirmation = "accepted-via-ui";
          }
          for (const step of run.steps) {
            // A player or editor state is the message its embedded document sends the host page.
            if (step.message) {
              const handle = await page.waitForSelector(step.frame, { state: "attached" });
              const child = await handle.contentFrame();
              if (!child) throw new Error(`Player ${step.frame} has no document`);
              await child.waitForLoadState("load");
              assert.match(
                step.message.type ?? "",
                /^tngo-lesson-(state|editor-state)$/,
                "Checker steps send only lesson state messages",
              );
              await child.evaluate(
                (message) => parent.postMessage(message, location.origin),
                step.message,
              );
            } else if (step.click)
              await page
                .getByRole(step.click.role ?? "button", { name: step.click.name, exact: true })
                .first()
                .click();
            else throw new Error(`Unknown checker step ${JSON.stringify(step)}`);
          }
          try {
            await page
              .locator(`[data-figma-node="${frame.node}"]`)
              .waitFor({ state: "attached", timeout: 30000 });
          } catch (error) {
            // Keep what the page showed instead of the frame, for diagnosis.
            await writeFile(path.join(directory, "blocked.html"), await page.content()).catch(
              () => {},
            );
            await page
              .screenshot({ path: path.join(directory, "blocked.png"), fullPage: true })
              .catch(() => {});
            throw error;
          }
          await page.waitForLoadState("networkidle");
          // A hydrated dialog can close before React attaches its deferred frame sections.
          // Persistent omissions still reach the ordinary geometry comparison and fail.
          const settled = await page.evaluate(
            async (ids) => {
              const ready = () => {
                const present = new Set(
                  Array.from(document.querySelectorAll("[data-figma-node]"), (el) =>
                    el.getAttribute("data-figma-node"),
                  ),
                );
                return ids.every((id) => present.has(id));
              };
              if (ready()) return true;
              return new Promise((resolve) => {
                const observer = new MutationObserver(() => {
                  if (ready()) finish(true);
                });
                const timer = setTimeout(() => finish(false), 4000);
                function finish(value) {
                  observer.disconnect();
                  clearTimeout(timer);
                  resolve(value);
                }
                observer.observe(document.documentElement, {
                  childList: true,
                  subtree: true,
                  attributes: true,
                  attributeFilter: ["data-figma-node"],
                });
              });
            },
            nodes.map((n) => n.id),
          );
          const fontResult = await page.evaluate(async (requirements) => {
            await document.fonts.ready;
            const images = Array.from(document.images).filter(
              (image) => image.getClientRects().length,
            );
            const scroll = [scrollX, scrollY];
            try {
              for (const image of images.filter(
                (image) => image.loading === "lazy" && !image.complete,
              )) {
                image.scrollIntoView({ block: "center", behavior: "instant" });
                await new Promise((resolve) =>
                  requestAnimationFrame(() => requestAnimationFrame(resolve)),
                );
              }
              await Promise.all(
                images.map((image) =>
                  Promise.race([
                    image.decode(),
                    new Promise((_, reject) =>
                      setTimeout(() => reject(Error("Image decode timeout")), 30000),
                    ),
                  ]),
                ),
              );
            } finally {
              scrollTo({ left: scroll[0], top: scroll[1], behavior: "instant" });
            }
            for (const font of requirements) {
              const descriptor = `${font.weight} ${font.size}px ${JSON.stringify(font.family)}`;
              const loaded = await document.fonts.load(descriptor);
              if (!loaded.length || !document.fonts.check(descriptor))
                throw new Error(`Figma font unavailable: ${font.family} ${font.weight}`);
            }
            const fonts = Array.from(document.fonts).map((font) => ({
              family: font.family,
              status: font.status,
            }));
            return {
              fonts,
              jakarta:
                document.fonts.check('16px "Plus Jakarta Sans"') &&
                fonts.some(
                  (font) =>
                    font.family.replaceAll('"', "").replaceAll("'", "") === "Plus Jakarta Sans" &&
                    font.status === "loaded",
                ),
            };
          }, fonts);
          if (!fontResult.jakarta || fontResult.fonts.some((font) => font.status === "error"))
            throw new Error(`Page ${name} has missing fonts`);
          const actual = await page.locator("[data-figma-node]").evaluateAll((elements) =>
            elements.map((element) => {
              const box = element.getBoundingClientRect();
              return {
                id: element.getAttribute("data-figma-node"),
                x: box.x + scrollX,
                y: box.y + scrollY,
                width: box.width,
                height: box.height,
              };
            }),
          );
          const differences = compareGeometry(nodes, actual);
          if (process.env.TNGO_FIGMA_DEBUG)
            for (const difference of differences.slice(0, 3))
              console.log(
                "DEBUG",
                difference.node,
                await page.evaluate((id) => {
                  const el = document.querySelector(`[data-figma-node="${CSS.escape(id)}"]`);
                  return el
                    ? {
                        style: el.getAttribute("style")?.slice(0, 300),
                        data: el.dataset.figmaHeight,
                      }
                    : null;
                }, difference.node),
              );
          const sectionLayout = await page
            .locator("main.edHome > section")
            .evaluateAll((elements) =>
              elements.map((element) => {
                const box = element.getBoundingClientRect();
                return {
                  id: element.id,
                  className: element.className,
                  x: box.x + scrollX,
                  y: box.y + scrollY,
                  width: box.width,
                  height: box.height,
                };
              }),
            );
          const capture = (style) =>
            page.screenshot({ fullPage: true, animations: "disabled", caret: "hide", style });
          const actualBuffer = await capture();
          await writeFile(path.join(directory, "actual.png"), actualBuffer);
          const observed = await page
            .locator("[data-figma-node]")
            .evaluateAll(inspectText, typography);
          for (const { id, runs, bound } of observed)
            differences.push(...compareText(id, typography[id], runs, bound));
          const expected = PNG.sync.read(expectedBuffer);
          const boundIds = new Set(observed.filter((item) => item.bound).map((item) => item.id));
          const original = PNG.sync.read(actualBuffer);
          const built = boundIds.size
            ? replayInsideSlots(
                original,
                PNG.sync.read(await capture()),
                nodes.filter((n) => boundIds.has(n.id)).map((n) => n.expected),
              )
            : original;
          const probeInk = async (color) =>
            PNG.sync.read(
              await capture(
                `[data-check-letter-ink], [data-check-letter-ink] * {-webkit-text-fill-color:${color}!important}
             [data-check-letter-ink] text {fill:${color}!important}`,
              ),
            );
          const noInk = await probeInk("transparent");
          const inkBlack = await probeInk("black");
          const inkWhite = await probeInk("white");
          const mediaIds = await page
            .locator('img[data-figma-bound-media="true"]')
            .evaluateAll((images) =>
              images.map((image) => image.closest("[data-figma-node]")?.dataset.figmaNode),
            );
          const slots = nodes
            .filter((n) => mediaIds.includes(n.id) && mediaSlots.has(n.id))
            .map((n) => {
              const { stroke, protectedIds } = mediaSlots.get(n.id);
              return {
                box: n.expected,
                stroke,
                protectedBoxes: nodes
                  .filter((child) => protectedIds.includes(child.id))
                  .map((child) => child.expected),
              };
            });
          const probeMedia = async (white) =>
            PNG.sync.read(
              await capture(
                `img[data-figma-bound-media="true"] {background-color:white!important;filter:brightness(0) ${white ? "invert(1)" : ""}!important}`,
              ),
            );
          const black = slots.length ? await probeMedia(false) : null;
          const white = slots.length ? await probeMedia(true) : null;
          const width = Math.max(expected.width, built.width),
            height = Math.max(expected.height, built.height);
          function pad(source) {
            const result = new PNG({ width, height });
            for (let y = 0; y < source.height; y++)
              source.data.copy(
                result.data,
                y * width * 4,
                y * source.width * 4,
                (y + 1) * source.width * 4,
              );
            return result;
          }
          const diff = new PNG({ width, height });
          const design = pad(expected).data,
            rendered = pad(built).data;
          const background = pad(noInk).data;
          const letters = nodes.flatMap((n) =>
            [...new Set(typography[n.id]?.map((r) => r.color))].map((color) => ({
              box: n.expected,
              color,
            })),
          );
          const pixels = compareRaster({
            letterEdges: letterEdgeMask(width, height, design, rendered, background, letters, {
              black: pad(inkBlack).data,
              white: pad(inkWhite).data,
            }),
            expected: design,
            actual: rendered,
            mediaInterior: slots.length && mediaInteriors(width, height, slots),
            mediaBlack: black && pad(black).data,
            mediaWhite: white && pad(white).data,
            diff: diff.data,
          });
          const dimensionsDiffer =
            expected.width !== built.width ||
            expected.height !== built.height ||
            expected.width !== viewport.width ||
            expected.height !== viewport.height;
          await writeFile(path.join(directory, "diff.png"), PNG.sync.write(diff));
          const result = {
            figmaVersion: reference.version,
            reference: reference.reference,
            page: name,
            route: mapping.route,
            state: run.state,
            frame,
            ageConfirmation,
            frameNodesSettled: settled,
            differences,
            pixels,
            dimensionsDiffer,
            expectedSize: [expected.width, expected.height],
            actualSize: [built.width, built.height],
            sectionLayout,
            fonts: fontResult.fonts,
            artifacts: path.relative(root, directory),
          };
          report.pages.push(result);
          await writeFile(path.join(directory, "report.json"), JSON.stringify(result, null, 2));
          console.log(
            `${name}${run.state ? " " + run.state : ""} ${frame.width}: ${differences.length} node differences, ${pixels} pixel differences${dimensionsDiffer ? ", dimensions differ" : ""}`,
          );
          for (const difference of differences)
            console.log(`${difference.node} · ${difference.reason}`);
          if (differences.length || pixels || dimensionsDiffer) failures++;
        } finally {
          await context.close();
        }
      }
  }
  report.status = failures ? "FAILED FIGMA CHECK" : "PASS";
  process.exitCode = failures ? 1 : 0;
} catch (error) {
  report.errors.push(error.message);
  // A setup failure is a result for every requested frame, never an empty
  // report that could be mistaken for successful visual acceptance.
  for (const [name, mapping] of selected) {
    for (const frame of mapping.frames?.length ? mapping.frames : [null]) {
      if (
        !report.pages.some((result) => result.page === name && result.frame?.node === frame?.node)
      ) {
        report.pages.push({
          page: name,
          route: mapping.route,
          frame,
          status: "BLOCKED",
          error: error.message,
          differences: null,
          pixels: null,
        });
      }
    }
  }
  console.error(`FIGMA CHECK BLOCKED: ${error.message}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server?.pid) {
    const stopped = new Promise((resolve) => server.once("exit", resolve));
    try {
      process.kill(-server.pid, "SIGTERM");
    } catch {
      /* already stopped */
    }
    await Promise.race([stopped, new Promise((resolve) => setTimeout(resolve, 3000))]);
  }
  if (state) await rm(state, { recursive: true, force: true });
  await writeFile(path.join(output, "report.json"), JSON.stringify(report, null, 2));
}
