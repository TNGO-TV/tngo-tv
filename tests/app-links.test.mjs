import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

const links = await loadD1Module("lib/domain/app-links.ts");
const app = JSON.parse(await readFile(new URL("../mobile/app.json", import.meta.url), "utf8")).expo;

/** The Worker's own answer, before sign-in, access rules or rendering. */
async function served(path, init) {
  const { default: worker } = await load("worker/index.ts");
  return worker.fetch(new Request("https://tngo.tv" + path, init), {}, {});
}

test("Android can verify the app that opens invitation links", async () => {
  const response = await served("/.well-known/assetlinks.json");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^application\/json/);
  const [statement] = await response.json();
  assert.deepEqual(statement.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(statement.target.namespace, "android_app");
  assert.equal(statement.target.package_name, app.android.package);
  assert.ok(statement.target.sha256_cert_fingerprints.length);
  for (const fingerprint of statement.target.sha256_cert_fingerprints)
    assert.match(fingerprint, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test("the Apple file is valid JSON and names the app only with a real team ID", async () => {
  const response = await served("/.well-known/apple-app-site-association");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^application\/json/);
  assert.ok(Array.isArray((await response.json()).applinks.details));
  assert.deepEqual(links.appleAppSiteAssociation("").applinks.details, []);
  const [detail] = links.appleAppSiteAssociation("ABCDE12345").applinks.details;
  assert.deepEqual(detail.appIDs, [`ABCDE12345.${app.ios.bundleIdentifier}`]);
  assert.equal(detail.components[0]["/"], "/invite");
});

test("only reads of the two exact files are answered", () => {
  const answer = (path, init) => links.appLinkResponse(new Request("https://tngo.tv" + path, init));
  assert.equal(answer("/.well-known/assetlinks.json", { method: "HEAD" }).status, 200);
  assert.equal(answer("/.well-known/assetlinks.json", { method: "POST" }), null);
  assert.equal(answer("/.well-known/other"), null);
  assert.equal(answer("/"), null);
});
