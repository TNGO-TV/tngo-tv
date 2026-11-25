import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { load } from './helpers/studios-fixture.mjs';

const bind = await load('app/figma-layouts/bind.ts');
const { newsBindings } = await load('app/news/news-exact-bindings.ts', bind);
const layouts = JSON.parse(await readFile(new URL('../app/figma-layouts/data/news.json', import.meta.url), 'utf8'));
const story = slug => ({ slug, headline: `Published ${slug}`, date: '2026-10-12', href: `/news/${slug}`, image: `/news/${slug}.webp`, alt: slug, series: 'monday-muse' });

test('a published lead story binds on every News frame (the phone frame has no Feature group)', () => {
  const feed = { lead: story('lead'), side: [story('side-0'), story('side-1')], categories: { sport: [story('sport-0')], 'brand-spotlight': [], 'industry-watch': [] } };
  const bindings = newsBindings(layouts, feed, []);
  for (const device of ['phone', 'desktop', 'tv']) {
    const values = Object.values(bindings[device]);
    for (const slug of ['lead', 'side-0', 'side-1', 'sport-0']) assert.ok(values.some(value => value.href === `/news/${slug}`), `${device}: ${slug}`);
  }
  assert.doesNotThrow(() => newsBindings(layouts, { lead: null, side: [], categories: {} }, []));
});
