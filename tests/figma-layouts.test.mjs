// Pages rendered from approved Figma frame data must use the frames mapped in PAGE-MAP.
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import test from 'node:test';

const slug = route => route.slice(1).replace(/\[\[\.\.\.(\w+)\]\]/g, '_$1').replace(/\[(\w+)\]/g, '_$1').replaceAll('/', '--');

test('every exact route renders the three approved frames from PAGE-MAP', async () => {
  const map = JSON.parse(await readFile('docs/figma/page-map.json', 'utf8'));
  const source = await readFile('app/figma-layouts/exact-routes.ts', 'utf8');
  const routes = [...source.matchAll(/"(\/[^"]*)"/g)].map(match => match[1]);
  assert.ok(routes.length > 0);
  for (const route of routes) {
    const page = Object.values(map.pages).find(entry => entry.route === route);
    assert.ok(page, `${route} is mapped`);
    const data = JSON.parse(await readFile(`app/figma-layouts/data/${slug(route)}.json`, 'utf8'));
    assert.equal(data.route, route);
    for (const [width, device] of [[390, 'phone'], [1440, 'desktop'], [1920, 'tv']]) {
      const frame = page.frames.find(item => item.width === width);
      assert.equal(data[device].id, frame.node, `${route} ${device} frame`);
      assert.equal(data[device].nodes[0].box[2], width);
      const ids = new Set();
      for (const node of data[device].nodes) {
        assert.ok(!ids.has(node.id), `${node.id} unique`);
        ids.add(node.id);
        if (node.vector) await access(`public/figma-assets/${node.vector[0]}.svg`);
      }
    }
  }
});

test('the shared page frame steps aside for exact routes so node ids stay unique', async () => {
  const frame = await readFile('app/figma-page-frame.tsx', 'utf8');
  assert.match(frame, /if \(!frame \|\| exactRoutes\.has\(frame\.route\) \|\| exactRoutes\.has\(pathname \?\? ""\)\) return children;/);
});
