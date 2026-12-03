import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

async function load(file, deps = {}) {
  const source = await readFile(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__profile_ui_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const code = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}
const { CHANNEL_ARTWORK_SPECS } = await load("lib/domain/channel-studio.ts");
const draft = {
  description: "Official brand description",
  officialContactUrl: "https://example.com/contact",
  recipients: [{ id: "sales", label: "Sales", email: "sales@example.com" }],
};
const profile = {
  version: 2,
  status: "draft",
  draft,
  published: false,
  artwork: CHANNEL_ARTWORK_SPECS.filter((spec) => spec.required).map((spec) => ({
    slot: spec.slot,
    ready: true,
  })),
};
function walk(element) {
  if (!React.isValidElement(element)) return [];
  return [element, ...React.Children.toArray(element.props.children).flatMap(walk)];
}
function text(element) {
  return renderToStaticMarkup(element);
}
async function harness({
  value = profile,
  localDraft = draft,
  owner = true,
  editor = true,
  fetcher,
} = {}) {
  const state = [
    value,
    localDraft,
    "Brand-supplied official channel",
    false,
    false,
    "",
    "",
    "",
    false,
  ];
  let cursor = 0;
  const { default: Component } = await load("app/brand-studio/brand-public-profile.tsx", {
    CHANNEL_ARTWORK_SPECS,
    useEffect() {},
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [
        state[index],
        (next) => {
          state[index] = next;
        },
      ];
    },
    fetch:
      fetcher ??
      (() => {
        throw new Error("Unexpected request");
      }),
  });
  const render = () => {
    cursor = 0;
    return Component({ channelSlug: "new-brand", isOwner: owner, canEdit: editor });
  };
  return { state, render, find: (predicate) => walk(render()).find(predicate) };
}

test("profile conflict retains local edits and requires explicit refresh before another save", async () => {
  const edited = { ...draft, description: "Unsaved owner draft" };
  let calls = 0;
  const ui = await harness({
    localDraft: edited,
    fetcher: async (_path, init) => {
      calls++;
      if (init.method === "POST") {
        assert.equal(JSON.parse(init.body).expectedVersion, 2);
        return Response.json({ message: "Version changed" }, { status: 409 });
      }
      return Response.json({
        profile: {
          ...profile,
          version: 3,
          draft: { ...draft, description: "Other editor saved this" },
        },
      });
    },
  });
  await ui.find((node) => node.type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(ui.state[1].description, edited.description);
  assert.equal(
    ui.find((node) => node.type === "button" && node.props.type === "submit").props.disabled,
    true,
  );
  assert.match(text(ui.render()), /role="alert"/);
  await ui
    .find((node) => node.type === "button" && text(node).includes("Refresh saved"))
    .props.onClick();
  // The click intentionally returns void; flush the request continuation.
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 2);
  assert.equal(ui.state[0].version, 3);
  assert.equal(ui.state[1].description, edited.description);
  assert.match(text(ui.render()), /Other editor saved this/);
});

test("viewer has no owner controls; shared required artwork and saved review gate publishing", async () => {
  const viewer = await harness({ owner: false, editor: false });
  assert.doesNotMatch(text(viewer.render()), /Publish reviewed profile|Owner publication review/);
  assert.equal(viewer.find((node) => node.type === "fieldset").props.disabled, true);
  const ui = await harness();
  const publish = () =>
    ui.find((node) => node.type === "button" && text(node).includes("Publish reviewed profile"));
  assert.equal(publish().props.disabled, true);
  ui.state[3] = true;
  assert.equal(publish().props.disabled, false);
  ui.state[0] = {
    ...profile,
    artwork: profile.artwork.filter((item) => item.slot !== "channel_hero_mobile"),
  };
  assert.equal(publish().props.disabled, true);
  ui.state[0] = profile;
  ui.state[1] = { ...draft, description: "Unsaved changes" };
  assert.equal(publish().props.disabled, true);
});

test("duplicate contact routes are rejected locally without a request", async () => {
  const ui = await harness({
    localDraft: { ...draft, recipients: [...draft.recipients, ...draft.recipients] },
  });
  await ui.find((node) => node.type === "form").props.onSubmit({ preventDefault() {} });
  assert.match(text(ui.render()), /unique identifier/);
});

test("non-JSON server failure keeps draft and offers a usable error", async () => {
  const edited = { ...draft, description: "Retain this description" };
  const ui = await harness({
    localDraft: edited,
    fetcher: async () => new Response("upstream failure", { status: 503 }),
  });
  await ui.find((node) => node.type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(ui.state[1].description, edited.description);
  assert.match(text(ui.render()), /Your changes remain in this form/);
});

test("new manufacturer can supply the required description before its first contact-route save", async () => {
  const empty = { description: "", officialContactUrl: "", recipients: [] };
  const ui = await harness({ value: { ...profile, version: 0, draft: empty }, localDraft: empty });
  const input = ui.find((node) => node.type === "textarea" && node.props.required);
  assert.equal(input.props.value, "");
  input.props.onChange({ target: { value: "First description" } });
  assert.equal(ui.state[1].description, "First description");
  assert.equal(ui.find((node) => node.props.type === "submit").props.disabled, true);
});
