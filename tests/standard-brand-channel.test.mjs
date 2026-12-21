import { brandChannelFixture } from "./helpers/brand-channel-fixture.mjs";
import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
async function load(file, deps = {}) {
  const source = await readFile(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__standard_brand_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}
const { launchManufacturerChannels, launchManufacturerById } = await load(
  "lib/domain/manufacturer-channels.ts",
);
const configured = Array.from({ length: 30 }, (_, i) => ({
  ...brandChannelFixture("brand-" + i),
  id: `brand-${i}`,
  slug: `brand-${i}`,
  name: `Brand ${i}`,
  channelPath: `/manufacturers/brand-${i}`,
}));
test("verified catalogue binds thirty configured brands and excludes unverified/disclosure-mismatched rows", async () => {
  let query, bindings;
  const getD1 = () => ({
    prepare(sql) {
      query = sql;
      return {
        bind(...values) {
          bindings = values;
          return this;
        },
        async all() {
          return {
            results: configured.map((c, i) => ({
              ...c,
              verificationStatus: "verified",
              publishingStatus: "active",
              officialChannelDisclosure:
                i === 29 ? "unapproved disclosure" : c.officialChannelDisclosure,
            })),
          };
        },
      };
    },
  });
  const { getVerifiedFoundingBrandChannels } = await load("lib/server/founding-brand-channels.ts", {
    getD1,
    launchManufacturerChannels: configured,
    getPublishedBrandProfiles: async () => [],
  });
  const result = await getVerifiedFoundingBrandChannels();
  assert.equal((query.match(/\?/g) || []).length, 30);
  assert.equal(bindings.length, 30);
  assert.equal(result.length, 29);
  assert.match(query, /verification_status = 'verified'/);
  assert.match(query, /publishing_status = 'active'/);
});
test("every configured brand routes through the same channel component and unknown brands fail closed", async () => {
  const ChannelView = () => null;
  const { BrandPage } = await load("app/manufacturers/brand-page.tsx", {
    BrandHeaderLinks: () => null,
    ChannelView,
    listNewsArticles: async () => [],
    homeNewsStory: () => ({}),
    BrandContactAction: () => null,
    Link: () => null,
    BrandFollow: () => null,
    optimizedBrandLogo: (source) => ({ src: source }),
    packagedImageSet: () => undefined,
    getBrandPresentation: async () => ({ films: [], stories: [], flares: [] }),
    listFeaturedBrandProducts: async () => ({ products: [], totalCount: 0 }),
    SHOP_ORIGIN: "https://shop.tngo.tv",
    safeJsonLd: (await load("lib/domain/safe-json-ld.ts")).safeJsonLd,
  });
  const { default: Page } = await load("app/brands/[slug]/page.tsx", {
    BrandPage,
    getVerifiedFoundingBrandChannels: async () => [...configured, ...launchManufacturerChannels],
    notFound() {
      throw Error("not found");
    },
  });
  for (const brand of [...configured, ...launchManufacturerChannels]) {
    const page = await Page({ params: Promise.resolve({ slug: brand.slug }) });
    assert.equal(page.type, BrandPage);
    assert.equal(page.props.channel, brand);
    const layout = await BrandPage(page.props);
    // Every brand renders the one channel view, with only the brand's approved media.
    const view =
      layout.type === ChannelView
        ? layout
        : React.Children.toArray(layout.props.children).find((c) => c?.type === ChannelView);
    assert.equal(view?.type, ChannelView);
    const data = view.props.data;
    assert.equal(data.name, brand.slug === "grayboe-rifle-stocks" ? "Grayboe" : brand.name);
    assert.deepEqual(data.films, []);
    assert.deepEqual(data.stories, []);
    assert.deepEqual(data.flares, []);
  }
  await assert.rejects(() => Page({ params: Promise.resolve({ slug: "unknown" }) }), /not found/);
});
test("guide preserves artwork dimensions and offers one named download for every enforced template", async () => {
  const domain = await load("lib/domain/channel-studio.ts");
  const { default: Guide } = await load("app/brand-channel-guide/page.tsx", {
    SiteHeader: () => null,
    Link: ({ children, ...props }) => React.createElement("a", props, children),
    ...domain,
  });
  const html = renderToStaticMarkup(React.createElement(Guide));
  const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(([link]) => link);
  for (const s of domain.CHANNEL_ARTWORK_SPECS) {
    assert.ok(html.includes(`${s.width} × ${s.height}`));
    assert.ok(html.includes(`${s.safeWidth} × ${s.safeHeight}`));
    const templateLinks = links.filter((link) =>
      link.includes(`href="${domain.channelArtworkTemplatePath(s.slot)}"`),
    );
    assert.equal(templateLinks.length, 1, `${s.slot} has one direct same-origin template link`);
    assert.ok(
      templateLinks[0].includes(`download="tngo-${s.slot.replaceAll("_", "-")}-template.svg"`),
      `${s.slot} has a useful SVG download filename`,
    );
    assert.match(templateLinks[0], />Download SVG template</);
    assert.doesNotMatch(templateLinks[0], /target=|new tab|Open size template/);
  }
  assert.match(html, /no custom page, theme, CSS or layout option/);
  assert.doesNotMatch(html, /<table\b/);
  assert.equal(
    (html.match(/class="setupAsset"/g) || []).length,
    domain.CHANNEL_ARTWORK_SPECS.filter((s) => s.required).length,
  );
  assert.equal(
    (html.match(/class="setupOptionalAsset"/g) || []).length,
    domain.CHANNEL_ARTWORK_SPECS.filter((s) => !s.required).length,
  );
  assert.match(html, /<summary><span>Optional artwork/);
});
