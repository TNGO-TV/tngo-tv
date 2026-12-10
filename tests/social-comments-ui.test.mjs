import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import React from "react";
import ts from "typescript";

async function commentsHarness() {
  const extract = async (filename, name) => {
    const source = await readFile(new URL("../" + filename, import.meta.url), "utf8");
    const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
    const fn = ast.statements.find(
      (node) => ts.isFunctionDeclaration(node) && node.name?.text === name,
    );
    assert.ok(fn, "Exercise actual production " + name);
    return fn.getText(ast);
  };
  const source =
    (await extract("app/social/social-data.tsx", "useSocialData")) +
    "\n" +
    (await extract("app/social/community-screens.tsx", "CommentsScreen"));
  const hooks = [],
    requests = [],
    reads = [];
  let cursor = 0,
    dirty = true,
    effects = [],
    tree;
  const deps = {
    React,
    Link: "a",
    DataState: "data-state",
    FlareCard: "flare-card",
    ReportButton: "report-button",
    Avatar: "avatar",
    timeAgo: () => "now",
    document: { getElementById: () => ({ focus() {} }) },
    useState: (initial) => {
      const i = cursor++;
      if (!(i in hooks)) hooks[i] = typeof initial === "function" ? initial() : initial;
      return [
        hooks[i],
        (next) => {
          const value = typeof next === "function" ? next(hooks[i]) : next;
          if (!Object.is(value, hooks[i])) {
            hooks[i] = value;
            dirty = true;
          }
        },
      ];
    },
    useRef: (initial) => {
      const i = cursor++;
      if (!(i in hooks)) hooks[i] = { current: initial };
      return hooks[i];
    },
    useEffect: (callback, dependencies) => {
      const i = cursor++,
        previous = hooks[i];
      if (
        !previous ||
        dependencies.some((value, index) => !Object.is(value, previous.dependencies[index]))
      ) {
        hooks[i] = { dependencies };
        effects.push(() => {
          previous?.cleanup?.();
          hooks[i].cleanup = callback();
        });
      }
    },
    fetch: (path, options) =>
      new Promise((resolve) =>
        reads.push({
          path,
          options,
          resolve: (value) => resolve({ ok: true, json: async () => value }),
        }),
      ),
    Icon: () => null,
    ICONS: new Proxy({}, { get: () => "" }),
    socialApi: (path, payload) =>
      new Promise((resolve, reject) =>
        requests.push({ path, payload: structuredClone(payload), resolve, reject }),
      ),
  };
  const key = "__comments_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = deps;
  const output = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${source}`,
    {
      fileName: "comments.tsx",
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  let CommentsScreen;
  try {
    ({ CommentsScreen } = await import(
      "data:text/javascript;base64," + Buffer.from(output).toString("base64")
    ));
  } finally {
    delete globalThis[key];
  }
  const render = () => {
    let cycles = 0;
    do {
      assert.ok(cycles++ < 20, "Hooks settle");
      dirty = false;
      cursor = 0;
      tree = CommentsScreen({ targetId: "flare-one", me: { id: "me" } });
      const pending = effects;
      effects = [];
      for (const effect of pending) effect();
    } while (dirty);
    return tree;
  };
  const walk = (node) =>
    !node || typeof node !== "object"
      ? []
      : [node, ...React.Children.toArray(node.props?.children).flatMap(walk)];
  const elements = () => walk(render());
  const comments = ["one", "two"].map((id) => ({
    id,
    profile_id: id,
    parent_id: null,
    name: id,
    body: id,
    status: "active",
    created_at: "2026-10-24T00:00:00Z",
    hit: 0,
    miss: 0,
    mine: null,
  }));
  const drain = async () => {
    await new Promise((resolve) => setImmediate(resolve));
    render();
  };
  render();
  reads[0].resolve({ comments });
  reads[1].resolve({});
  await drain();
  return {
    requests,
    reads,
    drain,
    comments,
    form: () => elements().find((node) => node.type === "form"),
    submit: (form) =>
      (form ?? elements().find((node) => node.type === "form")).props.onSubmit({
        preventDefault() {},
      }),
    edit: (value) =>
      elements()
        .find((node) => node.type === "textarea")
        .props.onChange({ target: { value } }),
    body: () => elements().find((node) => node.type === "textarea").props.value,
    reply: (index) =>
      elements()
        .filter((node) => node.type === "button" && node.props.children === "Reply")
        [index].props.onClick(),
    cancel: () =>
      elements()
        .find((node) => node.type === "button" && node.props.children === "Cancel reply")
        .props.onClick(),
    replying: () =>
      elements().some((node) => node.type === "button" && node.props.children === "Cancel reply"),
    data: () => elements().find((node) => node.type === "data-state").props.data,
    alert: () => elements().find((node) => node.props?.role === "alert")?.props.children ?? "",
  };
}

test("Comments preserves a newer body and reply across the actual hook reload null interval", async () => {
  const h = await commentsHarness();
  h.edit("First comment");
  h.reply(0);
  const first = h.submit();
  h.edit("New unsent draft");
  h.reply(1);
  assert.deepEqual(h.requests[0].payload, {
    targetType: "flare",
    targetId: "flare-one",
    parentId: "one",
    body: "First comment",
  });
  h.requests[0].resolve({ ok: true });
  await first;
  assert.equal(h.data(), null, "Actual useSocialData cleanup clears rows while loading");
  assert.equal(h.reads.length, 3, "Successful write refreshes comments");
  assert.equal(h.body(), "New unsent draft");
  assert.equal(h.replying(), true);
  h.reads[2].resolve({ comments: h.comments });
  await h.drain();
  assert.equal(h.body(), "New unsent draft");
  const second = h.submit();
  assert.equal(h.requests[1].payload.parentId, "two");
  assert.equal(h.requests[1].payload.body, "New unsent draft");
  h.requests[1].resolve({ ok: true });
  await second;
  assert.equal(h.body(), "");
  assert.equal(h.replying(), false, "Unchanged successful snapshot clears body and reply");
});

test("Comments preserves reply-only edits and cancel transitions while a write is pending", async () => {
  for (const transition of ["reply", "cancel"]) {
    const h = await commentsHarness();
    h.edit("Same body");
    h.reply(0);
    const first = h.submit();
    if (transition === "reply") h.reply(1);
    else h.cancel();
    h.requests[0].resolve({ ok: true });
    await first;
    assert.equal(h.body(), "Same body");
    assert.equal(h.replying(), transition === "reply");
    h.reads[2].resolve({ comments: h.comments });
    await h.drain();
    const next = h.submit();
    assert.equal(h.requests[1].payload.parentId, transition === "reply" ? "two" : null);
    h.requests[1].resolve({ ok: true });
    await next;
  }
});

test("Comments blocks duplicate in-flight submits and retains newer edits on failure for intentional retry", async () => {
  const h = await commentsHarness();
  h.edit("First");
  const form = h.form();
  const first = h.submit(form),
    duplicate = h.submit(form);
  const count = h.requests.length;
  h.edit("Retry draft");
  h.reply(1);
  for (const request of h.requests) request.reject(new Error("WRITE_FAILED"));
  await Promise.all([first, duplicate]);
  assert.equal(count, 1);
  assert.equal(h.body(), "Retry draft");
  assert.equal(h.replying(), true);
  assert.equal(h.alert(), "WRITE FAILED");
  assert.equal(h.reads.length, 2, "Failed write does not refresh rows");
  const retry = h.submit();
  assert.equal(h.requests[1].payload.body, "Retry draft");
  assert.equal(h.requests[1].payload.parentId, "two");
  h.requests[1].resolve({ ok: true });
  await retry;
  assert.equal(h.body(), "");
  assert.equal(h.replying(), false);
});
