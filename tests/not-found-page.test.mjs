// Page not found: a document request to an address outside the route map renders the drawn
// page with status 404; data, API and Flight requests keep the plain answer.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getCustomerContext, withCustomerContext } from "../lib/server/customer-context.ts";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { FigmaLayoutView, bind, layout } from "./support/figma-layout-fixture.mjs";
import { load } from "./helpers/studios-fixture.mjs";
import { NOT_FOUND_PAGE, isDocumentRequest } from "./support/page-recovery-module.mjs";

const origin = "https://tngo.tv";
const html = { accept: "text/html" };

test("the page shows the copy-deck wording, one recovery link and the Foundation header home links", async () => {
  const frames = await layout("page-not-found");
  const bindings = bind.bindDevices(frames, (tree, set) => {
    set(
      tree.descendants(tree.root).find((node) => node.name === "Go home"),
      { href: "/", label: "Go home" },
    );
  });
  const markup = renderToStaticMarkup(
    React.createElement(FigmaLayoutView, { layouts: frames, bindings }),
  );
  for (const text of ["Off target.", "This page doesn&#x27;t exist.", "Go home"])
    assert.ok(markup.includes(text), text);
  assert.ok(!markup.includes("PAGE NOT FOUND"));
  const homeLinks = [...markup.matchAll(/<a [^>]*href="\/"[^>]*>/g)].map(([tag]) => tag);
  assert.equal(homeLinks.length, 3);
  assert.equal(homeLinks.filter((tag) => tag.includes('aria-label="Go home"')).length, 1);
  for (const node of ["I510:11247;61:96", "I510:11247;61:98", "459:8982"]) {
    assert.ok(
      homeLinks.some((tag) => tag.includes(`data-figma-node="${node}"`)),
      node,
    );
  }
  const page = await readFile("app/page-not-found/page.tsx", "utf8");
  assert.match(page, /robots: \{ index: false, follow: false \}/);
});

test("only whole-page requests count as documents", async () => {
  const yes = (path, headers = html, method = "GET") =>
    isDocumentRequest(new Request(origin + path, { method, headers }));
  assert.equal(yes("/nope"), true);
  assert.equal(yes("/nope", { "sec-fetch-dest": "document" }), true);
  assert.equal(yes("/nope", { accept: "*/*" }), false);
  assert.equal(yes("/nope", html, "HEAD"), false);
  assert.equal(yes("/api/nope"), false);
  assert.equal(yes("/_vinext/nope"), false);
  assert.equal(yes("/nope.rsc"), false);
  assert.equal(yes("/nope?_rsc=1"), false);
  assert.equal(yes("/nope", { ...html, rsc: "1" }), false);
});

for (const enforced of [false, true]) {
  test(`Worker renders the page for unlisted documents with paywall ${enforced ? "on" : "off"}`, async () => {
    const { routeAccess } = await loadD1Module("lib/domain/access.ts", {
      PAYWALL_ENFORCED: enforced,
    });
    assert.equal(routeAccess("/page-not-found"), "visitor");
    const seen = [];
    const { default: worker } = await load("worker/index.ts", {
      ...(await load("lib/server/edge-signals.ts")),
      PAYWALL_ENFORCED: enforced,
      routeAccess,
      isPublicPageRequest: () => false,
      anonymousPageRequest: () => true,
      triggersNewsSync: () => false,
      isIndexableNewsPath: () => false,
      applySecurityHeaders: () => {},
      withPageRecovery: (_request, next) => next(),
      NOT_FOUND_PAGE,
      isDocumentRequest,
      handleCustomerAuthentication: (_request, _env, next) =>
        withCustomerContext({ user: null, clerkSessionPresent: false }, next),
      enforceRouteAccess: async (request, required) => {
        assert.ok(getCustomerContext());
        return required ? null : new Response("Not Found", { status: 404 });
      },
      ownerBackup: () => null,
      handler: {
        fetch: (request) => {
          const path = new URL(request.url).pathname;
          seen.push(path);
          // notFound() in a listed route: the framework's plain-text 404, or a route's own page.
          if (path === "/news/unknown-article")
            return new Response("Not Found", {
              status: 404,
              headers: { "content-type": "text/plain;charset=UTF-8" },
            });
          if (path === "/brands/unknown-brand")
            return new Response("brand not found", {
              status: 404,
              headers: { "content-type": "text/html; charset=utf-8" },
            });
          return new Response("page", {
            status: 200,
            headers: { "content-type": "text/html" },
          });
        },
      },
    });
    const send = async (path, headers = html) => {
      seen.length = 0;
      const response = await worker.fetch(new Request(origin + path, { headers }), {}, {});
      return { status: response.status, rendered: [...seen] };
    };
    assert.deepEqual(await send("/unknown-route"), { status: 404, rendered: ["/page-not-found"] });
    assert.deepEqual(await send("/a/b/c/"), { status: 404, rendered: ["/page-not-found"] });
    assert.deepEqual(await send("/page-not-found"), { status: 404, rendered: ["/page-not-found"] });
    assert.deepEqual(await send("/advertise"), { status: 200, rendered: ["/advertise"] });
    // notFound() inside a listed route: the plain-text answer is replaced by the drawn page;
    // a route's own designed not-found page stays.
    assert.deepEqual(await send("/news/unknown-article"), {
      status: 404,
      rendered: ["/news/unknown-article", "/page-not-found"],
    });
    assert.deepEqual(await send("/brands/unknown-brand"), {
      status: 404,
      rendered: ["/brands/unknown-brand"],
    });
    assert.deepEqual(await send("/news/unknown-article", { accept: "*/*" }), {
      status: 404,
      rendered: ["/news/unknown-article"],
    });
    // Not documents: the application (or the gate when on) answers as before.
    const plain = enforced ? { status: 404, rendered: [] } : null;
    assert.deepEqual(
      await send("/unknown-route", { accept: "*/*" }),
      plain ?? { status: 200, rendered: ["/unknown-route"] },
    );
    assert.deepEqual(
      await send("/api/unknown-route"),
      plain ?? { status: 200, rendered: ["/api/unknown-route"] },
    );
    assert.deepEqual(
      await send("/unknown-route.rsc"),
      plain ?? { status: 200, rendered: ["/unknown-route.rsc"] },
    );
  });
}
