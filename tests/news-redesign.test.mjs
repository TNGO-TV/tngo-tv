import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("News index and article frame use native matte broadcast charcoal without FigmaLayoutView", () => {
  const indexSrc = read("app/news/page.tsx");
  const articleSrc = read("app/news/article-frame.tsx");

  assert.match(indexSrc, /tngo-news-r1/);
  assert.match(indexSrc, /NEWS_SERIES/);
  assert.match(indexSrc, /listCalendarEvents/);
  assert.doesNotMatch(indexSrc, /FigmaLayoutView|figma-layouts\/data/);

  assert.match(articleSrc, /tngo-news-r1/);
  assert.match(articleSrc, /NewsStoryBody/);
  assert.doesNotMatch(articleSrc, /FigmaLayoutView|figma-layouts\/data/);
});

test("News layout leaves the header to the root frame and keeps AgeGateBoundary", () => {
  const layoutSrc = read("app/news/layout.tsx");
  assert.doesNotMatch(layoutSrc, /<SiteHeader/);
  assert.match(layoutSrc, /AgeGateBoundary/);
});
