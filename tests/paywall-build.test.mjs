import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Parser } from "htmlparser2";
import { publicWorker } from "./helpers/public-worker.mjs";

// Checks on the current build only. The one-off comparison with the live build is done at review.
const root = fileURLToPath(new URL("../", import.meta.url));
const client = join(root, "dist/client");
const family = (file) => file.replace(/^.*\//, "").replace(/-[\w-]{8}\.js$/, ".js");
// Client chunks that only the enabled join flow may load.
const joinFlow = new Set(["checkout-button.js", "paywall.js"]);

test(
  "paywall-on build: no access chunk, navigation route map, join-flow chunk enabled on visitor pages",
  { timeout: 240000 },
  async (t) => {
    const manifest = JSON.parse(await readFile(join(client, ".vite/manifest.json"), "utf8"));
    const chunks = Object.values(manifest);
    const files = await readdir(join(client, "assets"));
    assert.ok(!files.some((file) => family(file) === "access.js"), "standalone access chunk");

    const navigation = chunks.find((chunk) => chunk.name === "visitor-navigation");
    assert.ok(navigation, "visitor-navigation chunk missing");
    const code = await readFile(join(client, navigation.file), "utf8");
    for (const route of ["/creators/onboarding", "/account/billing", "/sign-up"])
      assert.ok(code.includes(route), "navigation route map missing " + route);

    const byURL = new Map(chunks.map((chunk) => ["/" + chunk.file, chunk]));
    const runtime = await publicWorker(t, {
      TNGO_CLERK_ENABLED: "true",
      CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.tngo.tv$").toString("base64"),
      CLERK_SECRET_KEY: "sk_test_fixture",
    });
    // /account is signed-in only; under PAYWALL_ENFORCED=true a visitor is sent to /sign-up.
    const account = await runtime.dispatchFetch("https://tngo.tv/account", {
      headers: { accept: "text/html" },
      redirect: "manual",
    });
    assert.equal(account.status, 307, "/account");
    assert.match(account.headers.get("location"), /\/sign-up\b/, "/account");
    for (const path of ["/", "/sign-up", "/sign-in"]) {
      const response = await runtime.dispatchFetch("https://tngo.tv" + path, {
        headers: { accept: "text/html" },
        redirect: "manual",
      });
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get("content-type"), /text\/html/, path);
      const referenced = new Set();
      let inScript = false;
      new Parser({
        onopentag(name, attrs) {
          if (name === "link" && attrs.rel?.split(/\s+/).includes("modulepreload"))
            referenced.add(attrs.href);
          if (name === "script") {
            inScript = true;
            if (attrs.src?.startsWith("/assets/")) referenced.add(attrs.src);
          }
        },
        ontext(value) {
          if (inScript)
            for (const match of value.matchAll(/import\(\s*["'](\/assets\/[^"']+\.js)["']\s*\)/g))
              referenced.add(match[1]);
        },
        onclosetag(name) {
          if (name === "script") inScript = false;
        },
      }).end(await response.text());
      assert.ok(referenced.size, path + ": expected modulepreloads and a browser entry");

      const seen = new Set();
      let hasJoinFlow = false;
      const visit = (chunk) => {
        assert.ok(chunk, path + ": referenced client chunk missing from manifest");
        if (seen.has(chunk.file)) return;
        seen.add(chunk.file);
        if (joinFlow.has(family(chunk.file))) hasJoinFlow = true;
        for (const key of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])])
          visit(manifest[key]);
      };
      for (const href of referenced) visit(byURL.get(href));
      if (path === "/" || path === "/sign-up") {
        assert.ok(hasJoinFlow, path + " should include the enabled join-flow chunk");
      }
    }
  },
);
