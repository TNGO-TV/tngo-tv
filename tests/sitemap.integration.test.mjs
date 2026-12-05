import { brandChannelFixture } from "./helpers/brand-channel-fixture.mjs";
import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

async function load(file, deps = {}) {
  if (file === "app/sitemap.ts") deps = { ...(await load("lib/domain/section-urls.ts")), ...deps };
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__sitemap_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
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

async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((n) => /^\d.*\.sql$/.test(n))
    .sort())
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  raw.exec(
    "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
  );
  raw.exec(
    "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES('course_live','org_tngo','firearms-101','instructor','live-course','Range Fundamentals','published')",
  );
  // D1 adapter used by the real Academy service (prepare → bind → all/first).
  const stmt = (sql, args = []) => ({
    bind: (...next) => stmt(sql, next),
    all: async () => ({
      results: raw
        .prepare(sql)
        .all(...args)
        .map((row) => ({ ...row })),
    }),
    first: async () => {
      const row = raw.prepare(sql).get(...args);
      return row ? { ...row } : null;
    },
  });
  const db = { prepare: (sql) => stmt(sql) };
  const d1 = await load("lib/server/academy-d1.ts", {
    getD1: () => db,
    AcademyLearnerInputError: Error,
  });
  const service = await load("lib/server/academy-public.ts", {
    getD1: () => db,
    listD1PublishedCourses: d1.listD1PublishedCourses,
  });
  return { raw, service };
}

test("sitemap reuses real publication gates and excludes unpublished/private records", async () => {
  const { raw, service } = await fixture();
  try {
    assert.deepEqual(await service.listPublishedAcademyCourseSlugs(), [{ slug: "live-course" }]);
    // A draft course never becomes discoverable.
    raw.exec(
      "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES('course_draft','org_tngo','firearms-101','instructor','private-draft','Private draft','draft')",
    );
    assert.deepEqual(await service.listPublishedAcademyCourseSlugs(), [{ slug: "live-course" }]);
    raw.exec("UPDATE courses SET status='archived' WHERE id='course_live'");
    assert.deepEqual(await service.listPublishedAcademyCourseSlugs(), []);
  } finally {
    raw.close();
  }
});

test("sitemap canonicalizes, deduplicates and includes only public destinations supplied by eligibility services", async () => {
  const { default: sitemap } = await load("app/sitemap.ts", {
    listNewsSlugs: async () => ["monday-muse-2026-10-12"],
    getVerifiedFoundingBrandChannels: async () => [
      { channelPath: "/manufacturers/pof-usa" },
      { channelPath: "/manufacturers/pof-usa" },
    ],
    listPublishedAcademyCourseSlugs: async () => [{ slug: "approved & reviewed" }],
  });
  const entries = await sitemap();
  const urls = entries.map((e) => e.url);
  assert.equal(urls.length, new Set(urls).size);
  assert.ok(urls.includes("https://academy.tngo.tv/courses/approved%20%26%20reviewed"));
  assert.ok(urls.includes("https://tngo.tv/manufacturers/pof-usa/library"));
  assert.ok(
    urls.includes("https://tngo.tv/news") &&
      urls.includes("https://tngo.tv/news/monday-muse-2026-10-12"),
    "published news is discoverable",
  );
  for (const url of urls) {
    assert.ok(
      [
        "https://tngo.tv",
        "https://academy.tngo.tv",
        "https://brands.tngo.tv",
        "https://creators.tngo.tv",
      ].includes(new URL(url).origin),
    );
    assert.doesNotMatch(
      url,
      /studio|account|checkout|learn\/|academy\/library|preview|upcoming|activate|\/tv$/,
    );
  }
  const failed = await load("app/sitemap.ts", {
    listNewsSlugs: async () => ["monday-muse-2026-10-12"],
    getVerifiedFoundingBrandChannels: async () => {
      throw Error("Unavailable");
    },
    listPublishedAcademyCourseSlugs: async () => [],
  });
  await assert.rejects(
    () => failed.default(),
    /Unavailable/,
    "a failed eligibility query must not return stale or fabricated records",
  );
});

test("robots advertises the canonical sitemap and excludes private workflows while review noindex stays enforced", async () => {
  const { default: robots } = await load("app/robots.ts");
  const rules = robots();
  assert.equal(rules.sitemap, "https://tngo.tv/sitemap.xml");
  for (const path of [
    "/api/",
    "/studio",
    "/account",
    "/sign-in",
    "/activate",
    "/academy/learn/",
    "/academy/checkout/",
    "/academy/course-preview",
  ])
    assert.ok(rules.rules.disallow.includes(path));
  assert.match(
    await readFile(new URL("../worker/index.ts", import.meta.url), "utf8"),
    /headers.set\("x-robots-tag", "noindex, nofollow, noarchive, noimageindex"\)/,
  );
});

test("brand sitemap eligibility excludes inactive, unverified and incorrectly disclosed channels", async () => {
  const launchManufacturerChannels = ["pof-usa","archon-firearms","grayboe-rifle-stocks","hardy-rifles"].map(brandChannelFixture);
  const raw = new DatabaseSync(":memory:");
  try {
    raw.exec(
      "CREATE TABLE channels(id,slug,name,description,organization_id,channel_type,verification_status,publishing_status); CREATE TABLE channel_relationship_disclosures(channel_id,disclosure_kind,status,version,disclosure_text,organization_id); CREATE TABLE channel_public_profiles(channel_id,organization_id,published_json,status);",
    );
    for (const c of launchManufacturerChannels) {
      raw
        .prepare("INSERT INTO channels VALUES(?,?,?,?,?,?,?,?)")
        .run(c.slug, c.slug, c.name, "Fixture", "org_tngo", "manufacturer", "verified", "active");
      raw
        .prepare("INSERT INTO channel_relationship_disclosures VALUES(?,?,?,?,?,?)")
        .run(
          c.slug,
          "official_channel_authorship",
          "active",
          1,
          c.officialChannelDisclosure,
          "org_tngo",
        );
    }
    const db = {
      prepare: (sql) => ({
        bind: (...args) => ({ all: async () => ({ results: raw.prepare(sql).all(...args) }) }),
      }),
    };
    const brands = await load("lib/server/founding-brand-channels.ts", {
      getD1: () => db,
      launchManufacturerChannels,
      getPublishedBrandProfiles: async () => [],
    });
    assert.equal((await brands.getVerifiedFoundingBrandChannels()).length, 4);
    raw.exec(
      "UPDATE channels SET publishing_status='paused' WHERE slug='pof-usa'; UPDATE channels SET verification_status='pending' WHERE slug='archon-firearms'; UPDATE channel_relationship_disclosures SET disclosure_text='Incorrect' WHERE channel_id='grayboe-rifle-stocks';",
    );
    assert.deepEqual(
      (await brands.getVerifiedFoundingBrandChannels()).map((c) => c.slug),
      ["hardy-rifles"],
    );
  } finally {
    raw.close();
  }
});

test("Creators home keeps every Figma slot as a labelled placeholder and its two sign-up actions, including a catalogue outage", async () => {
  for (const state of ["empty", "failed"]) {
    const page = await load("app/creators/page.tsx", {
      React,
      Link: ({ children, ...props }) => React.createElement("a", props, children),
      CreatorBottomNav: () => null,
      SiteHeader: () => null,
      AgeGateBoundary: () => null,
      FrameFooter: () => null,
      CREATOR_SIGN_UP_PATH: "/creators/sign-up",
      getCreatorHomeRows: async () => {
        if (state === "failed") throw Error("Unavailable");
        return { channels: [], films: [], stories: [], flares: [] };
      },
      ...(await load("app/creators/creator-rows.tsx", { React })),
      ...(await (await import("./support/figma-layout-fixture.mjs")).creatorsPageDeps()),
    });
    const html = renderToStaticMarkup(await page.default());
    // Figma 191:159: "Get started" under the title and again at the foot of the page.
    assert.equal((html.match(/href="\/creators\/sign-up"/g) ?? []).length, 2);
    // Owner order (27 Oct): nothing hidden when empty; each slot shows its labelled placeholder.
    for (const kind of ["banner", "film", "story", "flare"])
      assert.match(html, new RegExp(`data-placeholder-kind="${kind}"`));
    assert.doesNotMatch(html, /tngo-icon/);
    assert.doesNotMatch(html, /Hardy|Carbon Hunter|enquire/);
  }
});

// Exercise the installed framework response path, not a hand-written serializer.
test("metadata route responses serialize canonical public XML and private robots exclusions", async () => {
  const { handleMetadataRouteRequest } =
    await import("../node_modules/vinext/dist/server/metadata-route-response.js");
  const launchManufacturerChannels = ["pof-usa","archon-firearms","grayboe-rifle-stocks","hardy-rifles"].map(brandChannelFixture);
  const sitemapModule = await load("app/sitemap.ts", {
    listNewsSlugs: async () => ["monday-muse-2026-10-12"],
    getVerifiedFoundingBrandChannels: async () => launchManufacturerChannels,
    listPublishedAcademyCourseSlugs: async () => [],
  });
  const robotsModule = await load("app/robots.ts");
  const metadataRoutes = [
    {
      type: "sitemap",
      servedUrl: "/sitemap.xml",
      contentType: "application/xml",
      isDynamic: true,
      module: sitemapModule,
    },
    {
      type: "robots",
      servedUrl: "/robots.txt",
      contentType: "text/plain",
      isDynamic: true,
      module: robotsModule,
    },
  ];
  const request = (cleanPathname) =>
    handleMetadataRouteRequest({
      metadataRoutes,
      cleanPathname,
      makeThenableParams: (params) => Promise.resolve(params),
    });
  const response = await request("/sitemap.xml");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^application\/xml/);
  assert.equal(response.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  const xml = await response.text();
  assert.match(xml, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const owned = [
    "/",
    "/watch",
    "/brands",
    "/shooting-sports",
    "/creators",
    ...launchManufacturerChannels.map((c) => c.channelPath),
  ];
  for (const path of owned) {
    const [, section, ...rest] = path.split("/");
    const expected = ["brands", "creators", "academy"].includes(section)
      ? "https://" + section + ".tngo.tv/" + rest.join("/")
      : "https://tngo.tv" + path;
    assert.ok(urls.includes(expected), path);
  }
  assert.equal(urls.length, new Set(urls).size);
  for (const url of urls) {
    assert.ok(
      [
        "https://tngo.tv",
        "https://academy.tngo.tv",
        "https://brands.tngo.tv",
        "https://creators.tngo.tv",
      ].includes(new URL(url).origin),
    );
    assert.doesNotMatch(
      url,
      /studio|account|checkout|learn\/|academy\/library|preview|upcoming|activate|\/tv$/,
    );
  }
  const robots = await request("/robots.txt");
  assert.equal(robots.status, 200);
  assert.match(robots.headers.get("content-type"), /^text\/plain/);
  const text = await robots.text();
  assert.match(text, /User-Agent: \*/i);
  assert.match(text, /Sitemap: https:\/\/tngo.tv\/sitemap.xml/);
  for (const path of robotsModule.default().rules.disallow)
    assert.ok(text.split("\n").includes(`Disallow: ${path}`), path);
  assert.equal(await request("/not-a-metadata-route"), null);
});

test("serialized sitemap does not fabricate catalogue entries on empty or failed eligibility", async () => {
  const { handleMetadataRouteRequest } =
    await import("../node_modules/vinext/dist/server/metadata-route-response.js");
  for (const state of ["empty", "brand-failed", "course-failed"]) {
    const routeModule = await load("app/sitemap.ts", {
      listNewsSlugs: async () => ["monday-muse-2026-10-12"],
      getVerifiedFoundingBrandChannels: async () => {
        if (state === "brand-failed") throw Error("Fixture eligibility failure");
        return [];
      },
      listPublishedAcademyCourseSlugs: async () => {
        if (state === "course-failed") throw Error("Fixture eligibility failure");
        return [];
      },
    });
    const request = () =>
      handleMetadataRouteRequest({
        metadataRoutes: [
          {
            type: "sitemap",
            servedUrl: "/sitemap.xml",
            contentType: "application/xml",
            isDynamic: true,
            module: routeModule,
          },
        ],
        cleanPathname: "/sitemap.xml",
        makeThenableParams: (params) => Promise.resolve(params),
      });
    if (state !== "empty") await assert.rejects(request, /Fixture eligibility failure/);
    else {
      const xml = await (await request()).text();
      assert.doesNotMatch(xml, /\/manufacturers\/|academy\.tngo\.tv\/courses\//);
      assert.match(xml, /<loc>https:\/\/tngo.tv\/watch<\/loc>/);
    }
  }
});
