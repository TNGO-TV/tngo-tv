import { fixtureRequire } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const nodeRequire = createRequire(import.meta.url);
const cache = new Map();
function load(relative) {
  const filename = resolve(root, relative);
  if (cache.has(filename)) return cache.get(filename).exports;
  const loadedModule = { exports: {} };
  cache.set(filename, loadedModule);
  const require = (specifier) => {
    if (specifier === "next/link")
      return {
        __esModule: true,
        default: ({ children, ...props }) => React.createElement("a", props, children),
      };
    if (specifier.endsWith("/watch/film-player"))
      return {
        FilmPlayer: () => {
          throw Error("Empty media must not instantiate playback");
        },
      };
    if (!specifier.startsWith(".")) return nodeRequire(specifier);
    // Stylesheet imports carry no exports; the build test covers which styles load.
    if (specifier.endsWith(".css")) return {};
    const base = resolve(dirname(filename), specifier);
    return load(
      base +
        (base.endsWith(".ts") || base.endsWith(".tsx")
          ? ""
          : /\/(media-placeholders|wireframe-text)$/.test(specifier)
            ? ".ts"
            : ".tsx"),
    );
  };
  const code = ts.transpileModule(readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  new Function("require", "module", "exports", code)(
    fixtureRequire(require, filename),
    loadedModule,
    loadedModule.exports,
  );
  return loadedModule.exports;
}
const media = load("app/academy/_ui/media.tsx");
const components = load("app/academy/academy-components.tsx");

test("missing and loading course covers retain placeholder boxes without playback", () => {
  for (const src of [null, "/course-cover.jpg"]) {
    const markup = renderToStaticMarkup(React.createElement(media.Media, { src }));
    assert.match(markup, /data-placecard="true"/);
    assert.doesNotMatch(markup, /\d{3,4}×\d{3,4}/);
    assert.match(markup, /aspect-ratio:16\s*\/\s*9/);
  }
});

test("empty and partially populated course rows keep their requested tile count", () => {
  for (const courses of [
    [],
    [
      {
        id: "course",
        slug: "course",
        title: "Title",
        coverUrl: null,
        accessModel: "free",
        priceMinor: null,
        currency: null,
      },
    ],
  ]) {
    const markup = renderToStaticMarkup(
      React.createElement(media.CourseFilmRow, { courses, min: 3 }),
    );
    assert.equal((markup.match(/data-placecard="true"/g) ?? []).length, 3);
    assert.equal(
      (markup.match(/class="acCourseCard acPlacecard"/g) ?? []).length,
      3 - courses.length,
    );
  }
});

test("Academy prices retain the stored currency instead of relabeling amounts", () => {
  for (const currency of ["ZAR", "USD", "EUR"]) {
    const course = { accessModel: "paid", priceMinor: 4999, currency };
    const expected = new Intl.NumberFormat("en-US", { style: "currency", currency }).format(49.99);
    assert.equal(media.formatCoursePrice(course), expected);
    assert.equal(components.accessLabel(course), expected);
  }
});
