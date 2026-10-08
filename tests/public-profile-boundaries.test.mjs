import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
for (const [kind, route] of [["Creator", "app/creators/[slug]/page.tsx"], ["Personal", "app/viewers/[slug]/page.tsx"]]) {
  test(kind + " slug is not a public identity or permission to render private profile data", async () => {
    const page = await load(route, { notFound: () => { const error = new Error("NOT_FOUND"); error.status = 404; throw error; } });
    for (const slug of ["unknown", "real-account-name", "member@example.test", "<script>"]) {
      assert.throws(() => page.default({ params: Promise.resolve({ slug }) }), error => error.status === 404);
    }
  });
}
