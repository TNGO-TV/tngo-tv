import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
const source = await readFile(new URL("../worker/site-origin.ts", import.meta.url), "utf8");
const code = transpileFixture(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { serviceEntryRedirect } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);
test("requested hosts stay in place, including the Clerk production host", () => {
  for (const url of [
    "https://tngo.tv/account",
    "https://tngo.tv/account?return_to=%2Facademy%2Flibrary",
    "https://tngo.tv/",
    "https://tngo.tv/academy",
    "https://tngo.tv/account",
    "https://tngo.tv/brands",
    "https://tngo.tv/brands/hardy-rifles",
    "https://tngo.tv/brands/hardy-rifles/library",
  ]) {
    for (const method of ["GET", "HEAD"])
      assert.equal(serviceEntryRedirect(new Request(url, { method })), null);
  }
});
test("retired manufacturer routes have no worker redirect aliases", async () => {
  assert.doesNotMatch(source, /manufacturers|legacyWebsiteRedirect/);
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /legacyWebsiteRedirect/);
});

test("old Studio bookmarks redirect only documents to the matching workspace URL", () => {
  for (const path of ["/studio", "/studio/", "/studio/brand-access", "/studio/brands/capacity"]) {
    const url = new URL(path + "?tab=one", "https://tngo.tv");
    for (const method of ["GET", "HEAD"]) {
      const res = serviceEntryRedirect(new Request(url, { method }));
      assert.equal(res.status, 307);
      const destination = "https://studio.tngo.tv" + (path.slice(7) || "/") + "?tab=one";
      assert.equal(res.headers.get("location"), destination);
      assert.equal(serviceEntryRedirect(new Request(destination)), null);
    }
    assert.equal(serviceEntryRedirect(new Request(url, { method: "POST" })), null);
    assert.equal(serviceEntryRedirect(new Request(url, { headers: { rsc: "1" } })), null);
  }
});
