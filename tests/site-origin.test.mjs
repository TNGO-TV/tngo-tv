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

test("service entries reach their canonical role-gated destinations without loops", () => {
  const destinations = {
    "studio.tngo.tv": "/studio",
    "creators.tngo.tv": "/channel-studio",
    "brands.tngo.tv": "/brand-studio",
  };
  for (const [host, path] of Object.entries(destinations)) {
    for (const method of ["GET", "HEAD"]) {
      const response = serviceEntryRedirect(
        new Request(`https://${host}/?source=entry`, { method }),
      );
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), `https://tngo.tv${path}?source=entry`);
      assert.equal(serviceEntryRedirect(new Request(response.headers.get("location"))), null);
    }
    const nested = serviceEntryRedirect(
      new Request(`https://${host}/sign-in?redirect_url=%2Fstudio`),
    );
    assert.equal(nested.headers.get("location"), "https://tngo.tv/sign-in?redirect_url=%2Fstudio");
    assert.equal(
      serviceEntryRedirect(
        new Request(`https://${host}/api/write`, { method: "POST", body: "private" }),
      ).status,
      405,
    );
  }
  for (const host of [
    "tngo.tv",
    "tngo-tv-other.zenas-capetown.chatgpt.site",
    "studio.tngo.tv.evil.test",
    "ads.tngo.tv",
  ]) {
    assert.equal(serviceEntryRedirect(new Request(`https://${host}/`)), null);
  }
});
