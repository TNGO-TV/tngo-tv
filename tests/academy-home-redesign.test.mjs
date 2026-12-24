import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { transpileFixture } from "./support/fixture-logger.mjs";
import { photoPage } from "./support/photo-page.mjs";

async function loadTsx(relative, deps) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const parsed = ts.createSourceFile(
    relative,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = parsed.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(parsed))
    .join("\n");
  const key = `__ac_test_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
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

const layout = await loadTsx("lib/domain/academy-layout.ts", {});
const Link = ({ children, prefetch: _prefetch, ...props }) =>
  React.createElement("a", props, children);

const cards = await loadTsx("app/academy/_ui/course-card.tsx", {
  React,
  Link,
  formatCourseDuration: (minutes) => (minutes ? `${minutes} min` : ""),
  humanize: (value) => value.charAt(0).toUpperCase() + value.slice(1),
  formatCoursePrice: (course) => (course.accessModel === "free" ? "Free" : "$49"),
});
const photos = await loadTsx("app/academy/_ui/channel-photos.ts", {});
const { AcademyHomeView } = await loadTsx("app/academy/academy-home-view.tsx", {
  React,
  Link,
  academyChannels: layout.academyChannels,
  academyChannelPath: layout.academyChannelPath,
  CourseCard: cards.CourseCard,
  ...photoPage,
  ...photos,
});

test("AcademyHomeView renders all five official channels with their photos and no blank boxes when no courses exist", () => {
  const html = renderToStaticMarkup(
    React.createElement(AcademyHomeView, { courses: [], banners: [] }),
  );
  for (const channel of layout.academyChannels) {
    assert.match(html, new RegExp(`href="/academy/${channel.slug}"`));
    assert.match(html, new RegExp(channel.name));
    assert.ok(html.includes(`/pages/${channel.slug}-960.webp`), channel.slug);
  }
  assert.doesNotMatch(html, /tv-neutral-box/);
  assert.doesNotMatch(
    html,
    /academy\.tngo\.tv|brands\.tngo\.tv|coming soon|No courses yet|Lorem ipsum|MEDIA SPEC/i,
  );
});

test("AcademyHomeView renders live D1 published courses and active /studio/academy CMS banners", () => {
  const html = renderToStaticMarkup(
    React.createElement(AcademyHomeView, {
      courses: [
        {
          id: "course_1",
          slug: "precision-fundamentals",
          title: "Precision Fundamentals",
          shortDescription: "Foundational rifle positions and zero verification.",
          description: "",
          level: "beginner",
          accessModel: "paid",
          priceMinor: 4900,
          currency: "USD",
          estimatedDurationMinutes: 90,
          lessonCount: 6,
          instructorName: "Range Faculty",
          academyChannelName: "Skills and Training",
          academyChannelSlug: "skills-and-training",
          coverUrl: "/api/academy/covers/course_1",
          testCheckoutAvailable: false,
        },
      ],
      banners: [
        {
          slot: "academy_feature",
          headline: "Autumn Training Intake",
          altText: "Autumn Training Intake banner",
          destination: "/academy/firearms-101",
          imageUrl: "/api/academy/banners/academy_feature?image=1&v=2",
        },
        {
          slot: "academy_sponsor",
          headline: "Range Partner",
          altText: "Range Partner banner",
          destination: "/brands",
          imageUrl: "/api/academy/banners/academy_sponsor?image=1&v=1",
        },
      ],
    }),
  );
  assert.match(html, /Precision Fundamentals/);
  assert.match(html, /href="\/academy\/courses\/precision-fundamentals"/);
  assert.match(html, /Range Faculty/);
  assert.match(html, /\/api\/academy\/banners\/academy_feature\?image=1&amp;v=2/);
  assert.match(html, /\/api\/academy\/banners\/academy_sponsor\?image=1&amp;v=1/);
});
