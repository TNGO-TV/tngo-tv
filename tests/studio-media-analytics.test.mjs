import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
const { createStudioMediaAnalytics } = await load("lib/server/studio-media-analytics.ts");
test("view totals use bound channel values and filter to owned media ids", async () => {
  const reader = createStudioMediaAnalytics(
    { projectId: "123", personalApiKey: "local-secret" },
    async (url, options) => {
      assert.equal(url, "https://us.posthog.com/api/projects/123/query/");
      const body = JSON.parse(options.body);
      assert.equal(body.query.values.channel_slug, "brand");
      assert.ok(!body.query.query.includes("brand'"));
      return Response.json({
        results: [
          ["mine", 12],
          ["foreign", 999],
          ["invalid", -1],
        ],
      });
    },
  );
  const views = await reader.views("brand", ["mine", "invalid"]);
  assert.equal(views.available, true);
  assert.deepEqual([...views.counts], [["mine", 12]]);
  const missing = await createStudioMediaAnalytics({}, () => {
    throw Error("must not call provider");
  }).views("brand", ["mine"]);
  assert.equal(missing.available, false);
  assert.equal(missing.counts.size, 0);
  const failed = await createStudioMediaAnalytics(
    { projectId: "123", personalApiKey: "local-secret" },
    async () => new Response(null, { status: 403 }),
  ).views("brand", ["mine"]);
  assert.equal(failed.available, false);
});
