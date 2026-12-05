import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["worker/section-hosts.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
});
const { sectionRequest, publicSectionLink, sectionDocument } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);
for (const [section, deep] of [
  ["academy", "courses/one"],
  ["brands", "hardy-rifles/library"],
  ["creators", "one"],
]) {
  const origin = "https://" + section + ".tngo.tv";
  test(section + " root and nested URLs retain the real host for access checks", () => {
    for (const path of ["/", "/" + deep]) {
      const result = sectionRequest(new Request(origin + path + "?a=1"));
      assert.equal(result.url, origin + "/" + section + (path === "/" ? "" : path) + "?a=1");
      assert.equal(
        publicSectionLink(new URL(result.url).pathname, new URL(result.url)),
        origin + path,
      );
    }
    const rendered = new URL(origin + "/" + section);
    assert.equal(publicSectionLink("/", rendered), "https://tngo.tv/");
    assert.equal(publicSectionLink("/account", rendered), "https://tngo.tv/account");
    assert.equal(publicSectionLink("https://other.example/", rendered), "https://other.example/");
    assert.equal(
      sectionRequest(new Request(origin + "/sign-in")).headers.get("location"),
      "https://tngo.tv/sign-in",
    );
  });
  test(section + " preserves the exact request on API writes and asset reads", () => {
    for (const req of [
      new Request(origin + "/api/write", { method: "POST", body: "body", headers: { origin } }),
      new Request(origin + "/brands/logo.webp"),
    ])
      assert.equal(sectionRequest(req), req);
  });
}
test("creator signup stays in the section while shared sign-in reaches the apex", () => {
  assert.equal(
    sectionRequest(new Request("https://creators.tngo.tv/sign-up")).url,
    "https://creators.tngo.tv/creators/sign-up",
  );
  const write = sectionRequest(
    new Request("https://creators.tngo.tv/sign-in", { method: "POST", body: "form" }),
  );
  assert.equal(write.status, 405);
  assert.equal(write.headers.get("location"), null);
});

test(
  "built Worker serves section homepages on production hostnames",
  { timeout: 120000 },
  async (t) => {
    const { publicWorker } = await import("./helpers/public-worker.mjs");
    const runtime = await publicWorker(t);
    for (const name of ["academy", "brands", "creators"]) {
      const origin = "https://" + name + ".tngo.tv";
      const response = await runtime.dispatchFetch(origin + "/?source=entry", {
        headers: { accept: "text/html" },
        redirect: "manual",
      });
      assert.equal(response.status, 200, origin);
      const html = await response.text();
      for (const asset of [
        "/favicon.svg?v=20261008",
        "/icons/apple-touch-icon.png?v=20261008",
        "/manifest.webmanifest",
      ]) {
        assert.ok(html.includes('href="' + asset + '"'), name + " owns " + asset);
        assert.ok(
          !html.includes('href="https://tngo.tv' + asset + '"'),
          name + " does not request cross-origin icons",
        );
      }
      assert.ok(
        html.includes('rel="canonical" href="' + origin + '/"') ||
          html.includes('href="' + origin + '/" rel="canonical"'),
        origin,
      );
    }
  },
);

test("a join redirect from Creator sign-up reaches the account form without looping", () => {
  const page = new URL("https://creators.tngo.tv/creators/sign-up");
  const denied = Response.redirect(new URL("/sign-up?return_to=%2Fcreators%2Fsign-up", page), 307);
  const routed = sectionDocument(denied, page);
  assert.equal(routed.status, 307);
  assert.equal(
    routed.headers.get("location"),
    "https://tngo.tv/sign-up?return_to=%2Fcreators%2Fsign-up",
  );
});

test("Flight prefetches for other sections and shared routes retain same-origin access checks", () => {
  for (const path of ["/search.rsc", "/legal.rsc", "/academy/library.rsc"]) {
    const r = new Request("https://creators.tngo.tv" + path);
    assert.equal(sectionRequest(r), r);
  }
  const rootFlight = new Request("https://creators.tngo.tv/", { headers: { rsc: "1" } });
  assert.equal(sectionRequest(rootFlight).url, "https://creators.tngo.tv/creators");
  assert.equal(
    sectionRequest(new Request("https://creators.tngo.tv/sign-up.rsc")).url,
    "https://creators.tngo.tv/creators/sign-up.rsc",
  );
  const shared = sectionRequest(new Request("https://creators.tngo.tv/search"));
  assert.equal(shared.headers.get("location"), "https://tngo.tv/search");
});

test("Studio tools win path collisions and preserve origin, query and access classification", () => {
  const host = "https://studio.tngo.tv";
  for (const path of [
    "/",
    "/accounts",
    "/brand-access",
    "/brands",
    "/brands/capacity",
    "/academy",
    "/news",
    "/brand-access.rsc",
    "/brands.rsc",
  ]) {
    const result = sectionRequest(new Request(host + path + "?a=1"));
    assert.equal(result.url, host + "/studio" + (path === "/" ? "" : path) + "?a=1");
  }
  const write = new Request(host + "/api/studio/brands", { method: "POST", body: "{}" });
  assert.equal(sectionRequest(write), write);
  const from = new URL(host + "/studio/brand-access");
  assert.equal(publicSectionLink("/studio/brands", from), host + "/brands");
  assert.equal(
    sectionDocument(
      Response.redirect(new URL("/sign-in?return_to=%2Fstudio%2Fbrand-access", from)),
      from,
    ).headers.get("location"),
    "https://tngo.tv/sign-in?return_to=%2Fstudio%2Fbrand-access",
  );
});

test("short section URLs select the same account provider as their rendered application routes", async () => {
  const { outputFiles } = await build({
    entryPoints: ["lib/domain/public-browsing.ts"],
    bundle: true,
    write: false,
    format: "esm",
  });
  const { publicBrowsingPage } = await import(
    "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
  );
  for (const [host, path, expected] of [
    ["brands", "/hardy-rifles", true],
    ["brands", "/grayboe-rifle-stocks/library", true],
    ["studio", "/", false],
    ["studio", "/brands", false],
    ["academy", "/teach", false],
    ["academy", "/courses/one", true],
    ["creators", "/onboarding", false],
  ]) {
    assert.equal(publicBrowsingPage(path, "https://" + host + ".tngo.tv"), expected);
    assert.equal(publicBrowsingPage("/" + host + (path === "/" ? "" : path), ""), expected);
  }
});
