import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { CONTENT_CHECK_LABELS } from "../lib/domain/content-check.ts";

// Executes the actual component's event handlers with deterministic hook state and transport.
// Browser rendering/keyboard acceptance is distinct from this local state-transition test.
async function harness(initial, permissions = {}) {
  const states = [];
  let cursor = 0;
  let started = false;
  let effect;
  let component;
  const requests = [];
  let rejectNext = false;
  let item = structuredClone(initial);
  const hooks = {
    React,
    CONTENT_CHECK_LABELS,
    BrandMediaPrivatePreview: (props) =>
      React.createElement("button", { "data-private-preview": props.mediaId }, "Private preview"),
    useState(value) {
      const i = cursor++;
      if (!(i in states)) states[i] = value;
      return [
        states[i],
        (next) => {
          states[i] = typeof next === "function" ? next(states[i]) : next;
        },
      ];
    },
    useRef(value) {
      const i = cursor++;
      if (!(i in states)) states[i] = { current: value };
      return states[i];
    },
    useCallback(fn) {
      return fn;
    },
    useEffect(fn) {
      if (!started) effect = fn;
    },
    async fetch(url, init = {}) {
      const payload = init.body ? JSON.parse(init.body) : null;
      requests.push({ url, method: init.method || "GET", payload });
      if (rejectNext) {
        rejectNext = false;
        return Response.json(
          { message: "Revision conflict. Reload before saving." },
          { status: 409 },
        );
      }
      if (!payload) return Response.json({ items: [item] });
      if (payload.action === "save")
        item = {
          ...item,
          ...payload,
          version: item.version + 1,
          draftRevision: item.draftRevision + 1,
          status: "draft",
        };
      return Response.json({ item });
    },
  };
  const raw = await readFile(
    new URL("../app/brand-studio/creator-submissions.tsx", import.meta.url),
    "utf8",
  );
  const ast = ts.createSourceFile(
    "component.tsx",
    raw,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const source = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__creator_ui_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = hooks;
  const js = transpileFixture(
    `const {${Object.keys(hooks).join(",")}} = globalThis[${JSON.stringify(key)}];\n${source}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  component = (await import("data:text/javascript;base64," + Buffer.from(js).toString("base64")))
    .default;
  delete globalThis[key];
  function render() {
    cursor = 0;
    return component({
      channelSlug: "fixture-channel",
      media: [],
      canEdit: true,
      isOwner: false,
      openContent() {},
      ...permissions,
    });
  }
  render();
  started = true;
  effect();
  await new Promise((done) => setImmediate(done));
  return {
    render,
    requests,
    failNext() {
      rejectNext = true;
    },
  };
}
function find(tree, predicate) {
  if (!React.isValidElement(tree)) return null;
  if (predicate(tree)) return tree;
  return (
    React.Children.toArray(tree.props.children)
      .map((child) => find(child, predicate))
      .find(Boolean) || null
  );
}
const item = {
  id: "submission_fixture",
  mediaId: "media_fixture",
  sourceTitle: "Original",
  status: "draft",
  version: 3,
  draftRevision: 2,
  submittedRevision: 1,
  title: "Working title",
  synopsis: "Synopsis",
  revisionNotes: "Changed captions",
  captionStatus: "provided",
  captionText: "WEBVTT\n\n00:00.000 --> 00:01.000\nHello",
  captionReason: "",
  reviewNote: "Clarify caption",
  submittedAt: "2026-10-01",
  reviewedAt: "2026-10-02",
  updatedAt: "2026-10-02",
  submittedSnapshot: {
    title: "Submitted title",
    synopsis: "Original synopsis",
    revisionNotes: "First revision",
    captionStatus: "provided",
    captionText: "WEBVTT",
    captionReason: "",
  },
  readiness: {
    playbackReady: true,
    rightsReady: true,
    captionsReady: true,
    submittedMediaMatches: true,
    blockers: [],
    readyToSubmit: true,
  },
};
function select(h) {
  find(
    h.render(),
    (el) => el.type === "button" && el.props["aria-pressed"] === false,
  ).props.onClick();
}

test("creator draft form uses its selected channel media and private submissions endpoint", async () => {
  const h = await harness(
    { ...item, status: "draft", submittedRevision: null, submittedSnapshot: null },
    {
      channelSlug: "member-creator-channel",
      media: [{ id: item.mediaId, title: "Creator original film", mediaKind: "video" }],
    },
  );
  assert.deepEqual(
    h.requests.map((request) => [request.method, request.url]),
    [["GET", "/api/brand-studio/channels/member-creator-channel/submissions"]],
  );
  find(h.render(), (el) => el.props.id === "submission-media").props.onChange({
    target: { value: item.mediaId },
  });
  const form = find(
    h.render(),
    (el) => el.type === "form" && find(el, (child) => child.props.id === "submission-media"),
  );
  form.props.onSubmit({ preventDefault() {} });
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(h.requests.at(-1), {
    url: "/api/brand-studio/channels/member-creator-channel/submissions",
    method: "POST",
    payload: { mediaId: item.mediaId },
  });
  assert.match(renderToStaticMarkup(h.render()), /Private working draft created/);
  assert.doesNotMatch(JSON.stringify(h.requests), /studio\/media-review/);
});

test("failed draft save retains unsaved text and disables navigation and submission", async () => {
  const h = await harness(item);
  select(h);
  find(h.render(), (el) => el.props.id === "submission-title").props.onChange({
    target: { value: "Retain my edit" },
  });
  const dirtyTree = h.render();
  assert.equal(
    find(dirtyTree, (el) => el.type === "button" && el.props["aria-pressed"] === true).props
      .disabled,
    true,
  );
  assert.equal(
    find(dirtyTree, (el) => el.type === "button" && el.props.children === "Submit saved revision")
      .props.disabled,
    true,
  );
  h.failNext();
  find(
    dirtyTree,
    (el) => el.type === "form" && find(el, (child) => child.props.id === "submission-title"),
  ).props.onSubmit({ preventDefault() {} });
  await new Promise((done) => setImmediate(done));
  assert.equal(
    find(h.render(), (el) => el.props.id === "submission-title").props.value,
    "Retain my edit",
  );
  assert.match(renderToStaticMarkup(h.render()), /Revision conflict/);
  assert.equal(h.requests.at(-1).payload.version, 3);
});

test("successful caption draft save appends working revision and retains submitted snapshot", async () => {
  const h = await harness(item);
  select(h);
  find(h.render(), (el) => el.props.id === "submission-title").props.onChange({
    target: { value: "Next working title" },
  });
  find(
    h.render(),
    (el) => el.type === "form" && find(el, (child) => child.props.id === "submission-title"),
  ).props.onSubmit({ preventDefault() {} });
  await new Promise((done) => setImmediate(done));
  const html = renderToStaticMarkup(h.render());
  assert.match(html, /Next working title/);
  assert.match(html, /Submitted title/);
  assert.match(html, /Working revision 3/);
  assert.equal(h.requests.at(-1).payload.captionText, item.captionText);
});

test("viewer cannot edit; submitted revision is locked; changed media prevents owner approval", async () => {
  const viewer = await harness(item, { canEdit: false });
  select(viewer);
  assert.equal(find(viewer.render(), (el) => el.type === "fieldset").props.disabled, true);
  assert.doesNotMatch(renderToStaticMarkup(viewer.render()), /Submit saved revision/);
  const owner = await harness(
    {
      ...item,
      status: "submitted",
      readiness: { ...item.readiness, submittedMediaMatches: false },
    },
    { isOwner: true },
  );
  select(owner);
  assert.equal(find(owner.render(), (el) => el.type === "fieldset").props.disabled, true);
  assert.equal(
    find(owner.render(), (el) => el.type === "button" && el.props.children === "Clear").props
      .disabled,
    true,
  );
  assert.equal(
    find(owner.render(), (el) => el.type === "button" && el.props.children === "Remove as illegal")
      .props.disabled,
    true,
  );
});

test("caption file stays in the working draft until save and preserves the submitted snapshot", async () => {
  const h = await harness(item);
  select(h);
  const replacement = "WEBVTT\n\n00:00.000 --> 00:02.000\nNew caption";
  const target = {
    files: [new File([replacement], "captions.vtt", { type: "text/vtt" })],
    value: "captions.vtt",
  };
  find(h.render(), (el) => el.props.id === "submission-vtt-file").props.onChange({ target });
  await new Promise((done) => setImmediate(done));
  assert.equal(target.value, "");
  assert.equal(find(h.render(), (el) => el.props.id === "submission-vtt").props.value, replacement);
  assert.equal(h.requests.length, 1, "reading a local caption file must not write to the API");
  assert.match(renderToStaticMarkup(h.render()), /Submitted title/);
  find(
    h.render(),
    (el) => el.type === "form" && find(el, (child) => child.props.id === "submission-title"),
  ).props.onSubmit({ preventDefault() {} });
  await new Promise((done) => setImmediate(done));
  assert.equal(h.requests.at(-1).payload.captionText, replacement);
});

test("invalid and oversized caption files preserve existing draft text without a request", async () => {
  for (const [file, message] of [
    [new File(["WEBVTT\n\nHello"], "captions.txt"), /Choose a WebVTT/],
    [new File(["x".repeat(48 * 1024 + 1)], "captions.vtt"), /48 KiB or smaller/],
    [new File(["<html>not captions</html>"], "captions.vtt"), /must start with WEBVTT/],
  ]) {
    const h = await harness(item);
    select(h);
    find(h.render(), (el) => el.props.id === "submission-vtt-file").props.onChange({
      target: { files: [file], value: file.name },
    });
    await new Promise((done) => setImmediate(done));
    assert.equal(
      find(h.render(), (el) => el.props.id === "submission-vtt").props.value,
      item.captionText,
    );
    assert.match(renderToStaticMarkup(h.render()), message);
    assert.equal(h.requests.length, 1);
  }
});

test("pending caption read locks selection and editing until the file resolves", async () => {
  const h = await harness(item);
  select(h);
  let finish;
  const text = new Promise((resolve) => {
    finish = resolve;
  });
  find(h.render(), (el) => el.props.id === "submission-vtt-file").props.onChange({
    target: { files: [{ name: "captions.vtt", size: 80, text: () => text }], value: "" },
  });
  assert.equal(find(h.render(), (el) => el.type === "fieldset").props.disabled, true);
  assert.equal(
    find(h.render(), (el) => el.type === "button" && el.props["aria-pressed"] === true).props
      .disabled,
    true,
  );
  finish(item.captionText);
  await new Promise((done) => setImmediate(done));
  assert.equal(find(h.render(), (el) => el.type === "fieldset").props.disabled, false);
});

test("review shows scoped private preview and real version history with explicit truncation", async () => {
  const history = [
    {
      id: "event1",
      action: "submitted",
      revision: 1,
      occurredAt: "2026-10-01T10:00:00.000Z",
      note: "<review note>",
    },
    {
      id: "event2",
      action: "changes_requested",
      revision: 1,
      occurredAt: "2026-10-02T10:00:00.000Z",
      note: "Fix the opening caption",
    },
  ];
  const h = await harness({ ...item, history, historyTruncated: true });
  select(h);
  const preview = find(h.render(), (el) => el.props.mediaId === item.mediaId);
  assert.equal(preview.props.channelSlug, "fixture-channel");
  const html = renderToStaticMarkup(h.render());
  assert.match(html, /Showing the latest 100 history entries/);
  assert.match(html, /&lt;review note&gt;/);
  assert.ok(html.indexOf("Fix the opening caption") < html.indexOf("&lt;review note&gt;"));
  const unavailable = await harness({
    ...item,
    readiness: { ...item.readiness, playbackReady: false },
  });
  select(unavailable);
  assert.equal(
    find(unavailable.render(), (el) => el.props.mediaId === item.mediaId),
    null,
  );
});
