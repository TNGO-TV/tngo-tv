import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
async function load(file, deps = {}) {
 if (file === "app/creators/[slug]/page.tsx") {
  // The Creator page reuses the shared ChannelPage template and the real presentation service.
  const media = { getPublicCreatorFilms: async () => [], listPublicFlares: async () => [], ...await load("lib/domain/brand-presentation.ts") };
  const { getCreatorChannelPresentation } = await load("lib/server/creator-channel-presentation.ts", { ...media, getPublishedCreatorProfile: deps.getPublishedCreatorProfile });
  const { ChannelPage } = await load("app/channels/channel-page.tsx", { ChannelRow: () => null, ChannelFlares: () => null, ChannelPlay: () => null, BrandFollow: () => null });
  deps = { ChannelPage, ChannelPlay: () => null, BrandFollow: () => React.createElement("button", null, "Follow"), getCreatorChannelPresentation, ...deps };
 }
 const source = await readFile(file, "utf8");
 const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
 const body = ast.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getFullText(ast)).join("\n");
 const key = "__profile_" + crypto.randomUUID().replaceAll("-", "");
 globalThis[key] = { React, ...deps };
 const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`, { fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React } }).outputText;
 try { return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64")); } finally { delete globalThis[key]; }
}
const notFound = () => { throw Object.assign(Error("NOT_FOUND"), { status: 404 }); };
test("Personal slugs cannot render private account data", async () => {
 const page = await load("app/viewers/[slug]/page.tsx", { notFound });
 for (const slug of ["unknown", "real-account-name", "member@example.test", "<script>"]) {
  assert.throws(() => page.default({ params: Promise.resolve({ slug }) }), error => error.status === 404);
 }
});
test("unknown and unpublished Creator slugs have no page or metadata", async () => {
 const page = await load("app/creators/[slug]/page.tsx", { notFound, getPublishedCreatorProfile: async () => null });
 for (const slug of ["unknown", "private-draft", "member@example.test", "<script>"]) {
  const props = { params: Promise.resolve({ slug }) };
  await assert.rejects(() => page.default(props), error => error.status === 404);
  assert.deepEqual(await page.generateMetadata(props), {});
 }
});
test("published Creator renders only reviewed identity, links and updates without invented media or metrics", async () => {
 const profile = {
  name: "Reviewed Creator", slug: "reviewed", channelPath: "/creators/reviewed", description: "Introduction <script>unsafe</script>",
  websiteUrl: "https://creator.example", officialContactUrl: null, disclosure: "Published by this creator", relationshipDisclosure: null,
  hero: { image: "/api/v1/creator-artwork/reviewed/channel_hero", mobileImage: "/api/v1/creator-artwork/reviewed/channel_hero_mobile", alt: "Reviewed hero" },
  logo: { image: "/api/v1/creator-artwork/reviewed/logo_on_light", alt: "Reviewed logo" },
  mark: { image: "/api/v1/creator-artwork/reviewed/logo_compact", alt: "Reviewed logo" },
  updates: [{ title: "Reviewed news", description: "A published update", url: "https://creator.example/news", kind: "News" }],
 };
 const page = await load("app/creators/[slug]/page.tsx", { notFound, getPublishedCreatorProfile: async slug => { assert.equal(slug, "reviewed"); return profile; } });
 const props = { params: Promise.resolve({ slug: "reviewed" }) };
 const html = renderToStaticMarkup(await page.default(props));
 assert.match(html, /<h1[^>]*>Reviewed Creator<\/h1>/);
 // Reviewed description is shown as escaped text in the shared About section; markup never executes.
 assert.match(html, /<h2 id="channel-about">About<\/h2><p>Introduction &lt;script&gt;unsafe&lt;\/script&gt;<\/p>/);
 assert.doesNotMatch(html, /<script/);
 assert.match(html, /class="channelMark" src="\/api\/v1\/creator-artwork\/reviewed\/logo_compact"/);
 assert.match(html, /srcSet="\/api\/v1\/creator-artwork\/reviewed\/channel_hero"/);
 assert.doesNotMatch(html, /Visit website|Reviewed news|Read more/);
 assert.match(html, />Website</);
 assert.doesNotMatch(html, /No films have been published|Merchandise|Hidden when/);
 assert.doesNotMatch(html, /Published by this creator|Material relationship|Creator channel/);
 // Owner order (27 Oct): nothing is hidden when empty; empty rows show labelled Figma placeholders.
 for (const kind of ["film", "story", "flare"]) assert.match(html, new RegExp(`data-placeholder-kind="${kind}"`));
 assert.equal((html.match(/channelTile--placeholder/g) || []).length, 4 + 6 + 5);
 assert.doesNotMatch(html, /id="creator-updates"|id="about-creator"/);
 assert.doesNotMatch(html, /<video|verified|subscribers|followers|mailto:|private|storageKey|sourceUrl/i);
 assert.equal((await page.generateMetadata(props)).alternates.canonical, "/creators/reviewed");
});
test("shared Creator editor uses its scoped save route, has optional contact and no Brand customer selector", async () => {
 const calls = [];
 const draft = { description: "Creator introduction", officialContactUrl: "", recipients: [] };
 const profile = { version: 1, status: "draft", draft, published: false, artwork: [] };
 let index = 0;
 const editor = await load("app/brand-studio/brand-public-profile.tsx", {
  useState: initial => [index++ === 0 ? profile : index === 2 ? draft : index === 6 ? "" : initial, () => {}],
  useEffect: () => {},
  CHANNEL_ARTWORK_SPECS: [],
  fetch: async (path, init) => { calls.push({ path, body: JSON.parse(init.body) }); return Response.json({ profile: { ...profile, version: 2 } }); },
 });
 const element = editor.default({ channelSlug: "creator", profileKind: "creator", canEdit: true, isOwner: false });
 const html = renderToStaticMarkup(element);
 assert.match(html, /Creator introduction/); assert.match(html, /Public contact page \(optional\)/);
 assert.doesNotMatch(html, /User Experiences|Shop Now destination|Publish reviewed profile/);
 const find = (node, type) => {
  if (!node || typeof node !== "object") return null;
  if (node.type === type) return node;
  return React.Children.toArray(node.props?.children).map(child => find(child, type)).find(Boolean) ?? null;
 };
 await find(element, "form").props.onSubmit({ preventDefault() {} });
 assert.equal(calls.length, 1);
 assert.equal(calls[0].path, "/api/brand-studio/channels/creator/creator-profile");
 assert.equal(calls[0].body.expectedVersion, 1);
 assert.equal(calls[0].body.kind, undefined);
 assert.deepEqual(calls[0].body.recipients, []);
});
