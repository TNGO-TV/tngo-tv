import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./support/figma-layout-fixture.mjs";

const { publicImageVariants } = await load("lib/domain/brand-presentation.ts");

test("public artwork uses static image variants within twice the indicated slot width", () => {
  const src = "/brands/logos/pof-720.webp";
  const candidates = publicImageVariants(src, 160, src + " 1x").split(", ");
  assert.deepEqual(
    candidates.map((candidate) => candidate.split(" ")[1]),
    ["64w", "128w", "256w"],
  );
  for (const candidate of candidates) {
    const url = new URL(candidate.split(" ")[0], "https://tngo.tv");
    assert.equal(url.pathname, "/_vinext/image");
    assert.equal(url.searchParams.get("url"), src);
  }
});

test("signed sources remain intact and asset optimization uses only packaged image directories", () => {
  const src = "/api/v1/watch/film/thumbnail?v=version";
  const supplied = src + "&width=400 400w, " + src + "&width=800 800w";
  assert.equal(publicImageVariants(src, 800, supplied), supplied);
  for (const source of [
    src,
    "/brands/../api/thumbnail.png",
    "/news/body-images/news/abc.webp",
    "https://image.mux.com/private/thumbnail.png",
  ]) {
    assert.equal(publicImageVariants(source, 800), undefined);
  }
});

test("the largest visible bound image is preloaded and below-fold art stays lazy", async () => {
  const { FigmaLayoutView } = await import("./support/figma-layout-fixture.mjs");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const node = (id, parent, box) => ({
    id,
    parent,
    box,
    name: id,
    text: null,
    style: 0,
    visible: true,
  });
  const frame = {
    id: "page",
    styles: [{ type: "FRAME", fills: [], strokes: [] }],
    nodes: [
      node("page", null, [0, 0, 1440, 2500]),
      node("small", "page", [0, 0, 80, 80]),
      node("lead", "page", [80, 100, 1200, 600]),
      node("later", "page", [0, 1000, 1440, 1000]),
    ],
  };
  const bindings = Object.fromEntries(
    ["small", "lead", "later"].map((name) => [
      name,
      { image: { src: "/art/" + name + ".webp", alt: name, eager: true } },
    ]),
  );
  const html = renderToStaticMarkup(
    createElement(FigmaLayoutView, {
      layouts: { route: "/news", desktop: frame, phone: frame, tv: frame },
      bindings: { desktop: bindings },
    }),
  );
  const images = Array.from(html.matchAll(/<img\b[^>]+>/g), (match) => match[0]);
  assert.match(
    images.find((tag) => tag.includes('alt="lead"')),
    /fetchPriority="high"/i,
  );
  assert.match(
    images.find((tag) => tag.includes('alt="later"')),
    /loading="lazy"/,
  );
  const preload = Array.from(html.matchAll(/<link\b[^>]+>/g), (match) => match[0]).find(
    (tag) => tag.includes('rel="preload"') && tag.includes("/art/lead.webp"),
  );
  assert.ok(preload);
});

test("the first brand slide loads eagerly and later slides use their own responsive stills", async () => {
  const { brandsBindings, layout, bind } = await import("./support/figma-layout-fixture.mjs");
  const { brandsDirectoryBindings } = await brandsBindings();
  const { launchManufacturerChannels } = await load("lib/domain/manufacturer-channels.ts");
  const frames = await layout("brands");
  const rows = launchManufacturerChannels.map((channel) => ({
    slug: channel.slug,
    href: channel.channelPath,
    name: channel.name,
    logo: channel.logo.hero,
    still: channel.hero.image,
    stillSet: publicImageVariants(channel.hero.image, 960),
  }));
  const bindings = brandsDirectoryBindings(frames, rows);
  for (const device of ["phone", "desktop", "tv"]) {
    const tree = bind.frameTree(frames[device]);
    const slides = tree.children(tree.section("Curved carousel"));
    rows.forEach((row, index) => {
      const image = bindings[device][tree.find(slides[index], "Brand hero")[0].id].image;
      assert.equal(image.src, row.still);
      assert.equal(image.eager, index === 0);
      assert.ok(image.srcSet.includes(row.still + " 1920w"));
      for (const candidate of image.srcSet.split(", ")) {
        const [src, descriptor] = candidate.split(" ");
        const data = readFileSync(new URL("../public" + src, import.meta.url));
        assert.equal(data.toString("ascii", 8, 12), "WEBP");
        assert.equal(data.readUInt16LE(26) & 0x3fff, Number.parseInt(descriptor));
      }
    });
  }
});

test("published Flare derivatives keep requests on the approval-checking route", async (t) => {
  const { studiosFixture, insert } = await import("./helpers/studios-fixture.mjs");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw.prepare("SELECT id FROM channels WHERE slug=?").get("pof-usa");
  const ids = ["a", "b"].map((letter) => "flare_" + letter.repeat(32));
  for (const [i, id] of ids.entries())
    insert(f.raw, "brand_flares", {
      id,
      channel_id: channel.id,
      organization_id: "org_tngo",
      body: "Fixture",
      image_key: i === 0 ? "flares/private-source" : "static:/brands/pof/flares/pof-welcome.webp",
      image_width: 1080,
      image_height: 1350,
      image_alt: "Brand mark",
      status: "live",
      rights_confirmed: 1,
      created_by: "fixture",
      created_at: "2026-01-01",
    });
  const { listPublicFlares } = await load("lib/server/brand-flares.ts", { getD1: () => f.db });
  const items = (await listPublicFlares("pof-usa")).filter((x) => ids.includes(x.id));
  assert.equal(items.length, 2);
  assert.equal(items.find((x) => x.id === ids[0]).hasImageRenditions, true);
  assert.equal(items.find((x) => x.id === ids[1]).hasImageRenditions, false);
  assert.doesNotMatch(JSON.stringify(items), /private-source|static:/);
  let state = 0;
  const { BrandFlares } = await load("app/manufacturers/brand-flares.tsx", {
    ...(await load("lib/domain/brand-presentation.ts")),
    PublicImage: (props) => createElement("img", props),
    isFourByFive: () => true,
    useEffect: () => {},
    useState: (initial) => [state++ === 0 ? items : initial, () => {}],
  });
  const html = renderToStaticMarkup(
    createElement(BrandFlares, { slug: "pof-usa", brandName: "POF USA" }),
  );
  assert.ok(html.includes(items.find((x) => x.id === ids[0]).imagePath + "?w=640 640w"));
  assert.ok(html.includes(items.find((x) => x.id === ids[1]).imagePath + " 1x"));
  assert.doesNotMatch(html, /private-source|_vinext\/image/);
});
