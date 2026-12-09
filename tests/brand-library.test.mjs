import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./helpers/studios-fixture.mjs";
import React from "react";

const tile = (id, title) => ({
  id,
  href: `/watch/films/${id}`,
  image: `/media/${id}.webp`,
  title,
});
const channel = { slug: "pof-usa", name: "POF USA", channelPath: "/brands/pof-usa" };
const films = [
  tile("f1", "Rebel 5.56 overview"),
  tile("f2", "Cleaning the Renegade"),
  tile("f3", "Range day"),
  tile("f4", "Rebel suppressor fit"),
  tile("f5", "Factory tour"),
];

async function libraryPage(data) {
  const pageHead = await load("app/ui/page-head.tsx", {
    React,
    Link: ({ children, prefetch: _prefetch, ...props }) =>
      React.createElement("a", props, children),
  });
  const videoBadge = await load("app/channels/video-badge.tsx", {
    React,
    ...(await load("lib/domain/brand-presentation.ts")),
  });
  return load("app/brands/[slug]/library/page.tsx", {
    React,
    ...pageHead,
    ...videoBadge,
    brandDisplayName: (channel) => channel.name,
    getVerifiedBrandChannel: async () => data.channel,
    getBrandLibraryMedia: async () => data.presentation,
    notFound: () => {
      throw new Error("notFound");
    },
  });
}
async function render(presentation, q) {
  const page = await libraryPage({ channel, presentation });
  const element = await page.default({
    params: Promise.resolve({ slug: "pof-usa" }),
    searchParams: Promise.resolve(q ? { q } : {}),
  });
  return renderToStaticMarkup(element);
}

test("the library names the brand and searches its films", async () => {
  const html = await render({ films, stories: [] }, "rebel");
  assert.match(html, /<h1[^>]*>POF USA<\/h1>/);
  assert.match(html, /<form[^>]*action="\/brands\/pof-usa\/library" method="get"/);
  assert.match(html, /<input[^>]*name="q" value="rebel"/);
  assert.match(html, /href="\/brands\/pof-usa">POF USA</);
  assert.doesNotMatch(html, /figma/i);
});

test("a search lists only the matching films, and every Story", async () => {
  const stories = [tile("s1", "Range story")];
  const html = await render({ films, stories }, "rebel");
  const titles = [...html.matchAll(/<h3>([^<]+)<\/h3>/g)].map((match) => match[1]);
  assert.deepEqual(titles, ["Rebel 5.56 overview", "Rebel suppressor fit", "Range story"]);
  const all = await render({ films, stories });
  assert.equal([...all.matchAll(/<h3>/g)].length, films.length + 1);
});

test("empty lists say so, with no placeholder sizes", async () => {
  const html = await render({ films: [], stories: [] });
  assert.match(html, /POF USA has no films yet\./);
  assert.match(html, /POF USA has no Stories yet\./);
  assert.doesNotMatch(html, /16:9|9:16|1920|placecard/);
  assert.match(await render({ films, stories: [] }, "absent"), /No films from POF USA match/);
});

test("the library is scoped to an approved brand and keeps its canonical address", async () => {
  const props = {
    params: Promise.resolve({ slug: "pof-usa" }),
    searchParams: Promise.resolve({}),
  };
  const page = await libraryPage({ channel, presentation: { films: [], stories: [] } });
  assert.equal(
    (await page.generateMetadata(props)).alternates.canonical,
    "/brands/pof-usa/library",
  );
  const missing = await libraryPage({ channel: null });
  await assert.rejects(() => missing.default(props), /notFound/);
  assert.deepEqual(await missing.generateMetadata(props), {});
});

test("only the first matching film poster loads eagerly", async () => {
  for (const query of ["rebel", "factory", "absent"]) {
    const html = await render({ films, stories: [] }, query);
    const expected = films.filter((f) => f.title.toLowerCase().includes(query))[0]?.image;
    const eager = [...html.matchAll(/<img[^>]*loading="eager"[^>]*>/g)].map((m) => m[0]);
    assert.equal(eager.length, expected ? 1 : 0, query);
    if (expected) assert.ok(eager[0].includes(expected));
  }
});

test("still candidates preserve the library card resolution at phone and desktop densities", async () => {
  const { brandStillSet } = await load("lib/domain/brand-presentation.ts");
  const srcSet = brandStillSet("example", "film", "v1");
  for (const width of [384, 608, 768, 1024]) {
    assert.ok(srcSet.includes(`width=${width} ${width}w`));
  }
});
