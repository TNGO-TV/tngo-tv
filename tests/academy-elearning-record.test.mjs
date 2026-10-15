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

test("a public Odoo eLearning course with the same title is the published class", () => {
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

test("Creator lists only the published eLearning classes it was given", async () => {
  const listed = [{ id: "course_safe_handling", slug: "safe-handling", title: "Safe handling", source: "odoo-elearning" }];
  const { default: Page } = await load("app/creators/page.tsx", {
    SiteHeader: () => null,
    AgeGateBoundary: () => null,
    getVerifiedFoundingBrandChannels: async () => [],
    listPublishedElearningCourses: async () => listed,
  });
  const html = renderToStaticMarkup(await Page());
  assert.match(html, /id="classes"/);
  assert.match(html, /Safe handling/);
  assert.match(html, /href="\/academy\/courses\/safe-handling"/);
  assert.doesNotMatch(html, /odoo\.com|academy\.tngo\.tv|creator\.tngo\.tv|enrollmentPolicy|sk_live/i);

  const { default: Empty } = await load("app/creators/page.tsx", {
    SiteHeader: () => null,
    AgeGateBoundary: () => null,
    getVerifiedFoundingBrandChannels: async () => [],
    listPublishedElearningCourses: async () => [],
  });
  const empty = renderToStaticMarkup(await Empty());
  assert.match(empty, /No published class is on the Odoo eLearning record yet\./);
  assert.doesNotMatch(empty, /href="\/academy\/courses\//);
});

test("Academy course page names the eLearning record and does not send people to Odoo", async () => {
  const [page, channel, films, discovery] = await Promise.all([
    readFile("app/academy/courses/[slug]/page.tsx", "utf8"),
    readFile("app/creators/[slug]/page.tsx", "utf8"),
    readFile("app/creators/[slug]/creator-films.tsx", "utf8"),
    readFile("app/academy/page.tsx", "utf8"),
  ]);
  assert.match(page, /readPublishedElearningCourse\(slug\)/);
  assert.match(page, /elearning && elearning\.slug === course\.slug/);
  assert.match(page, /Course record · Odoo eLearning/);
  assert.match(page, /getPublishedAcademyCourse\(slug\)/);
  assert.doesNotMatch(page, /odoo\.com|academy\.tngo\.tv|<video/i);
  assert.match(channel, /listPublicFlares\(profile\.slug\)/);
  assert.match(channel, /isFourByFive/);
  assert.match(channel, /<BrandFlares/);
  assert.match(channel, /id="creator-flares"/);
  assert.match(channel, /href="#creator-stories"/);
  assert.doesNotMatch(channel, /id="creator-classes"|No Flares have been published/);
  assert.doesNotMatch(channel, /odoo\.com|academy\.tngo\.tv/);
  assert.match(films, /id="creator-stories"/);
  assert.match(films, /creatorFilmCard--story/);
  assert.doesNotMatch(films, /creatorFilmCard--flare|>Flares</);
  assert.match(discovery, /listPublishedElearningCourses\(\)/);
  assert.match(discovery, /elearningIds=\{elearningIds\}/);
});
