import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import React from "react";
import ts from "typescript";

async function settingsHarness() {
  const filename = "app/social/community-screens.tsx";
  const source = await readFile(new URL("../" + filename, import.meta.url), "utf8");
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true);
  const component = ast.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === "SettingsForm",
  );
  assert.ok(component, "Exercise the actual production SettingsForm");
  const hooks = [],
    requests = [];
  let cursor = 0,
    reloads = 0;
  const value = {
    privacy: "public",
    revision: "initial",
    deletionReady: false,
    settings: { comments: "everyone", notifications: {} },
    blocks: [],
  };
  const deps = {
    React,
    Link: "a",
    useCustomerSessionEnabled: () => false,
    useState: (initial) => {
      const i = cursor++;
      if (!(i in hooks)) hooks[i] = typeof initial === "function" ? initial() : initial;
      return [
        hooks[i],
        (next) => {
          hooks[i] = typeof next === "function" ? next(hooks[i]) : next;
        },
      ];
    },
    useRef: (initial) => {
      const i = cursor++;
      if (!(i in hooks)) hooks[i] = { current: initial };
      return hooks[i];
    },
    socialApi: (path, payload) =>
      new Promise((resolve, reject) =>
        requests.push({ path, payload: structuredClone(payload), resolve, reject }),
      ),
  };
  const key = "__settings_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = deps;
  const output = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\nexport ${component.getText(ast)}`,
    {
      fileName: filename,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  let SettingsForm;
  try {
    ({ SettingsForm } = await import(
      "data:text/javascript;base64," + Buffer.from(output).toString("base64")
    ));
  } finally {
    delete globalThis[key];
  }
  const props = {
    value,
    reload: () => {
      reloads++;
    },
  };
  const render = () => {
    cursor = 0;
    return SettingsForm(props);
  };
  const walk = (node) =>
    !node || typeof node !== "object"
      ? []
      : [node, ...React.Children.toArray(node.props?.children).flatMap(walk)];
  const elements = () => walk(render());
  return {
    requests,
    props,
    render,
    submit: (form) => (form ?? render()).props.onSubmit({ preventDefault() {} }),
    selects: () => elements().filter((node) => node.type === "select"),
    toggles: () =>
      elements().filter((node) => node.type === "input" && node.props.type === "checkbox"),
    status: () => elements().find((node) => node.props?.role === "status")?.props.children ?? "",
    saveDisabled: () =>
      elements().find((node) => node.type === "button" && node.props.children === "Save changes")
        .props.disabled,
    reloads: () => reloads,
  };
}

test("Settings keeps edits made during a delayed successful save visibly unsaved until their own write", async () => {
  for (const edit of ["privacy", "comments", "notification"]) {
    const h = await settingsHarness();
    h.toggles()[0].props.onChange({ target: { checked: false } });
    const first = h.submit();
    assert.equal(h.saveDisabled(), true);
    if (edit === "privacy") h.selects()[0].props.onChange({ target: { value: "followers" } });
    if (edit === "comments") h.selects()[1].props.onChange({ target: { value: "followers" } });
    if (edit === "notification") h.toggles()[1].props.onChange({ target: { checked: false } });
    h.requests[0].resolve({ ok: true, revision: "next" });
    await first;
    assert.deepEqual(h.requests[0].payload, {
      expectedRevision: "initial",
      notifications: { follow: false },
    });
    assert.equal(h.status(), "Unsaved changes", edit + " was edited after the submitted snapshot");
    assert.equal(
      h.reloads(),
      0,
      "Save must not trigger useSocialData null/unmount and destroy the editor",
    );
    // An unrelated parent rerender must not discard the new draft.
    h.props.value = { ...h.props.value, privacy: "public" };
    const second = h.submit();
    assert.equal(h.requests.length, 2);
    assert.equal(h.requests[1].payload.expectedRevision, "next");
    assert.equal(h.requests[1].payload.notifications?.follow, undefined);
    if (edit === "privacy") assert.equal(h.requests[1].payload.privacy, "followers");
    if (edit === "comments") assert.equal(h.requests[1].payload.comments, "followers");
    if (edit === "notification") {
      assert.equal(h.requests[1].payload.notifications.comment, false);
      assert.equal(h.requests[1].payload.notifications.reply, false);
    }
    h.requests[1].resolve({ ok: true, revision: "final" });
    await second;
    assert.equal(h.status(), "Saved");
    assert.equal(h.reloads(), 0);
    h.selects()[0].props.onChange({ target: { value: "private" } });
    assert.equal(h.status(), "", "Saved must clear when the next draft changes");
  }
});

test("Settings retains the latest draft after failure and does not issue duplicate pending writes", async () => {
  const h = await settingsHarness();
  h.toggles()[0].props.onChange({ target: { checked: false } });
  const form = h.render();
  const first = h.submit(form),
    duplicate = h.submit(form);
  const initialRequests = h.requests.length;
  h.selects()[0].props.onChange({ target: { value: "followers" } });
  for (const request of h.requests) request.reject(new Error("SAVE_UNAVAILABLE"));
  await Promise.all([first, duplicate]);
  assert.equal(initialRequests, 1, "One submitted snapshot may be in flight at a time");
  assert.equal(h.selects()[0].props.value, "followers");
  assert.equal(h.status(), "SAVE UNAVAILABLE");
  assert.equal(h.saveDisabled(), false);
  assert.equal(h.reloads(), 0);
  const retry = h.submit();
  assert.deepEqual(h.requests[1].payload, {
    expectedRevision: "initial",
    notifications: { follow: false },
    privacy: "followers",
  });
  assert.equal(h.requests[1].payload.privacy, "followers");
  h.requests[1].resolve({ ok: true, revision: "final" });
  await retry;
  assert.equal(h.status(), "Saved");
  assert.equal(h.reloads(), 0);
});
