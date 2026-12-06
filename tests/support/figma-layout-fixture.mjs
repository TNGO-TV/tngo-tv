import { transpileFixture } from "./fixture-logger.mjs";
// Loads the Figma frame renderer and binding helpers for page tests that render with
// renderToStaticMarkup (imports are stripped by the page loaders, so they are injected).
import { readFile } from "node:fs/promises";
import React from "react";
import { decodeHTMLStrict } from "entities";
import ts from "typescript";
import { domainDeps } from "./domain-deps.mjs";

const Link = ({ href, prefetch, children, ...props }) =>
  React.createElement("a", { href, ...props }, children);
export async function load(file, deps = {}) {
  const source = await readFile(new URL(`../../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__fixture_layout_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = { React, ...(await domainDeps(source)), ...deps };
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
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
// Static rendering draws the desktop frame, as the server does for a computer.
export const useViewport = () => ({ device: "desktop", width: 1440 });
export const { FigmaLayoutView } = await load("app/figma-layouts/figma-layout-view.tsx", {
  Link,
  PublicAnchor: Link,
  useViewport,
});
export const bind = await load("app/figma-layouts/bind.ts");
export const layout = async (slug) =>
  JSON.parse(
    await readFile(new URL(`../../app/figma-layouts/data/${slug}.json`, import.meta.url), "utf8"),
  );
export async function academyBindings(extra = {}) {
  return load("app/academy/academy-exact-bindings.ts", {
    ...bind,
    formatCourseDuration: () => null,
    humanize: (value) => value,
    formatCoursePrice: () => null,
    academyChannels: [],
    academyChannelPath: (slug) => `/academy/${slug}`,
    ...extra,
  });
}
export async function brandsBindings() {
  const academy = await academyBindings();
  return load("app/brands/brands-exact-bindings.ts", { ...bind, bindFooter: academy.bindFooter });
}
export async function watchBindings() {
  const academy = await academyBindings();
  return load("app/watch/watch-exact-bindings.ts", { ...bind, bindFooter: academy.bindFooter });
}
export async function creatorsBindings() {
  const academy = await academyBindings();
  return load("app/creators/creators-exact-bindings.ts", {
    ...bind,
    bindFooter: academy.bindFooter,
  });
}
export async function creatorsPageDeps() {
  return { FigmaLayoutView, layouts: await layout("creators"), ...(await creatorsBindings()) };
}
export async function brandPageDeps() {
  const linkIcons = await load("app/channels/channel-link-icons.tsx");
  return {
    FigmaLayoutView,
    layouts: await layout("brands--_slug"),
    ...(await load("app/channels/channel-frame-bindings.tsx", { ...bind, ...linkIcons })),
    // Brand-only bindings in brand-page.tsx: member rendering of the Website and Contact buttons.
    ...bind,
    ...(await load("app/brands/brand-contact-action.tsx", {
      PublicAnchor: Link,
      ChannelLinkIcons: linkIcons.ChannelLinkIcons,
    })),
    BrandFollow: () => React.createElement("button", { type: "button" }, "Follow"),
  };
}
export async function quizModel() {
  return load("app/course-studio/quiz-model.ts");
}
export async function slideModel() {
  return load("app/course-studio/slide-model.ts");
}
export async function learnerFrames() {
  return load("app/academy/learn/[courseId]/learner-frames.ts", { ...bind });
}
export async function studioFrames() {
  const footer = await load("app/figma-layouts/footer.ts", { ...bind });
  const slides = await load("app/course-studio/slide-model.ts");
  const quiz = await load("app/course-studio/quiz-model.ts");
  return load("app/course-studio/studio-frames.ts", {
    ...bind,
    ...slides,
    ...quiz,
    footerRoutes: footer.footerRoutes,
  });
}

export async function articleFrameBindings() {
  const images = await load("lib/domain/news-image.ts");
  return load("app/news/article-exact-bindings.tsx", {
    ...bind,
    ...(await load("app/figma-layouts/footer.ts", bind)),
    ...(await load("lib/domain/news.ts", images)),
    ...images,
  });
}
/** /brands/[slug]/library (page.tsx), with its data loaders supplied by the test. */
export async function brandLibraryPage(data) {
  const footer = await load("app/figma-layouts/footer.ts", { ...bind });
  const linkIcons = await load("app/channels/channel-link-icons.tsx");
  const rows = await load("app/channels/channel-frame-bindings.tsx", { ...bind, ...linkIcons });
  const layouts = await layout("brands--_slug--library");
  const page = await load("app/brands/[slug]/library/page.tsx", {
    layouts,
    ...bind,
    bindFooter: footer.bindFooter,
    bindMediaRow: rows.bindMediaRow,
    brandDisplayName: (channel) => channel.name,
    getVerifiedBrandChannel: async () => data.channel,
    getBrandLibraryMedia: async () => data.presentation,
    notFound: () => {
      throw new Error("notFound");
    },
    BrandLibraryFrame: ({ bindings }) =>
      React.createElement(FigmaLayoutView, { layouts, bindings }),
  });
  return { page, layouts };
}

export function videoModel(quiz) {
  return load("app/course-studio/video-model.ts", { ...quiz, decodeHTMLStrict });
}
