import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// The production TSX runs with controlled React hooks, HTTP responses and time.
// Native browser rendering remains separate acceptance.
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const file = ts.createSourceFile(
    relative,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = file.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(file))
    .join("\n");
  const key = `__newsletter_panel_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
        jsxFactory: "h",
        jsxFragmentFactory: "Fragment",
      },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const h = (type, props, ...children) => ({ type, props: { ...props, children } });
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node !== "object") return [node];
  return [node, ...walk(node.props.children)];
}
const textOf = (node) =>
  walk(node)
    .filter((value) => typeof value === "string" || typeof value === "number")
    .join(" ");
const element = (tree, type, predicate = () => true) =>
  walk(tree).find((node) => node?.type === type && predicate(node));
const button = (tree, text) => element(tree, "button", (node) => textOf(node) === text);
const domain = await load("lib/domain/newsletter-preferences.ts", {});
const scope = "a".repeat(64);
const preference = (subscribed = false, overrides = {}) => ({
  accountUserId: "trigger:user_a",
  version: subscribed ? 1 : 0,
  subscribed,
  updatedAt: subscribed ? "2026-10-07T12:00:00.000Z" : null,
  preferenceScope: scope,
  ...overrides,
});
const receipt = (status = "subscribed", replayed = false) => ({
  preferenceId: "fixture",
  externalId: "fixture",
  status,
  version: 1,
  replayed,
});
async function harness(initialProps = {}) {
  const stores = new Map(),
    pendingEffects = [],
    requests = [],
    timers = new Map();
  let active,
    rendered,
    tree,
    timerId = 0;
  let props = {
    accountId: "trigger:user_a",
    email: "person@example.test",
    sessionId: "session-a",
    ...initialProps,
  };
  const useState = (initialValue) => {
    const store = active,
      index = store.cursor++;
    if (!(index in store.slots))
      store.slots[index] = typeof initialValue === "function" ? initialValue() : initialValue;
    return [
      store.slots[index],
      (value) => {
        store.slots[index] = typeof value === "function" ? value(store.slots[index]) : value;
      },
    ];
  };
  const useRef = (value) => useState(() => ({ current: value }))[0];
  const useCallback = (callback, deps) => {
    const store = active,
      index = store.cursor++,
      previous = store.slots[index];
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i])))
      store.slots[index] = { deps, callback };
    return store.slots[index].callback;
  };
  const useEffect = (effect, deps) => {
    const store = active,
      index = store.cursor++,
      previous = store.effects[index];
    if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i])))
      pendingEffects.push(() => {
        previous?.cleanup?.();
        store.effects[index] = { deps, cleanup: effect() };
      });
  };
  const component = await load("app/account/newsletter-preferences.tsx", {
    ...domain,
    h,
    Fragment: "fragment",
    useState,
    useRef,
    useCallback,
    useEffect,
    AbortController,
    crypto,
    setTimeout: (callback) => {
      const id = ++timerId;
      timers.set(id, callback);
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    fetch: (url, options) =>
      new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
  });
  const cleanup = (store) => store.effects.forEach((effect) => effect.cleanup?.());
  function expand(node, path = "root") {
    if (Array.isArray(node)) return node.map((child, index) => expand(child, `${path}/${index}`));
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") {
      const id = `${path}/${node.type.name}:${node.props.key ?? ""}`;
      if (!stores.has(id)) stores.set(id, { slots: [], effects: [], cursor: 0 });
      rendered.add(id);
      active = stores.get(id);
      active.cursor = 0;
      const output = node.type(node.props);
      return expand(output, id);
    }
    return {
      ...node,
      props: { ...node.props, children: expand(node.props.children, `${path}/${node.type}`) },
    };
  }
  function render() {
    rendered = new Set();
    tree = expand(component.NewsletterPreferences(props));
    for (const [id, store] of stores)
      if (!rendered.has(id)) {
        cleanup(store);
        stores.delete(id);
      }
    pendingEffects.splice(0).forEach((run) => run());
    return tree;
  }
  const flush = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    return render();
  };
  return {
    render,
    flush,
    requests,
    setProps(value) {
      props = { ...props, ...value };
      return render();
    },
    response(index, data, status = 200) {
      requests[index].resolve({
        status,
        ok: status >= 200 && status < 300,
        json: async () => data,
      });
      return flush();
    },
    fail(index) {
      requests[index].reject(new Error("network unavailable"));
      return flush();
    },
    click(label) {
      const node = button(tree, label);
      assert.ok(node, `Missing button ${label}`);
      assert.ok(!node.props.disabled, `${label} must be enabled`);
      node.props.onClick();
      return render();
    },
    consent(checked = true) {
      const node = element(tree, "input");
      assert.ok(node);
      assert.equal(node.props.type, "checkbox");
      assert.ok(!node.props.disabled);
      node.props.onChange({ target: { checked } });
      return render();
    },
    expire() {
      for (const [id, callback] of [...timers]) {
        timers.delete(id);
        callback();
      }
      return render();
    },
    get tree() {
      return tree;
    },
    close() {
      for (const store of stores.values()) cleanup(store);
      stores.clear();
    },
  };
}

test("subscribing requires unchecked explicit consent and never sends an editable email", async () => {
  const ui = await harness();
  try {
    ui.render();
    assert.match(textOf(ui.tree), /Checking your email preference/);
    assert.equal(element(ui.tree, "input"), undefined);
    assert.equal(ui.requests[0].url, "/api/v1/newsletter-preferences");
    assert.equal(ui.requests[0].options.cache, "no-store");
    await ui.response(0, preference());
    assert.match(textOf(ui.tree), /Unsubscribed/);
    assert.equal(element(ui.tree, "input").props.checked, false);
    assert.equal(button(ui.tree, "Subscribe to updates").props.disabled, true);
    ui.consent();
    ui.click("Subscribe to updates");
    assert.equal(ui.requests[1].options.method, "POST");
    assert.deepEqual(JSON.parse(ui.requests[1].options.body), {
      subscribed: true,
      consentConfirmed: true,
      preferenceScope: scope,
      expectedVersion: 0,
    });
    assert.ok(ui.requests[1].options.headers["idempotency-key"]);
    assert.equal(JSON.stringify(ui.requests[1].options).includes("person@example.test"), false);
    assert.doesNotMatch(textOf(ui.tree), /Current preference/);
    await ui.response(1, receipt());
    assert.equal(ui.requests.length, 3);
    assert.equal(ui.requests[2].options.method, undefined);
    assert.doesNotMatch(textOf(ui.tree), /Current preference/);
    await ui.response(2, preference(true));
    assert.match(textOf(ui.tree), /Current preference:.*Subscribed/);
    assert.ok(button(ui.tree, "Unsubscribe"));
    assert.equal(element(ui.tree, "input"), undefined);
  } finally {
    ui.close();
  }
});

test("unsubscribe requires an explicit action and an old receipt never overrides the latest GET", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, preference(true));
    ui.click("Unsubscribe");
    assert.deepEqual(JSON.parse(ui.requests[1].options.body), {
      subscribed: false,
      consentConfirmed: false,
      preferenceScope: scope,
      expectedVersion: 1,
    });
    await ui.response(1, receipt("subscribed", true));
    assert.doesNotMatch(textOf(ui.tree), /Current preference/);
    await ui.response(2, preference(false, { updatedAt: "2026-10-07T12:30:00.000Z" }));
    assert.match(textOf(ui.tree), /Unsubscribed/);
    assert.equal(element(ui.tree, "input").props.checked, false);
    assert.equal(button(ui.tree, "Subscribe to updates").props.disabled, true);
  } finally {
    ui.close();
  }
});

test("retrying earlier subscription after a later unsubscribe shows the current unsubscribe", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, preference());
    ui.consent();
    ui.click("Subscribe to updates");
    await ui.fail(1);
    ui.click("Retry same request");
    assert.equal(ui.requests[2].options.body, ui.requests[1].options.body);
    assert.equal(
      ui.requests[2].options.headers["idempotency-key"],
      ui.requests[1].options.headers["idempotency-key"],
    );
    await ui.response(2, receipt("subscribed", true));
    assert.doesNotMatch(textOf(ui.tree), /Current preference/);
    await ui.response(3, preference(false, { updatedAt: "2026-10-07T12:30:00.000Z" }));
    assert.match(textOf(ui.tree), /Unsubscribed/);
    assert.match(textOf(ui.tree), /latest saved preference is shown/);
    assert.equal(button(ui.tree, "Retry same request"), undefined);
  } finally {
    ui.close();
  }
});

test("ambiguous saves freeze the exact scope, body and idempotency key, even after checking current state", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, preference());
    ui.consent();
    ui.click("Subscribe to updates");
    const original = ui.requests[1].options;
    await ui.fail(1);
    assert.match(textOf(ui.tree), /save result is unconfirmed/);
    assert.equal(element(ui.tree, "input"), undefined);
    ui.click("Refresh preference");
    await ui.response(2, preference(false, { preferenceScope: "b".repeat(64) }));
    assert.equal(button(ui.tree, "Subscribe to updates"), undefined);
    ui.click("Retry same request");
    assert.equal(ui.requests[3].options.body, original.body);
    assert.equal(
      ui.requests[3].options.headers["idempotency-key"],
      original.headers["idempotency-key"],
    );
  } finally {
    ui.close();
  }
});

test("scope conflict requires fresh GET and new explicit consent before a new request key", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, preference());
    ui.consent();
    ui.click("Subscribe to updates");
    await ui.response(1, { error: { code: "PREFERENCE_SCOPE_CHANGED" } }, 409);
    assert.match(textOf(ui.tree), /account or preference changed/);
    assert.equal(button(ui.tree, "Retry same request"), undefined);
    ui.click("Refresh preference");
    await ui.response(2, preference(false, { preferenceScope: "b".repeat(64) }));
    assert.equal(element(ui.tree, "input").props.checked, false);
    assert.equal(button(ui.tree, "Subscribe to updates").props.disabled, true);
    ui.consent();
    ui.click("Subscribe to updates");
    assert.equal(JSON.parse(ui.requests[3].options.body).preferenceScope, "b".repeat(64));
    assert.notEqual(
      ui.requests[3].options.headers["idempotency-key"],
      ui.requests[1].options.headers["idempotency-key"],
    );
  } finally {
    ui.close();
  }
});

test("accepted save with failed verification offers read retry without resubmitting the mutation", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, preference());
    ui.consent();
    ui.click("Subscribe to updates");
    await ui.response(1, receipt());
    await ui.fail(2);
    assert.doesNotMatch(textOf(ui.tree), /Current preference/);
    assert.equal(button(ui.tree, "Retry same request"), undefined);
    ui.click("Refresh preference");
    assert.equal(ui.requests[3].options.method, undefined);
    await ui.response(3, preference(true));
    assert.match(textOf(ui.tree), /Subscribed/);
    assert.equal(ui.requests.filter((request) => request.options.method === "POST").length, 1);
  } finally {
    ui.close();
  }
});

test("malformed and wrong-account GET responses never render a preference or enable changes", async () => {
  for (const value of [
    null,
    preference(false, { accountUserId: "trigger:user_other" }),
    preference(false, { preferenceScope: "invalid" }),
    preference(false, { subscribed: "yes" }),
    preference(false, { version: -1 }),
    preference(false, { version: undefined }),
    preference(false, { updatedAt: "invalid" }),
  ]) {
    const ui = await harness();
    try {
      ui.render();
      await ui.response(0, value);
      assert.match(textOf(ui.tree), /could not be loaded safely/);
      assert.doesNotMatch(textOf(ui.tree), /Current preference/);
      assert.equal(element(ui.tree, "input"), undefined);
      assert.equal(button(ui.tree, "Subscribe to updates"), undefined);
    } finally {
      ui.close();
    }
  }
});

test("account and session changes discard consent and reject late reads or saves", async () => {
  const ui = await harness();
  try {
    ui.render();
    ui.setProps({ accountId: "trigger:user_b" });
    assert.equal(ui.requests[0].options.signal.aborted, true);
    await ui.response(0, preference(true));
    assert.doesNotMatch(textOf(ui.tree), /Current preference/);
    await ui.response(1, preference(false, { accountUserId: "trigger:user_b" }));
    ui.consent();
    ui.click("Subscribe to updates");
    ui.setProps({ accountId: "trigger:next" });
    assert.equal(ui.requests[2].options.signal.aborted, true);
    await ui.response(2, receipt());
    assert.equal(ui.requests.length, 4);
    await ui.response(3, preference(false, { accountUserId: "trigger:next" }));
    assert.equal(element(ui.tree, "input").props.checked, false);
    ui.consent();
    ui.setProps({ sessionId: "session-b" });
    assert.equal(element(ui.tree, "input"), undefined);
    await ui.response(4, preference(false, { accountUserId: "trigger:next" }));
    assert.equal(element(ui.tree, "input").props.checked, false);
    assert.equal(button(ui.tree, "Retry same request"), undefined);
  } finally {
    ui.close();
  }
});

test("timed-out saves preserve retry identity and late responses cannot publish stale state", async () => {
  const ui = await harness();
  try {
    ui.render();
    ui.expire();
    assert.equal(ui.requests[0].options.signal.aborted, true);
    ui.click("Refresh preference");
    await ui.response(1, preference());
    ui.consent();
    ui.click("Subscribe to updates");
    ui.expire();
    assert.match(textOf(ui.tree), /save timed out/);
    ui.click("Retry same request");
    assert.equal(ui.requests[3].options.body, ui.requests[2].options.body);
    assert.equal(
      ui.requests[3].options.headers["idempotency-key"],
      ui.requests[2].options.headers["idempotency-key"],
    );
    await ui.response(2, receipt());
    assert.equal(ui.requests.length, 4);
    await ui.response(3, receipt());
    await ui.response(4, preference(true));
    assert.match(textOf(ui.tree), /Current preference:.*Subscribed/);
  } finally {
    ui.close();
  }
});

test("authentication failures and absent identity do not expose change controls", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, { error: { code: "AUTHENTICATION_REQUIRED" } }, 401);
    assert.match(textOf(ui.tree), /Sign in with your verified account/);
    assert.equal(button(ui.tree, "Subscribe to updates"), undefined);
    assert.equal(element(ui.tree, "input"), undefined);
  } finally {
    ui.close();
  }
  const absent = await harness({ sessionId: "" });
  try {
    absent.render();
    assert.equal(absent.requests.length, 0);
  } finally {
    absent.close();
  }
});

test("a stale form version cannot silently renew consent after a newer opt-out", async () => {
  const ui = await harness();
  try {
    ui.render();
    await ui.response(0, preference(false, { version: 2 }));
    ui.consent();
    ui.click("Subscribe to updates");
    assert.equal(JSON.parse(ui.requests[1].options.body).expectedVersion, 2);
    await ui.response(1, { error: "PREFERENCE_VERSION_CHANGED" }, 409);
    assert.equal(button(ui.tree, "Retry same request"), undefined);
    assert.equal(button(ui.tree, "Subscribe to updates"), undefined);
    ui.click("Refresh preference");
    await ui.response(2, preference(false, { version: 3, updatedAt: "2026-10-07T13:00:00.000Z" }));
    assert.equal(element(ui.tree, "input").props.checked, false);
    assert.equal(button(ui.tree, "Subscribe to updates").props.disabled, true);
    ui.consent();
    ui.click("Subscribe to updates");
    assert.equal(JSON.parse(ui.requests[3].options.body).expectedVersion, 3);
    assert.notEqual(
      ui.requests[3].options.headers["idempotency-key"],
      ui.requests[1].options.headers["idempotency-key"],
    );
  } finally {
    ui.close();
  }
});
