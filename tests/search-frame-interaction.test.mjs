import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { load } from "./support/figma-layout-fixture.mjs";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function walk(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, predicate, out);
    return out;
  }
  if (predicate(node)) out.push(node);
  if (node.props?.children) walk(node.props.children, predicate, out);
  return out;
}

test("SearchApp renders native matte broadcast charcoal search input and triggers debounced search on focus", async () => {
  const states = [];
  let index = 0;
  let effect;
  const { SearchApp } = await load("app/search/search-app.tsx", {
    SEARCH_TABS: ["all", "films"],
    hasCustomerSession: () => true,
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

  const tree = SearchApp();
  assert.equal(effect(), undefined, "no debounced search before focus");

  const inputs = walk(tree, (el) => el.type === "input");
  assert.equal(inputs.length, 1);
  const input = inputs[0];
  assert.equal(input.props.type, "search");
  assert.equal(input.props["aria-label"], "Search TNGO");

  const tabButtons = walk(tree, (el) => el.type === "button" && "aria-pressed" in (el.props ?? {}));
  assert.equal(tabButtons.length, 2);

  input.props.onFocus();
  index = 0;
  SearchApp();
  const cancelSearch = effect();
  assert.equal(typeof cancelSearch, "function");
  cancelSearch();
});

test("Search route uses matte broadcast charcoal without FigmaLayoutView", () => {
  const appSrc = read("app/search/search-app.tsx");
  const pageSrc = read("app/search/page.tsx");

  assert.match(appSrc, /tngo-search-r1/);
  assert.doesNotMatch(appSrc, /FigmaLayoutView|figma-layouts/);
  assert.doesNotMatch(pageSrc, /<SiteHeader/);
  assert.match(pageSrc, /AgeGateBoundary/);
});
