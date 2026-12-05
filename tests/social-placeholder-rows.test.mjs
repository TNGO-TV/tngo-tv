import test from "node:test";
import assert from "node:assert/strict";
import { bind, layout, load } from "./support/figma-layout-fixture.mjs";

test("empty Story rows retain the approved tiles and populated rows link only to returned records", async () => {
  const frames = await layout("social--bunker");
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

test("a profile type fills the Social settings label while fixed interface copy stays literal", async () => {
  const frames = await layout("social--settings");
  const { bindIdentity, kit } = await load("app/social/frame-kit.ts");
  for (const device of bind.DEVICES) {
    const tree = bind.frameTree(frames[device]);
    const changes = new Map();
    const put = (node, props) => {
      if (node) changes.set(node.id, props);
    };
    const helpers = kit(tree, put, device);
    const account = tree.section("Account settings");
    const label = tree.textNamed(account, "Label");
    bindIdentity(helpers, account, put, { id: "profile", type: "viewer", name: "Alex" });
    assert.equal(changes.get(label.id).text, "Viewer");
    assert.equal(changes.get(label.id).cmsText, true);
    bindIdentity(helpers, account, put, { name: "Loading", label: "Loading" });
    assert.equal(changes.get(label.id).cmsText, false);
  }
});
