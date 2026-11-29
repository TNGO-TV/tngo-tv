import assert from "node:assert/strict";
import test from "node:test";
import { bind, FigmaLayoutView, layout, load } from "./support/figma-layout-fixture.mjs";

test("focusing the search field opens the results controls on each device", async () => {
  const states = [];
  let index = 0;
  let effect;
  const { SearchApp } = await load("app/search/search-app.tsx", {
    ...bind,
    FigmaLayoutView,
    layouts: await layout("search"),
    SEARCH_TABS: ["all", "films"],
    useEffect(callback) {
      effect = callback;
    },
    useState(initial) {
      const slot = index++;
      states[slot] ??= initial;
      return [
        states[slot],
        (value) => {
          states[slot] = value;
        },
      ];
    },
  });
  for (const device of ["phone", "desktop", "tv"]) {
    states.length = 0;
    index = 0;
    const resting = SearchApp().props;
    assert.equal(resting.overlay, undefined);
    assert.equal(effect(), undefined, "no debounced search before focus");
    const input = Object.values(resting.bindings[device]).find(
      (binding) => binding.element?.type === "input",
    ).element;
    assert.equal(input.props.type, "search");
    assert.ok(input.props["aria-label"]);
    assert.equal(
      Object.values(resting.bindings[device]).find((binding) => binding.element === input).covered,
      false,
    );
    assert.equal(input.props.placeholder, undefined);
    input.props.onFocus();
    index = 0;
    const focused = SearchApp().props;
    assert.equal(focused.overlay.label, "Search results");
    assert.ok(focused.overlay.nodes[device]);
    const cancelSearch = effect();
    assert.equal(typeof cancelSearch, "function");
    cancelSearch();
    input.props.onChange({ target: { value: "calendar" } });
    index = 0;
    const typed = SearchApp().props;
    const prompt = typed.layouts[device].nodes.find(
      (node) => node.text === "Films, courses, news…",
    );
    assert.equal(typed.bindings[device][prompt.id].text, "");
  }
});
