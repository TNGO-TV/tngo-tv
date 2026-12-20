import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";

const flush = () => new Promise((resolve) => setImmediate(resolve));
async function component({ session = true } = {}) {
  const file = "app/brands/brand-follow.tsx";
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const cells = [],
    effects = [],
    layouts = [],
    requests = [],
    redirects = [];
  let cursor = 0;
  let accountId = session ? "trigger:first" : null;
  function enqueue(queue, effect, dependencies) {
    const i = cursor++,
      previous = cells[i];
    if (
      previous &&
      dependencies.every((value, index) => Object.is(value, previous.dependencies[index]))
    )
      return;
    queue.push(() => {
      previous?.cleanup?.();
      cells[i] = { dependencies, cleanup: effect() };
    });
  }
  const deps = {
    React,
    useState(initial) {
      const i = cursor++;
      if (!(i in cells)) cells[i] = typeof initial === "function" ? initial() : initial;
      return [
        cells[i],
        (value) => {
          cells[i] = typeof value === "function" ? value(cells[i]) : value;
        },
      ];
    },
    useRef(initial) {
      const i = cursor++;
      if (!(i in cells)) cells[i] = { current: initial };
      return cells[i];
    },
    useEffect: (effect, dependencies) => enqueue(effects, effect, dependencies),
    useLayoutEffect: (effect, dependencies) => enqueue(layouts, effect, dependencies),
    fetch(url, init = {}) {
      return new Promise((resolve) => requests.push({ url, init, resolve }));
    },
    window: { location: { assign: (url) => redirects.push(url) } },
    customerSessionAccountId: () => accountId,
    subscribeCustomerSession: () => () => {},
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
  };
  const key = "__brand_follow_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const { BrandFollow } = await import(
    "data:text/javascript;base64," + Buffer.from(js).toString("base64")
  );
  delete globalThis[key];
  return {
    requests,
    redirects,
    setAccount(value) {
      accountId = value;
    },
    render(slug = "pof-usa", deferPassive = false) {
      cursor = 0;
      const button = BrandFollow({ slug });
      layouts.splice(0).forEach((effect) => effect());
      if (!deferPassive) effects.splice(0).forEach((effect) => effect());
      return button;
    },
    flushEffects() {
      effects.splice(0).forEach((effect) => effect());
    },
  };
}

test("late initial follow read cannot overwrite a completed follow or unfollow", async () => {
  const ui = await component();
  ui.render().props.onClick();
  assert.equal(ui.requests[1].init.method, "PUT");
  ui.requests[1].resolve(Response.json({ following: true }));
  await flush();
  assert.equal(ui.render().props.children, "Following");
  ui.requests[0].resolve(Response.json({ following: false }));
  await flush();
  assert.equal(ui.render().props.children, "Following");
  ui.render().props.onClick();
  assert.equal(ui.requests[2].init.method, "DELETE");
  ui.requests[2].resolve(Response.json({ following: false }));
  await flush();
  assert.equal(ui.render().props.children, "Follow");
});

test("slug changes reject stale reads, writes and sign-in redirects", async () => {
  for (const status of [200, 401, 500]) {
    const ui = await component();
    ui.render().props.onClick();
    assert.equal(ui.render().props.disabled, true);
    assert.equal(ui.render("hardy-rifles").props.disabled, false);
    ui.requests[2].resolve(Response.json({ following: false }));
    await flush();
    ui.requests[0].resolve(Response.json({ following: true }));
    ui.requests[1].resolve(Response.json({ following: true }, { status }));
    await flush();
    const current = ui.render("hardy-rifles");
    assert.equal(current.props.children, "Follow");
    assert.equal(current.props.disabled, false);
    assert.deepEqual(ui.redirects, []);
    current.props.onClick();
    assert.equal(ui.requests[3].url, "/api/account/brands/hardy-rifles/follow");
    assert.equal(ui.requests[3].init.method, "PUT");
  }
});

test("a failed write preserves Retry and suppresses duplicate clicks before rerender", async () => {
  const ui = await component(),
    button = ui.render();
  button.props.onClick();
  button.props.onClick();
  assert.equal(ui.requests.length, 2);
  ui.requests[1].resolve(Response.json({}, { status: 500 }));
  await flush();
  assert.equal(ui.render().props.children, "Retry");
  assert.equal(ui.render().props.disabled, false);
  ui.requests[0].resolve(Response.json({ following: true }));
  await flush();
  assert.equal(ui.render().props.children, "Retry");
  ui.render().props.onClick();
  ui.requests[2].resolve(Response.json({ following: true }));
  await flush();
  assert.equal(ui.render().props.children, "Following");
});

test("current anonymous follow retains the existing sign-in return path", async () => {
  const ui = await component();
  ui.render("hardy-rifles").props.onClick();
  ui.requests[1].resolve(Response.json({}, { status: 401 }));
  await flush();
  assert.deepEqual(ui.redirects, ["/sign-in?return_to=%2Fbrands%2Fhardy-rifles"]);
});

test("a signed-out visitor makes no follow read; the first click still leads to sign in", async () => {
  const ui = await component({ session: false });
  const button = ui.render("hardy-rifles");
  assert.equal(ui.requests.length, 0);
  button.props.onClick();
  assert.equal(ui.requests.length, 1);
  assert.equal(ui.requests[0].init.method, "PUT");
  ui.requests[0].resolve(Response.json({}, { status: 401 }));
  await flush();
  assert.deepEqual(ui.redirects, ["/sign-in?return_to=%2Fbrands%2Fhardy-rifles"]);
});

test("old unauthorized mutation cannot redirect after a new slug commits but before passive cleanup", async () => {
  const ui = await component();
  ui.render().props.onClick();
  ui.render("hardy-rifles", true);
  ui.requests[1].resolve(Response.json({}, { status: 401 }));
  await flush();
  assert.deepEqual(ui.redirects, []);
  ui.flushEffects();
  assert.equal(ui.render("hardy-rifles").props.children, "Follow");
});

test("late Trigger status starts the follow read and account changes reject stale writes", async () => {
  const ui = await component({ session: false });
  ui.render();
  assert.equal(ui.requests.length, 0);
  ui.setAccount("trigger:first");
  ui.render();
  assert.equal(ui.requests.length, 1);
  ui.requests[0].resolve(Response.json({ following: true }));
  await flush();
  assert.equal(ui.render().props.children, "Following");
  ui.render().props.onClick();
  assert.equal(ui.requests[1].init.method, "DELETE");
  ui.setAccount("trigger:second");
  ui.render(undefined, true);
  ui.requests[1].resolve(Response.json({}, { status: 401 }));
  await flush();
  assert.deepEqual(ui.redirects, []);
  ui.flushEffects();
  assert.equal(ui.render().props.children, "Follow");
  ui.requests[2].resolve(Response.json({ following: false }));
  await flush();
  assert.equal(ui.render().props.children, "Follow");
  ui.render().props.onClick();
  assert.equal(ui.requests[3].init.method, "PUT");
  ui.setAccount(null);
  ui.render();
  ui.requests[3].resolve(Response.json({ following: true }));
  await flush();
  assert.equal(ui.render().props.children, "Follow");
  assert.deepEqual(ui.redirects, []);
});
