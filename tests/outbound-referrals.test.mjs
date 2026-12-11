import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { load } from "./support/page-fixture.mjs";

const domain = await loadD1Module("lib/domain/outbound-link.ts");
const calendar = await loadD1Module("lib/domain/calendar.ts");
const { OutboundLink } = await load("app/outbound-link.tsx", {
  ...domain,
  createContext: React.createContext,
  useContext: React.useContext,
});

test("referrals use native anchors, preserve other parameters and fragments, and label only paid records", () => {
  const href = "https://partner.example/path?a=1&a=2&utm_campaign=old#about";
  const options = { href, section: "partner_directory" };
  const link = domain.outboundDestination(href, options);
  const url = new URL(link.href);
  assert.deepEqual(url.searchParams.getAll("a"), ["1", "2"]);
  assert.equal(url.searchParams.get("utm_source"), "tngo.tv");
  assert.equal(url.searchParams.get("utm_medium"), "referral");
  assert.deepEqual(url.searchParams.getAll("utm_campaign"), ["partner_directory"]);
  assert.equal(url.hash, "#about");
  for (const paidPlacement of [false, true]) {
    const html = renderToStaticMarkup(
      React.createElement(OutboundLink, { ...options, paidPlacement }, "Visit"),
    );
    assert.match(html, /target="_blank"/);
    assert.ok(html.includes('rel="' + (paidPlacement ? "noopener sponsored" : "noopener") + '"'));
    assert.doesNotMatch(html, /noreferrer|nofollow/);
  }
  for (const local of [
    "/brands",
    "mailto:info@example.org",
    "#about",
    "https://tngo.tv/news",
    "javascript:void(0)",
  ])
    assert.equal(domain.outboundDestination(local), null);
  assert.equal(
    domain.outboundDestination(href, { privateDestination: true, section: "billing" })
      .destination_url,
    "https://partner.example/",
  );
  const invitation = domain.outboundDestination("https://tour.example/register?code=team", {
    section: "event_calendar",
  });
  assert.equal(new URL(invitation.href).searchParams.get("utm_campaign"), "event_calendar");
  assert.equal(new URL(invitation.href).searchParams.get("code"), "team");
  const maps = calendar.eventDirections({ venueName: "Centre", location: "Town & County" });
  assert.equal(domain.outboundDestination(maps, options).href, maps);
  assert.equal(domain.outboundDestination(maps, options).link_type, "google_maps");
});

test("only production same-origin click requests populate D1 and owner exports aggregate the same rows", async (t) => {
  const { raw, db, deps } = await d1Fixture(t);
  const route = await loadD1Module("app/api/v1/analytics/outbound/route.ts", deps);
  const { referralCounts } = await loadD1Module("lib/server/outbound-referrals.ts", deps);
  const event = {
    id: "calendar-referrals-test",
    name: "Annual meeting",
    date: "2026-12-11",
    location: "Town",
    venueName: "City Hall",
    organizerUrl: "https://org.example/",
    organizerName: "Tour",
    registrationUrl: "https://registration.example/join?series=1",
  };
  raw
    .prepare(
      "INSERT INTO events(id,name,date,location,venue_name,organizer_name,organizer_url,registration_url,published,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,1,CURRENT_TIMESTAMP,'test')",
    )
    .run(
      event.id,
      event.name,
      event.date,
      event.location,
      event.venueName,
      event.organizerName,
      event.organizerUrl,
      event.registrationUrl,
    );
  const report = async () =>
    (await referralCounts(db)).find((row) => row.entity_id === "org.example");
  assert.equal((await report()).total_clicks, 0);
  const schema = calendar.eventSchema(event);
  assert.equal(schema.location.name, "City Hall");
  assert.equal(schema.location.address, "Town");
  assert.equal(schema.organizer.url, event.organizerUrl);
  const path = "/calendar/" + event.id;
  const post = (click, origin = "https://tngo.tv", from = origin) =>
    route.POST(
      new Request(origin + "/api/v1/analytics/outbound", {
        method: "POST",
        headers: { "content-type": "application/json", origin: from, referer: from + path },
        body: JSON.stringify(click),
      }),
    );
  const payload = (href, placement) => ({
    ...domain.outboundDestination(href, { section: "event_calendar", ...placement }),
    source_path: path,
    id: crypto.randomUUID(),
  });
  const registration = payload(event.registrationUrl, {
    entityId: event.id,
    linkType: "event_registration",
  });
  assert.equal((await post(registration, "https://preview.example")).status, 404);
  assert.equal((await post(registration, undefined, "https://foreign.example")).status, 403);
  assert.equal(
    (await post({ ...registration, destination_url: "https://wrong.example" })).status,
    400,
  );
  assert.equal((await post(registration)).status, 204);
  assert.equal((await post(registration)).status, 204);
  assert.equal((await post(payload(event.organizerUrl, {}))).status, 204);
  assert.equal(
    (await post(payload(calendar.eventDirections(event), { entityId: event.id }))).status,
    204,
  );
  const row = await report();
  assert.deepEqual(
    [row.website_clicks, row.registration_clicks, row.directions_clicks, row.total_clicks],
    [1, 1, 1, 3],
  );
  const recorded = raw.prepare("SELECT * FROM outbound_clicks WHERE id=?").get(registration.id);
  assert.equal(recorded.entity_name, event.name);
  assert.ok(recorded.created_at);
  const csvRequest = new Request("https://tngo.tv/api/studio/referrals?format=csv");
  const admin = async (auth) =>
    (
      await loadD1Module("app/api/studio/referrals/route.ts", {
        ...deps,
        requireStudioOwner: async () => auth,
      })
    ).GET(csvRequest);
  assert.equal((await admin({ response: new Response(null, { status: 403 }) })).status, 403);
  assert.match(
    await (await admin({})).text(),
    /"Organization","org.example","Tour","1","1","1","3"/,
  );
});

test("a trusted browser click opens a new tab with the origin Referer and posts one first-party event", async (t) => {
  // Intercept every request, including production-shaped origins. Nothing leaves the browser.
  const { build } = await import("esbuild");
  const { chromium } = await import("playwright");
  const { launchBrowser } = await import("./support/browser.mjs");
  const { outputFiles } = await build({
    stdin: {
      contents: `
    import React from "react"; import { createRoot } from "react-dom/client";
    import { OutboundLink } from "./app/outbound-link";
    createRoot(document.body).render(React.createElement(OutboundLink, {href:"https://org.example/tour?season=4#schedule",section:"event_calendar"}, "Tour website"));
  `,
      resolveDir: process.cwd(),
    },
    jsx: "automatic",
    bundle: true,
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: "block" });
  const clicks = [];
  let referer;
  await context.route("**/*", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.hostname === "org.example") referer = (await request.allHeaders()).referer;
    if (url.pathname === "/api/v1/analytics/outbound") {
      clicks.push(request.postDataJSON());
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><body></body>",
    });
  });
  const page = await context.newPage();
  await page.goto("https://tngo.tv/calendar/annual-meeting");
  await page.addScriptTag({ content: outputFiles[0].text });
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("link", { name: "Tour website" }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState();
  assert.equal(await popup.evaluate(() => window.opener), null);
  assert.equal(referer, "https://tngo.tv/");
  assert.deepEqual(
    clicks.map((c) => [c.entity_id, c.source_path, c.destination_url]),
    [["org.example", "/calendar/annual-meeting", popup.url()]],
  );
  const post = page.waitForRequest((request) => request.url().endsWith("/analytics/outbound"));
  await page.evaluate(() => {
    Object.defineProperty(navigator, "sendBeacon", { value: () => false });
  });
  await page.getByRole("link").click({ button: "middle" });
  assert.equal((await post).method(), "POST");
});

test("public outbound hrefs use the referral renderer", async () => {
  const fs = await import("node:fs/promises");
  const ts = (await import("typescript")).default;
  const violations = [];
  for (const file of (await fs.readdir("app", { recursive: true })).filter((name) =>
    name.endsWith(".tsx"),
  )) {
    const source = await fs.readFile("app/" + file, "utf8");
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(tree);
        if (tag === "a" || (tag === "Link" && source.includes('from "next/link"'))) {
          const href =
            node.attributes.properties
              .find((a) => a.name?.text === "href")
              ?.initializer?.getText(tree) ?? "";
          if (
            /https?:\/\/|(?:websiteUrl|organizerUrl|registrationUrl|destinationUrl|mapsUrl|directionsUrl|sponsor\.url|event\.link|profileUrl|storeSearchHref)\b/.test(
              href,
            )
          )
            violations.push(file + ": " + href);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  assert.deepEqual(violations, []);
});

test("brand totals start at zero and accept only a published destination of the named channel", async (t) => {
  const { raw, db, deps } = await d1Fixture(t);
  raw.exec(
    "INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('referral-channel','org_tngo','club','Sports Club','manufacturer','verified','active')",
  );
  const profile = {
    id: "referral-channel",
    name: "Sports Club",
    websiteUrl: "https://club.example",
    contact: { officialUrl: "" },
  };
  const service = await loadD1Module("lib/server/outbound-referrals.ts", {
    ...deps,
    getVerifiedBrandChannel: async (slug) => (slug === "club" ? profile : null),
  });
  const total = async () =>
    (await service.referralCounts(db)).find((row) => row.entity_id === "referral-channel")
      .total_clicks;
  assert.equal(await total(), 0);
  const click = (href) => ({
    ...domain.outboundDestination(href, {
      section: "brand_page",
      linkType: "brand_website",
      entityId: "channel:club",
      entityName: profile.name,
    }),
    id: crypto.randomUUID(),
    source_path: "/brands/club",
  });
  assert.equal(await service.recordOutboundClick(db, click("https://unrelated.example")), false);
  assert.equal(await service.recordOutboundClick(db, click(profile.websiteUrl)), true);
  assert.equal(await total(), 1);
});
