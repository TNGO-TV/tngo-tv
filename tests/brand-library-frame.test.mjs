import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./helpers/studios-fixture.mjs";
import { brandLibraryPage } from "./support/figma-layout-fixture.mjs";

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

async function render(presentation, q) {
  const { page } = await brandLibraryPage({ channel, presentation });
  const element = await page.default({
    params: Promise.resolve({ slug: "pof-usa" }),
    searchParams: Promise.resolve(q ? { q } : {}),
  });
  return { html: renderToStaticMarkup(element), bindings: element.props.bindings };
}

test("the library names the brand, searches films and links the footer", async () => {
  const { html } = await render({ films, stories: [], flares: [] }, "rebel");
  assert.match(html, /<h1[^>]*><span[^>]*>POF USA<\/span><\/h1>/);
  assert.match(
    html,
    /<form class="figmaBoundForm" role="search" action="\/brands\/pof-usa\/library" method="get"><input[^>]*name="q" value="rebel"/,
  );
  for (const [text, href] of [
    ["TNGO TV", "/"],
    ["Legal", "/legal"],
    ["Your account", "/account"],
  ])
    assert.match(html, new RegExp(`href="${href}"[^>]*>${text}<`));
});

test("Video library lists the matching films, Films lists them all, in rows that wrap", async () => {
  for (const [device, tiles] of [
    ["phone", 1],
    ["desktop", 3],
    ["tv", 3],
  ]) {
    const { bindings } = await render({ films, stories: [], flares: [] }, "rebel");
    const lists = Object.values(bindings[device]).filter((binding) => binding.list);
    const titles = (list) =>
      list.list.map(
        (entry) =>
          Object.values(entry.bindings).find(
            (binding) => binding.text && !binding.text.includes("POF"),
          )?.text,
      );
    // Two matches fill the Video library tiles in place (phone shows one tile, so it lists both).
    if (tiles === 1) {
      assert.equal(lists.length, 2, device);
      assert.deepEqual(titles(lists[0]), ["Rebel 5.56 overview", "Rebel suppressor fit"]);
    } else assert.equal(lists.length, 1, device);
    const all = lists.at(-1);
    assert.deepEqual(all.listLayout, { direction: "wrap", grow: true }, device);
    assert.deepEqual(
      titles(all),
      films.map((film) => film.title),
      device,
    );
  }
});

test("empty panels keep the frame's placeholders", async () => {
  const { html, bindings } = await render({ films: [], stories: [], flares: [] });
  for (const device of ["phone", "desktop", "tv"])
    assert.equal(Object.values(bindings[device]).filter((binding) => binding.list).length, 0);
  assert.match(html, /data-placeholder-kind="film"/);
  assert.doesNotMatch(html, /\d{3,4}×\d{3,4}|>IMAGE<|▶ VIDEO/);
});

test("the library is scoped to an approved brand and keeps its canonical address", async () => {
  const props = {
    params: Promise.resolve({ slug: "pof-usa" }),
    searchParams: Promise.resolve({}),
  };
  const { page } = await brandLibraryPage({
    channel,
    presentation: { films: [], stories: [], flares: [] },
  });
  assert.equal(
    (await page.generateMetadata(props)).alternates.canonical,
    "/brands/pof-usa/library",
  );
  const missing = (await brandLibraryPage({ channel: null })).page;
  await assert.rejects(() => missing.default(props), /notFound/);
  assert.deepEqual(await missing.generateMetadata(props), {});
});

test("phone Film templates fit both panel insets with the full 16:9 poster", async () => {
  const { readFile } = await import("node:fs/promises");
  const { phone } = JSON.parse(
    await readFile(
      new URL("../app/figma-layouts/data/brands--_slug--library.json", import.meta.url),
    ),
  );
  for (const track of phone.nodes.filter((node) => node.name === "film placeholders")) {
    const panel = phone.nodes.find((node) => node.id === track.parent);
    const tile = phone.nodes.find((node) => node.parent === track.id && node.name === "Tile");
    const media = phone.nodes.find((node) => node.parent === tile.id && node.name === "Media");
    for (const node of [track, tile, media]) {
      assert.equal(node.box[0] - panel.box[0], 16);
      assert.equal(panel.box[0] + panel.box[2] - node.box[0] - node.box[2], 16);
    }
    assert.equal(media.box[2] * 9, media.box[3] * 16);
  }
});

test("only the first matching library poster loads eagerly in fixed and expanding rows", async () => {
  for (const query of ["rebel", "factory", "absent"]) {
    const { html, bindings } = await render({ films, stories: [], flares: [] }, query);
    const expected = films.filter((f) => f.title.toLowerCase().includes(query))[0]?.image;
    for (const device of ["phone", "desktop", "tv"]) {
      const all = Object.values(bindings[device]).flatMap((binding) => [
        binding,
        ...(binding.list ?? []).flatMap((row) => Object.values(row.bindings)),
      ]);
      assert.deepEqual(
        all.filter((b) => b.image?.eager).map((b) => b.image.src),
        expected ? [expected] : [],
        device,
      );
      for (const { image } of all) {
        if (image) assert.equal(image.fetchPriority, image.eager ? undefined : "low", device);
      }
    }
    const preloads = [...html.matchAll(/<link[^>]+rel="preload"[^>]+as="image"[^>]*>/g)]
      .map((match) => match[0])
      .filter((tag) => tag.includes("/media/"));
    assert.equal(preloads.length, expected ? 1 : 0);
    if (expected) assert.ok(preloads[0].includes(expected));
  }
});

test("still candidates preserve the library card resolution at phone and desktop densities", async () => {
  const { brandStillSet } = await load("lib/domain/brand-presentation.ts");
  const srcSet = brandStillSet("example", "film", "v1");
  for (const width of [384, 608, 768, 1024]) {
    assert.ok(srcSet.includes(`width=${width} ${width}w`));
  }
});
