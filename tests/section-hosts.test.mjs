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
const { sectionRequest, publicSectionLink } = await import(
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
