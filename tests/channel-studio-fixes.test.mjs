import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test("CS1 & CS10: StudioFrame keys active tool panel by tabs.area and shows channelName in header", () => {
  const frame = read("app/brand-studio/studio-frame.tsx");
  const app = read("app/brand-studio/studio-app.tsx");

  assert.match(frame, /<section\s+key=\{tabs\.area\}/);
  assert.match(frame, /channelName\s*\?\s*`TNGO Studio · \$\{channelName\}`/);
  assert.match(app, /switch\s*\(tabs\.area\)/);
  assert.match(app, /channelName=\{channelName\}/);
});

test("CS3: Channel Studio library tiles fall back to authenticated Mux thumbnail route", () => {
  const app = read("app/brand-studio/studio-app.tsx");
  const route = read("app/api/brand-studio/channels/[slug]/media/[mediaId]/thumbnail/route.ts");

  assert.match(
    app,
    /\/api\/brand-studio\/channels\/\$\{encodeURIComponent\(slug\)\}\/media\/\$\{encodeURIComponent\(record\.id\)\}\/thumbnail/,
  );
  assert.match(route, /requireBrandChannel/);
  assert.match(route, /signMuxPlaybackToken/);
});

test("CS4: Zero Cloudflare Stream UI wording remains in app/ or lib/", () => {
  const forbidden = [
    /Cloudflare is preparing/i,
    /Cloudflare could not prepare/i,
    /privately in Stream/i,
    /exact Stream asset/i,
    /Cloudflare Stream/i,
    /Cloudflare fans out/i,
    /Private Stream queue/i,
    /Refresh Stream status/i,
  ];
  const files = [...walkFiles(path.join(root, "app")), ...walkFiles(path.join(root, "lib"))];
  const hits = [];
  for (const file of files) {
    const rel = path.relative(root, file);
    if (rel === "app/api/webhooks/cloudflare-stream/route.ts") continue;
    const text = fs.readFileSync(file, "utf8");
    for (const pattern of forbidden) {
      if (pattern.test(text)) hits.push(`${rel}: matched ${pattern}`);
    }
  }
  assert.deepEqual(hits, [], `Forbidden Cloudflare Stream wording found:\n${hits.join("\n")}`);
});

test("CS6: Manage media labels Flare descriptions as Photo description and hides Label on films", () => {
  const src = read("app/brand-studio/media-management.tsx");
  assert.match(src, /kind === "flare" &&/);
  assert.match(src, /Photo description/);
  assert.doesNotMatch(src, /<label>\s*Label\b/);
});
