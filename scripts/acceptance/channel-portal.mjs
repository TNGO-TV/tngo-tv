import { transpileFixture } from "../../tests/support/fixture-logger.mjs";
// Local structural rendering only. Synthetic records; no provider or live API calls.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createPortal } from "react-dom";
import Hls from "hls.js";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import ts from "typescript";

const root = resolve(import.meta.dirname, "../..");
const evidence = resolve(
  process.env.TNGO_PORTAL_EVIDENCE || resolve(root, "docs/testing/evidence/STUDIO-BETA-20261007"),
);
await mkdir(evidence, { recursive: true });
const source = await readFile(
  resolve(root, "app/brand-studio/channel-operations-overview.tsx"),
  "utf8",
);
const ast = ts.createSourceFile(
  "portal.tsx",
  source,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const body = ast.statements
  .filter((node) => !ts.isImportDeclaration(node))
  .map((node) => node.getFullText(ast))
  .join("\n");
globalThis.__studioPortalRender = {
  React,
  Link: ({ children, ...props }) => React.createElement("a", props, children),
};
const output = transpileFixture("const {React, Link}=globalThis.__studioPortalRender;\n" + body, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    jsx: ts.JsxEmit.React,
  },
}).outputText;
const { default: Overview } = await import(
  "data:text/javascript;base64," + Buffer.from(output).toString("base64")
);
delete globalThis.__studioPortalRender;
async function loadTsx(path, scope) {
  const raw = await readFile(resolve(root, path), "utf8");
  const ast = ts.createSourceFile(path, raw, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__studioFixture_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = scope;
  const js = transpileFixture(
    `const {${Object.keys(scope).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const component = (
    await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"))
  ).default;
  delete globalThis[key];
  return component;
}
const Preview = await loadTsx("app/brand-studio/brand-media-private-preview.tsx", {
  React,
  Hls,
  createPortal,
  useState: React.useState,
  useRef: React.useRef,
  useEffect: React.useEffect,
  useCallback: React.useCallback,
});
const draft = {
  title: "Local test film — caption revision",
  synopsis: "Synthetic submission for local structural rendering.",
  revisionNotes: "Opening caption clarified for review.",
  captionStatus: "provided",
  captionText: "WEBVTT\n\n00:00.000 --> 00:02.000\nSynthetic caption for local testing.",
  captionReason: "",
};
const submission = {
  ...draft,
  id: "fixture_submission",
  mediaId: "fixture_live",
  sourceTitle: "Local test film",
  status: "changes_requested",
  version: 4,
  draftRevision: 2,
  submittedRevision: 2,
  reviewNote: "Please clarify the opening caption.",
  submittedAt: "2026-10-07T08:00:00.000Z",
  reviewedAt: "2026-10-07T08:30:00.000Z",
  updatedAt: "2026-10-07T08:30:00.000Z",
  submittedSnapshot: draft,
  readiness: {
    playbackReady: true,
    rightsReady: true,
    captionsReady: true,
    releaseConsentReady: true,
    submittedMediaMatches: true,
    readyToSubmit: true,
    readyForRelease: false,
    blockers: [],
  },
  history: [
    {
      id: "fixture_created",
      action: "created",
      revision: 1,
      occurredAt: "2026-10-07T07:00:00.000Z",
      note: "",
    },
    {
      id: "fixture_submitted",
      action: "submitted",
      revision: 2,
      occurredAt: "2026-10-07T08:00:00.000Z",
      note: "",
    },
    {
      id: "fixture_review",
      action: "changes_requested",
      revision: 2,
      occurredAt: "2026-10-07T08:30:00.000Z",
      note: "Please clarify the opening caption.",
    },
  ],
  historyTruncated: false,
};
// Inject deterministic fixture state into the actual review component. This does not exercise a browser or fetch.
const reviewState = [[submission], submission.id, draft, "", "", false, "", "", "", true];
let reviewCursor = 0;
const Review = await loadTsx("app/brand-studio/creator-submissions.tsx", {
  React,
  BrandMediaPrivatePreview: Preview,
  useState: () => [reviewState[reviewCursor++], () => {}],
  useRef: (value) => ({ current: value }),
  useEffect() {},
  useCallback: (fn) => fn,
});
const reviewHtml = renderToStaticMarkup(
  React.createElement(Review, {
    channelSlug: "local-test-channel",
    media: [],
    canEdit: true,
    isOwner: false,
    openContent() {},
  }),
);
const props = {
  creator: true,
  channelName: "Local test channel",
  search: "",
  loading: false,
  unavailable: false,
  isOwner: false,
  canEdit: true,
  busy: false,
  selectArea() {},
  refresh() {},
  submitPlan() {},
  media: [
    {
      id: "fixture_live",
      title: "Local test film",
      mediaKind: "video",
      workingEditorialVersion: 2,
      workingEditorialStatus: "draft",
      workingEditorialTitle: "Local test film — working title",
      publishedEditorialVersion: 1,
      publishedEditorialTitle: "Local test film — approved title",
      releaseStatus: "public_preview",
      publicApprovedAt: "2026-10-01",
      privatePlaybackReady: true,
      rightsConfirmed: true,
      publicReleaseConfirmed: true,
      musicRightsStatus: "owned",
    },
    {
      id: "fixture_retry",
      title: "Local processing fixture",
      mediaKind: "video",
      processingStatus: "failed",
      processingErrorCode: "PROVIDER_TIMEOUT",
    },
  ],
  plans: [
    {
      id: "fixture_plan",
      title: "Local distribution draft",
      status: "draft",
      revisionNumber: 1,
      version: 1,
      destinationsReady: true,
      destinations: [{ id: "fixture_destination", status: "ready" }],
    },
  ],
};
const [inter, display, logo] = await Promise.all(
  ["studio/portal/Inter.ttf", "studio/portal/BarlowCondensed-SemiBold.ttf", "tngo-logo.png"].map(
    (path) => readFile(resolve(root, "public", path)),
  ),
);
const inlineFonts = (css) =>
  [
    ["Inter.ttf", inter],
    ["BarlowCondensed-SemiBold.ttf", display],
  ].reduce(
    (text, [name, bytes]) =>
      ['"', "'"].reduce(
        (value, quote) =>
          value.replaceAll(
            `url(${quote}/studio/portal/${name}${quote})`,
            `url('data:font/ttf;base64,${bytes.toString("base64")}')`,
          ),
        text,
      ),
    css,
  );
const globalCss =
  (await readFile(resolve(root, "app/globals.css"), "utf8")).replace(
    /@import "tailwindcss"[^;]*;/,
    "",
  ) +
  "\n" +
  (await readFile(resolve(root, "app/brand-typography.css"), "utf8"));
const css = inlineFonts(
  globalCss +
    "\n" +
    (await readFile(resolve(root, "app/brand-studio/brand-studio.css"), "utf8")) +
    "\n" +
    (await readFile(resolve(root, "app/brand-studio/studio-portal.css"), "utf8")),
);
const html = (empty = false) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TNGo Studio structural fixture</title><style>body{margin:0} ${css}</style></head><body><main class="bsShell"><header class="bsPortalHeader"><a class="bsPortalBrand" href="/"><img src="/tngo-logo.png" alt="TNGO"></a><span class="bsPortalName">CREATOR PORTAL</span><span class="bsPortalInvitation">Private workspace</span><label class="bsPortalSearch"><span>⌕</span><input aria-label="Search workspace" placeholder="Search workspace"></label><span class="bsPortalActor">Local test account</span></header><aside class="bsRail"><div class="bsChannelPicker"><label>Your channel</label><select aria-label="Your channel"><option>Local test channel</option></select></div><nav class="bsNav" aria-label="Channel Studio areas">${["Overview", "Upload & submit", "Submission review", "Appearance", "Distribution", "Team", "Analytics"].map((label, i) => `<button class="${i === 0 ? "current" : ""}"><span class="bsPortalIcon" aria-hidden="true">${["▦", "↑", "✓", "▤", "✓", "◇", "↗"][i]}</span><span>${label}</span></button>`).join("")}</nav><div class="bsRailFoot"><span>Private channel workspace</span><small>Channel editor</small><a href="/watch">Watch · Learn · Community ↗</a></div></aside><section class="bsMain">${renderToStaticMarkup(React.createElement(Overview, { ...props, ...(empty ? { media: [], plans: [] } : {}) }))}</section><footer class="bsPortalFooter"><span>LOCAL STRUCTURAL FIXTURE · Synthetic records</span><span>Privacy · Help & responsibility · tngo.tv</span></footer></main></body></html>`;
const standalone = (markup) =>
  markup.replaceAll(
    'src="/tngo-logo.png"',
    `src="data:image/png;base64,${logo.toString("base64")}"`,
  );
await writeFile(resolve(evidence, "portal-structure.html"), standalone(html()));
await writeFile(resolve(evidence, "portal-empty.html"), standalone(html(true)));
const overviewMarkup = renderToStaticMarkup(React.createElement(Overview, props));
await writeFile(
  resolve(evidence, "creator-review.html"),
  standalone(html().replace(overviewMarkup, reviewHtml)),
);
const health = {
  jobs: { total: 4, processing: 2, stalled: 1, failed: 1, uncertainSubmissions: 0 },
  recovery: { heartbeat: "stale", completedAt: "2026-10-07T06:00:00.000Z", running: 0 },
  checks: [
    {
      jobId: "fixture_job",
      outcome: "deferred",
      errorCode: "RECOVERY_STATUS_UNAVAILABLE",
      consecutiveFailures: 1,
      checkedAt: "2026-10-07T06:00:00.000Z",
      nextCheckAt: "2026-10-07T06:05:00.000Z",
    },
  ],
};
const healthState = [health, false, "", "", "2026-10-07T07:00:00.000Z"];
let healthCursor = 0;
const Processing = await loadTsx("app/studio/processing/page.tsx", {
  React,
  Link: ({ children, ...props }) => React.createElement("a", props, children),
  useState: () => [healthState[healthCursor++], () => {}],
  useRef: (value) => ({ current: value }),
  useEffect() {},
  useCallback: (fn) => fn,
});
const processingCss = inlineFonts(
  globalCss +
    "\n" +
    (await readFile(resolve(root, "app/studio/processing/processing.css"), "utf8")),
);
await writeFile(
  resolve(evidence, "processing-health.html"),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TNGo processing health — local synthetic fixture</title><style>body{margin:0;background:#0B0D0C}${processingCss}</style></head><body>${renderToStaticMarkup(React.createElement(Processing))}<p style="color:#A5ADA5;text-align:center">LOCAL STRUCTURAL FIXTURE · Synthetic records</p></body></html>`,
);
await writeFile(
  resolve(evidence, "render-receipt.json"),
  JSON.stringify(
    {
      scope:
        "Actual React components rendered with synthetic records and injected review/health state; not browser, hosted or provider acceptance",
      figmaReferences: ["2008:16344", "2008:16630"],
      screenshotStatus: "Not captured; optional browser work stopped per owner instruction",
      fonts: "existing local Inter and Barlow Condensed embedded for standalone viewing",
      imagery: "existing local logo embedded; neutral private preview and control marks",
      outputs: [
        "portal-structure.html",
        "portal-empty.html",
        "creator-review.html",
        "processing-health.html",
      ],
    },
    null,
    2,
  ) + "\n",
);
console.log("Saved local portal, creator review and processing health structural fixtures.");
