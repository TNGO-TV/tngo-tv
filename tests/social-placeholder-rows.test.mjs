import test from "node:test";
import assert from "node:assert/strict";
import { bind, layout, load } from "./support/figma-layout-fixture.mjs";

test("empty Story rows retain the approved tiles and populated rows link only to returned records", async () => {
  const frames = await layout("social");
  const { bindTileRow, kit } = await load("app/social/frame-kit.ts");
  for (const device of bind.DEVICES) {
    const changes = new Map();
    const put = (node, props) => changes.set(node.id, props);
    const tree = bind.frameTree(frames[device]);
    const helpers = kit(tree, put, device);
    const row = tree.section("Row / Story");
    const template = tree.children(row)[0];
    assert.ok(template);
    bindTileRow(put, row, []);
    assert.equal(changes.has(row.id), false);
    const record = helpers.copy(template, "story-id", (set) =>
      set(template, { href: "/social/stories/story-id" }),
    );
    bindTileRow(put, row, [record]);
    assert.deepEqual(changes.get(row.id).list, [record]);
    assert.equal(record.bindings[template.id].href, "/social/stories/story-id");
  }
});
