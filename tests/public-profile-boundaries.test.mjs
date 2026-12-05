import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
async function load(file, deps = {}) {
  if (file === "app/creators/[slug]/page.tsx") {
    // The Creator page reuses the shared ChannelPage template and the real presentation service.
    const media = {
      getPublicCreatorFilms: async () => [],
      listPublicFlares: async () => [],
      ...(await load("lib/domain/brand-presentation.ts")),
    };
    const { getCreatorChannelPresentation } = await load(
      "lib/server/creator-channel-presentation.ts",
      { ...media, getPublishedCreatorProfile: deps.getPublishedCreatorProfile },
    );
    const figma = await import("./support/figma-layout-fixture.mjs");
    const { ChannelLinkIcons } = await load("app/channels/channel-link-icons.tsx");
    const { channelFrameBindings } = await load("app/channels/channel-frame-bindings.tsx", {
      bindDevices: figma.bind.bindDevices,
      ChannelLinkIcons,
    });
    const layouts = JSON.parse(
      await readFile("app/figma-layouts/data/creators--_slug.json", "utf8"),
    );
    deps = {
      FigmaLayoutView: figma.FigmaLayoutView,
      layouts,
      channelFrameBindings,
      ChannelPlay: () => null,
      BrandFollow: () => React.createElement("button", null, "Follow"),
      getCreatorChannelPresentation,
      ...deps,
    };
  }
  const source = await readFile(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__profile_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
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
const notFound = () => {
  throw Object.assign(Error("NOT_FOUND"), { status: 404 });
};
test("Personal slugs cannot render private account data", async () => {
  const page = await load("app/viewers/[slug]/page.tsx", { notFound });
  for (const slug of ["unknown", "real-account-name", "member@example.test", "<script>"]) {
    assert.throws(
      () => page.default({ params: Promise.resolve({ slug }) }),
      (error) => error.status === 404,
    );
  }
  // The 404 shows the approved private-profile frame, which names no account.
  const figma = await import("./support/figma-layout-fixture.mjs");
  const layouts = JSON.parse(await readFile("app/figma-layouts/data/viewers--_slug.json", "utf8"));
  const footer = await load("app/figma-layouts/footer.ts", { linkLine: figma.bind.linkLine });
  const missing = await load("app/viewers/[slug]/not-found.tsx", {
    FigmaLayoutView: figma.FigmaLayoutView,
    bindDevices: figma.bind.bindDevices,
    bindFooter: footer.bindFooter,
    layouts,
  });
  const html = renderToStaticMarkup(missing.default());
  assert.match(html, /Private profile/);
  assert.match(html, /Personal profiles are account-private/);
});
test("unknown and unpublished Creator slugs have no page or metadata", async () => {
  const page = await load("app/creators/[slug]/page.tsx", {
    notFound,
    getPublishedCreatorProfile: async () => null,
  });
  for (const slug of ["unknown", "private-draft", "member@example.test", "<script>"]) {
    const props = { params: Promise.resolve({ slug }) };
    await assert.rejects(
      () => page.default(props),
      (error) => error.status === 404,
    );
    assert.deepEqual(await page.generateMetadata(props), {});
  }
});
test("published Creator renders only reviewed identity, links and updates without invented media or metrics", async () => {
  const profile = {
    name: "Reviewed Creator",
    slug: "reviewed",
    channelPath: "/creators/reviewed",
    description: "Introduction <script>unsafe</script>",
    websiteUrl: "https://creator.example",
    officialContactUrl: null,
    disclosure: "Published by this creator",
    relationshipDisclosure: null,
    hero: {
      image: "/api/v1/creator-artwork/reviewed/channel_hero",
      mobileImage: "/api/v1/creator-artwork/reviewed/channel_hero_mobile",
      alt: "Reviewed hero",
    },
    logo: { image: "/api/v1/creator-artwork/reviewed/logo_on_light", alt: "Reviewed logo" },
    mark: { image: "/api/v1/creator-artwork/reviewed/logo_compact", alt: "Reviewed logo" },
    updates: [
      {
        title: "Reviewed news",
        description: "A published update",
        url: "https://creator.example/news",
        kind: "News",
      },
    ],
  };
  const page = await load("app/creators/[slug]/page.tsx", {
    notFound,
    getPublishedCreatorProfile: async (slug) => {
      assert.equal(slug, "reviewed");
      return profile;
    },
  });
  const props = { params: Promise.resolve({ slug: "reviewed" }) };
  const html = renderToStaticMarkup(await page.default(props));
  // The approved Creator channel frame: reviewed name, About (escaped), mark, banner and Website.
  assert.match(html, /<h1[^>]*>(?:<span[^>]*>)?Reviewed Creator/);
  assert.match(html, /Introduction &lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /src="\/api\/v1\/creator-artwork\/reviewed\/logo_compact"/);
  assert.match(html, /src="\/api\/v1\/creator-artwork\/reviewed\/channel_hero"/);
  assert.match(html, /href="https:\/\/creator.example"/);
  assert.doesNotMatch(
    html,
    /Reviewed news|Read more|No films have been published|Merchandise|Hidden when/,
  );
  assert.doesNotMatch(html, /Published by this creator|Material relationship/);
  // Owner order (27 Oct): nothing is hidden when empty; empty rows keep the frame's placeholders.
  assert.ok(
    (html.match(/data-placecard="true"/g) || []).length >= 9,
    "film, story and flare rows keep their placeholders",
  );
  assert.doesNotMatch(html, /<video|subscribers|mailto:|storageKey|sourceUrl/i);
  assert.equal((await page.generateMetadata(props)).alternates.canonical, "/creators/reviewed");
});
test("shared Creator editor uses its scoped save route, has optional contact and no Brand customer selector", async () => {
  const calls = [];
  const draft = { description: "Creator introduction", officialContactUrl: "", recipients: [] };
  const profile = { version: 1, status: "draft", draft, published: false, artwork: [] };
  let index = 0;
  const editor = await load("app/brand-studio/brand-public-profile.tsx", {
    useState: (initial) => [
      index++ === 0 ? profile : index === 2 ? draft : index === 6 ? "" : initial,
      () => {},
    ],
    useEffect: () => {},
    CHANNEL_ARTWORK_SPECS: [],
    fetch: async (path, init) => {
      calls.push({ path, body: JSON.parse(init.body) });
      return Response.json({ profile: { ...profile, version: 2 } });
    },
  });
  const element = editor.default({
    channelSlug: "creator",
    profileKind: "creator",
    canEdit: true,
    isOwner: false,
  });
  const html = renderToStaticMarkup(element);
  // The introduction is edited once, in the overview's Public identity / Appearance panel
  // (studio-overview.tsx); this form keeps it in the saved draft without a second field.
  assert.doesNotMatch(html, /Creator introduction/);
  assert.match(html, /Public contact page \(optional\)/);
  assert.doesNotMatch(html, /User Experiences|Shop Now destination|Publish reviewed profile/);
  const find = (node, type) => {
    if (!node || typeof node !== "object") return null;
    if (node.type === type) return node;
    return (
      React.Children.toArray(node.props?.children)
        .map((child) => find(child, type))
        .find(Boolean) ?? null
    );
  };
  await find(element, "form").props.onSubmit({ preventDefault() {} });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, "/api/brand-studio/channels/creator/creator-profile");
  assert.equal(calls[0].body.expectedVersion, 1);
  assert.equal(calls[0].body.kind, undefined);
  assert.deepEqual(calls[0].body.recipients, []);
  assert.equal(calls[0].body.description, "Creator introduction");
});
