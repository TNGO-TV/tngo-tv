import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("a signed-out reader following the latest-news link reaches the published article or the news page", async () => {
  const { routeAccess } = await loadD1Module("lib/domain/access.ts");
  const { articlePath } = await load("lib/domain/news.ts");
  const request = new Request("https://tngo.tv/news/latest");
  assert.equal(routeAccess(new URL(request.url).pathname, "GET"), "visitor");
  for (const [latest, destination] of [
    [null, "/news"],
    [{ slug: "published-headline" }, "/news/published-headline"],
  ]) {
    const { GET } = await load("app/news/latest/route.ts", {
      articlePath,
      getLatestHeadlineArticle: async () => latest,
    });
    const response = await GET(request);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), new URL(destination, request.url).href);
  }
});
