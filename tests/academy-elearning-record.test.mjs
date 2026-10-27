import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { publicElearningRecord } from "../lib/domain/academy-elearning-record.ts";

const course = { id: "course_safe_handling", slug: "safe-handling", title: "Safe handling" };

function envelope(overrides = {}) {
  return {
    metadataStatus: "mapped",
    odooMetadata: {
      source: "odoo_native",
      visibility: "public",
      title: "Safe handling",
      enrollmentPolicy: "invite",
      ...overrides.metadata,
    },
    ...overrides.envelope,
  };
}

test("public classes drop the foundation name", async () => {
  const { listPublishedClasses } = await load("lib/server/academy-classes.ts", {
    listPublishedElearningCourses: async () => [{
      id: "course_safe_handling",
      slug: "safe-handling",
      title: "Safe handling",
      source: "odoo-elearning",
    }],
  });
  assert.deepEqual(await listPublishedClasses(), [{
    id: "course_safe_handling",
    slug: "safe-handling",
    title: "Safe handling",
  }]);
});

test("a confirmed foundation course with the same title is the published class", () => {
  const record = publicElearningRecord(course, envelope());
  assert.deepEqual(record, {
    id: "course_safe_handling",
    slug: "safe-handling",
    title: "Safe handling",
    source: "odoo-elearning",
  });
});

test("invite enrollment does not hide or grant the class", () => {
  const record = publicElearningRecord(course, envelope({ metadata: { enrollmentPolicy: "invite" } }));
  assert.ok(record);
  assert.equal(record.source, "odoo-elearning");
  assert.equal(Object.hasOwn(record, "enrollmentPolicy"), false);
});

test("a different title, a private course, or a stale catalogue stays off the page", () => {
  assert.equal(publicElearningRecord(course, envelope({ metadata: { title: "Other class" } })), null);
  assert.equal(publicElearningRecord(course, envelope({ metadata: { visibility: "members", title: "Safe handling" } })), null);
  assert.equal(publicElearningRecord(course, { metadataStatus: "restricted_metadata", odooMetadata: null }), null);
  assert.equal(publicElearningRecord(course, { metadataStatus: "catalog_stale", odooMetadata: null }), null);
  assert.equal(publicElearningRecord(course, { metadataStatus: "unmapped", odooMetadata: null }), null);
  assert.equal(publicElearningRecord({ ...course, slug: "../odoo" }, envelope()), null);
});

async function load(file, deps = {}) {
  const source = await readFile(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter((node) => !ts.isImportDeclaration(node)).map((node) => node.getFullText(ast)).join("\n");
  const key = "__elearning_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
  }).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}

test("Creator is a channel page and does not list Academy classes", async () => {
  const { default: Page } = await load("app/creators/page.tsx", {
    SiteHeader: () => null,
    Link: ({children,href}) => React.createElement("a",{href},children),
    CreatorBottomNav: () => null,
    AgeGateBoundary: () => null,
    FrameFooter: () => null,
    CREATOR_SIGN_UP_PATH: "/creators/sign-up",
    getCreatorHomeRows: async () => ({ channels: [], films: [], stories: [], flares: [] }),
    ...await load("app/creators/creator-rows.tsx", {}),
  });
  const html = renderToStaticMarkup(await Page());
  assert.doesNotMatch(html, /id="classes"|PUBLISHED CLASSES|No published class is listed yet/);
  assert.doesNotMatch(html, /href="\/academy\/courses\//);
  assert.doesNotMatch(html, /Odoo|eLearning|odoo\.com|academy\.tngo\.tv|creator\.tngo\.tv|enrollmentPolicy|sk_live/i);
});

test("public Creator and Academy pages do not name the foundation", async () => {
  const [page, catalogue, discovery, cards, creators, channel, films, classes] = await Promise.all([
    readFile("app/academy/courses/[slug]/page.tsx", "utf8"),
    readFile("app/academy/page.tsx", "utf8"),
    readFile("app/academy/_ui/channel-page.tsx", "utf8"),
    readFile("app/academy/_ui/media.tsx", "utf8"),
    readFile("app/creators/page.tsx", "utf8"),
    readFile("app/creators/[slug]/page.tsx", "utf8"),
    readFile("app/creators/[slug]/creator-films.tsx", "utf8"),
    readFile("lib/server/academy-classes.ts", "utf8"),
  ]);
  const publicPages = [page, catalogue, discovery, cards, creators, channel, films].join("\n");
  assert.match(page, /getPublishedAcademyCourse\(slug\)/);
  assert.doesNotMatch(page, /readPublishedElearningCourse|odoo\.com|academy\.tngo\.tv|<video/i);
  assert.doesNotMatch(creators, /listPublishedClasses|academy-classes|academy-elearning|id="classes"/);
  assert.doesNotMatch(channel, /listPublishedClasses|academy-classes|academy-elearning/);
  assert.doesNotMatch(catalogue, /academy-elearning|elearningIds|listPublishedElearningCourses/);
  assert.doesNotMatch(publicPages, /Odoo|eLearning|Course record/);
  assert.match(channel, /getCreatorChannelPresentation\(/);
  assert.match(channel, /<ChannelPage kind="creator"/);
  assert.match(channel, /films=\{films\} stories=\{stories\} flares=\{flares\}/);
  const presentation = await readFile("lib/server/creator-channel-presentation.ts", "utf8");
  assert.match(presentation, /getPublishedCreatorProfile\(slug\)/);
  assert.match(presentation, /listPublicFlares\(slug\)/);
  assert.match(presentation, /exactMediaShape\(item.width,item.height,"flare"\)/);
  assert.doesNotMatch(channel, /href="#creator-stories"|creatorSectionNav|id="creator-classes"|No Flares have been published|Hidden when|not a brand billboard/);
  assert.match(films, /id="creator-stories"/);
  assert.match(films, /creatorFilmCard--story/);
  assert.doesNotMatch(films, /creatorFilmCard--flare|>Flares</);
  assert.match(classes, /listPublishedElearningCourses/);
  assert.match(classes, /listPublishedClasses/);
  assert.doesNotMatch(classes, /odooMetadata|readOdooCatalogSnapshot|createAcademyAdapter/);
});
