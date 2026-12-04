import assert from "node:assert/strict";
import test from "node:test";
import { articleFrameBindings, bind, layout } from "./support/figma-layout-fixture.mjs";

test("related headlines identify the article series and preserve mixed-series and empty rows", async () => {
  const frames = await layout("news--_slug");
  const { articleBindings } = await articleFrameBindings();
  const article = {
    slug: "edition",
    series: "monday-muse",
    headline: "Edition",
    editionDate: "2026-10-12",
  };
  for (const device of ["phone", "desktop", "tv"]) {
    const tree = bind.frameTree(frames[device]);
    const section = tree.section("More news");
    const heading = tree.textNamed(section, "More news");
    const read = (related) =>
      articleBindings(frames, { article, related, share: null, body: null })[device];
    assert.equal(read([article])[heading.id].text, "More from Monday MUSE");
    assert.equal(read([])[heading.id].text, "More from Monday MUSE");
    assert.equal(
      read([{ ...article, series: "sport" }])[heading.id]?.text ?? heading.text,
      "More news",
    );
    assert.ok(tree.find(section, "Tile").length > 0);
  }
});
