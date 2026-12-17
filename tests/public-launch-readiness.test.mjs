import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
const indexing = await load(
  "lib/domain/public-indexing.ts",
  await load("lib/domain/public-browsing.ts"),
);
test("indexing is default off and launch only opens canonical public paths", () => {
  for (const value of [undefined, "", "false", "1", "TRUE"]) {
    assert.equal(indexing.publicRobots(value).index, false);
    assert.equal(indexing.indexablePublicRequest("tngo.tv", "/news", value), false);
  }
  for (const path of ["/", "/watch", "/brands/example", "/academy", "/news", "/shop"])
    assert.equal(indexing.indexablePublicRequest("tngo.tv", path, "true"), true);
  for (const path of [
    "/api/health",
    "/account",
    "/studio",
    "/channel-studio",
    "/shop/checkout",
    "/academy/learn/private",
  ])
    assert.equal(indexing.indexablePublicRequest("tngo.tv", path, "true"), false);
  assert.equal(indexing.indexablePublicRequest("evil.invalid", "/news", "true"), false);
  assert.equal(indexing.publicRobots("true").index, true);
});
test("field validation links errors and guidance only when present", async () => {
  const { fieldValidation } = await load("lib/domain/form-validation.ts");
  assert.deepEqual(fieldValidation("email", "Enter an email", "email-hint"), {
    id: "email",
    "aria-invalid": true,
    "aria-describedby": "email-hint email-error",
  });
  assert.deepEqual(fieldValidation("email"), {
    id: "email",
    "aria-invalid": undefined,
    "aria-describedby": undefined,
  });
});
test("all requested routes have named loading states and respect reduced motion", async () => {
  for (const path of ["watch", "brands/[slug]", "academy", "news", "shop", "studio"])
    assert.match(await readFile(`app/${path}/loading.tsx`, "utf8"), /RouteLoading/);
  assert.match(await readFile("app/ui/route-loading.css", "utf8"), /prefers-reduced-motion/);
});
test("public Web Vitals are anonymous, key-gated and strip URL query/fragment data", async () => {
  const source = await readFile("app/analytics/site-analytics.tsx", "utf8");
  assert.match(
    source,
    /publicBrowsingPage\(window.location.pathname\)\s*\?\s*\{ web_vitals: true \}/,
  );
  assert.match(source, /person_profiles: "never"/);
  assert.match(source, /persistence: "memory"/);
  assert.match(source, /ip: false/);
  assert.match(source, /!config.enabled/);
  assert.match(source, /safe.origin \+ safe.pathname/);
  assert.match(source, /event.event !== "\$web_vitals"/);
});
