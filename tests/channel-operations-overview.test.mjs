import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const source = await readFile(
  new URL("../app/brand-studio/channel-operations-overview.tsx", import.meta.url),
  "utf8",
);
const ast = ts.createSourceFile(
  "overview.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const body = ast.statements
  .filter((node) => !ts.isImportDeclaration(node))
  .map((node) => node.getFullText(ast))
  .join("\n");
const key = "__portal_test_" + crypto.randomUUID().replaceAll("-", "");
globalThis[key] = {
  React,
  Link: ({ children, ...props }) => React.createElement("a", props, children),
};
const output = transpileFixture(
  `const {React, Link} = globalThis[${JSON.stringify(key)}];\n${body}`,
  {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.React,
    },
  },
).outputText;
const { default: Overview } = await import(
  "data:text/javascript;base64," + Buffer.from(output).toString("base64")
);
delete globalThis[key];

const film = {
  id: "film_test",
  title: "source.mp4",
  mediaKind: "video",
  workingEditorialVersion: 2,
  workingEditorialStatus: "draft",
  workingEditorialTitle: "Private working title",
  publishedEditorialVersion: 1,
  publishedEditorialTitle: "Approved film title",
  releaseStatus: "public_preview",
  publicApprovedAt: "2026-10-01",
  privatePlaybackReady: true,
  rightsConfirmed: true,
  publicReleaseConfirmed: true,
  musicRightsStatus: "owned",
};
const plan = {
  id: "plan_test",
  title: "Private release plan",
  status: "draft",
  revisionNumber: 3,
  version: 4,
  destinationsReady: true,
  destinations: [{ id: "destination_test", status: "ready" }],
};
const base = {
  media: [film],
  plans: [plan],
  creator: true,
  channelName: "Local fixture channel",
  search: "",
  loading: false,
  unavailable: false,
  isOwner: false,
  canEdit: true,
  busy: false,
  selectArea() {},
  refresh() {},
  submitPlan() {},
};
const render = (props) =>
  renderToStaticMarkup(React.createElement(Overview, { ...base, ...props }));
function elements(node, predicate) {
  if (!React.isValidElement(node)) return [];
  return [
    ...(predicate(node) ? [node] : []),
    ...React.Children.toArray(node.props.children).flatMap((child) => elements(child, predicate)),
  ];
}

test("portal renders working and published titles from distinct revisions without invented analytics", () => {
  const html = render({});
  assert.match(html, /Private working title/);
  assert.match(html, /Approved film title/);
  assert.match(html, /Distribution submissions/);
  assert.match(html, /Performance data is not connected/);
  assert.doesNotMatch(html, /12\.8K|Jamie Reed|source\.mp4/);
  assert.match(html, /href="\/legal\/creators"/);
});

test("loading and failed channel requests do not masquerade as an empty real inventory", () => {
  for (const state of [{ loading: true }, { unavailable: true }]) {
    const html = render(state);
    assert.doesNotMatch(html, /Published films|Working media|Approved film title/);
  }
  assert.match(render({ media: [], plans: [] }), /No working media yet/);
  assert.match(render({ search: "unmatched" }), /No working media matches your search/);
});

test("submission uses the exact ready draft; viewers and disconnected destinations open review only", () => {
  const actions = [];
  const node = Overview({ ...base, submitPlan: (value) => actions.push(value) });
  const submit = elements(
    node,
    (item) => item.type === "button" && item.props.children === "Submit exact version",
  )[0];
  assert.ok(submit);
  submit.props.onClick();
  assert.deepEqual(actions, [plan]);
  for (const props of [{ canEdit: false }, { plans: [{ ...plan, destinationsReady: false }] }]) {
    const html = render(props);
    assert.doesNotMatch(html, />Submit exact version</);
    assert.match(html, /Open review/);
  }
});

test("retry and upload controls invoke real parent workflows; processing failures surface their receipt", () => {
  const actions = [];
  const props = { ...base, unavailable: true, refresh: () => actions.push("refresh") };
  const retry = elements(
    Overview(props),
    (item) => item.type === "button" && item.props.children === "Retry channel records",
  )[0];
  retry.props.onClick();
  const upload = elements(
    Overview({ ...base, selectArea: (area) => actions.push(area) }),
    (item) => item.type === "button" && item.props.className === "bsPortalPrimary",
  )[0];
  upload.props.onClick();
  assert.deepEqual(actions, ["refresh", "content"]);
  assert.match(
    render({
      media: [{ ...film, processingStatus: "failed", processingErrorCode: "PROVIDER_TIMEOUT" }],
    }),
    /Processing receipt: PROVIDER_TIMEOUT/,
  );
});
