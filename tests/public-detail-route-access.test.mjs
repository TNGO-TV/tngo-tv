import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

const notFound = () => {
  throw Error("NOT_FOUND");
};
test("unpublished instructor and business profiles return no metadata and no page", async () => {
  for (const [path, lookup] of [
    ["instructors", "getPublishedInstructorProfile"],
    ["businesses", "getPublishedBusinessProfile"],
  ]) {
    const route = await load(`app/${path}/[slug]/page.tsx`, {
      [lookup]: async (slug) => {
        assert.equal(slug, "withheld");
        return null;
      },
      notFound,
    });
    const props = { params: Promise.resolve({ slug: "withheld" }) };
    assert.deepEqual(await route.generateMetadata(props), {});
    await assert.rejects(route.default(props), /NOT_FOUND/);
  }
});

test("short-form discovery retains the age gate and passes only a valid channel slug", async () => {
  const route = await load("app/watch/short-form/page.tsx", {
    AgeGateBoundary: () => React.createElement("dialog"),
    ShortFormDiscovery: ({ channel }) => React.createElement("main", { "data-channel": channel }),
  });
  for (const [input, expected] of [
    ["pof-usa", "pof-usa"],
    [["multiple", "brands"], null],
    ["invalid/path", null],
    ["a".repeat(101), null],
    [undefined, null],
  ]) {
    const html = renderToStaticMarkup(
      await route.default({ searchParams: Promise.resolve({ channel: input }) }),
    );
    assert.match(html, /<dialog><\/dialog><main/);
    if (expected) assert.ok(html.includes(`data-channel="${expected}"`));
    else assert.doesNotMatch(html, /data-channel/);
  }
});

test("the newsroom checks editorial access before loading any draft or preview", async () => {
  let role = null,
    reads = 0;
  const route = await load("app/(newsroom)/studio/news/page.tsx", {
    requireCustomerUser: async (path) => {
      assert.equal(path, "/studio/news");
      return { accountUserId: "writer", email: "" };
    },
    newsroomRole: async () => role,
    notFound,
    studioArticle: async (slug) => {
      reads++;
      return slug === "known" ? { slug } : null;
    },
    NewsLayout: ({ children }) => children,
    ArticleFrame: ({ preview, article }) =>
      React.createElement("article", { "data-preview": preview }, article.slug),
  });
  const preview = (slug) => route.default({ searchParams: Promise.resolve({ preview: slug }) });
  await assert.rejects(preview("known"), /NOT_FOUND/);
  assert.equal(reads, 0);
  role = "editor";
  await assert.rejects(preview("absent"), /NOT_FOUND/);
  assert.match(
    renderToStaticMarkup(await preview("known")),
    /<article data-preview="true">known<\/article>/,
  );
});

test("a missing legal revision returns the not-found title and cannot render a document", async () => {
  const route = await load("app/legal/[policy]/page.tsx", {
    notFound,
    resolvePolicyRevision: () => null,
  });
  const props = {
    params: Promise.resolve({ policy: "privacy" }),
    searchParams: Promise.resolve({ version: "absent" }),
  };
  assert.deepEqual(await route.generateMetadata(props), { title: "Policy not found | TNGO TV" });
  await assert.rejects(route.default(props), /NOT_FOUND/);
});

test("missing News articles expose no indexable metadata or public article", async () => {
  const page = await load("app/news/[slug]/page.tsx", {
    getNewsArticle: async () => null,
    notFound,
  });
  const props = { params: Promise.resolve({ slug: "unpublished" }) };
  assert.deepEqual((await page.generateMetadata(props)).robots, { index: false, follow: false });
  await assert.rejects(page.default(props), /NOT_FOUND/);
});

test("calendar event pages exclude the current event from the three related entries", async () => {
  const event = { id: "current", name: "Current event" };
  const others = ["a", "b", "c", "d"].map((id) => ({ id }));
  const page = await load("app/calendar/[id]/page.tsx", {
    layouts: {},
    getCalendarEvent: async (id) => (id === event.id ? event : null),
    listCalendarEvents: async (filter) => {
      assert.deepEqual(filter, { upcoming: true, limit: 4 });
      return [event, ...others];
    },
    FigmaLayoutView: () => null,
    eventBindings: (frames, selected, related) => ({ selected, related }),
    notFound,
  });
  const open = (id) => ({ params: Promise.resolve({ id }) });
  const element = await page.default(open(event.id));
  assert.equal(element.props.bindings.selected, event);
  assert.deepEqual(element.props.bindings.related, others.slice(0, 3));
  assert.equal((await page.generateMetadata(open(event.id))).title, "Current event | TNGO TV");
  await assert.rejects(page.default(open("missing")), /NOT_FOUND/);
});
