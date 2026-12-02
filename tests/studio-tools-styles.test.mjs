import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import postcss from "postcss";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

/** Classes each Studio tool draws, the stylesheet that now holds their frame styles, and the
 * components that render them (each imports that stylesheet). */
const tools = {
  content: {
    sheet: "app/brand-studio/content-tools.css",
    components: [
      "brand-media-uploader",
      "media-management",
      "brand-media-private-preview",
      "brand-video-category",
      "brand-media-rights-editor",
      "media-processing-receipt",
    ],
    classes: [
      "bsUploader",
      "bsUploadDrop",
      "bsUploadQueue",
      "bsUploadProgress",
      "bsRightsBox",
      "bsActiveUploads",
      "bsUploaderNotice",
      "bsUploaderSafety",
      "bsUploadResults",
      "bsManagement",
      "bsManagementActions",
      "bsProcessingReceipt",
      "bsMediaRights",
      "bsVideoCategory",
      "bsPrivatePlay",
      "bsPreview",
      "bsPreviewStage",
      "bsPreviewControls",
    ],
    gone: ["bsMediaCard", "bsMediaArt", "bsMediaBody", "bsMediaGrid", "bsPlayMark", "bsLibrary"],
  },
  submissions: {
    sheet: "app/brand-studio/submissions-tools.css",
    components: ["creator-submissions"],
    classes: [
      "bsSubmissions",
      "bsSubmissionColumns",
      "bsSubmissionStack",
      "bsSubmissionList",
      "bsReadinessList",
      "bsRevisionHistory",
      "bsSubmissionPreview",
      "bsCaptionText",
      "bsCaptionSnapshot",
    ],
    gone: [
      "bsPortalPanel",
      "bsPortalPrimary",
      "bsPortalSecondary",
      "bsPortalNotice",
      "bsPortalLead",
    ],
  },
  appearance: {
    sheet: "app/brand-studio/appearance-tools.css",
    components: ["channel-appearance"],
    classes: [
      "bsArtwork",
      "bsArtworkIntro",
      "bsArtworkGrid",
      "bsArtworkCard",
      "bsArtworkPreview",
      "bsArtworkCopy",
      "bsArtworkReview",
      "bsArtworkUpload",
    ],
    gone: ["bsRecord", "bsRecordList", "bsInlineActions", "bsFootnote", "bsStatus"],
  },
  distribution: {
    sheet: "app/brand-studio/distribution-tools.css",
    components: ["studio-app"],
    classes: [
      "bsConnectionGrid",
      "bsConnectionCard",
      "bsConnectionTitle",
      "bsConnectionManager",
      "bsConnectionManagerRow",
      "bsDestinationStrip",
      "bsDestinationChoices",
      "bsDistribution",
      "bsPlans",
      "bsPlan",
      "bsPlanMeta",
      "bsPlanStages",
      "bsPlanSafety",
      "bsPlanWarning",
      "bsLiveFlow",
      "bsLiveNote",
      "bsProviderMark",
    ],
    gone: ["bsEmpty"],
  },
  team: {
    sheet: "app/brand-studio/studio-tools.css",
    components: [],
    classes: ["studioRows", "studioRow", "studioNotice"],
    gone: [
      "bsTeamLead",
      "bsTeamMember",
      "bsTeamAvatar",
      "bsPermissionList",
      "bsTwoColumn",
      "bsPanel",
      "bsAlert",
      "bsArea",
    ],
  },
};

async function selectors(file) {
  const found = [];
  postcss.parse(await read(file)).walkRules((rule) => found.push(...rule.selectors));
  return found;
}
const names = (selector) => [...selector.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]);

for (const [tool, spec] of Object.entries(tools))
  test(`${tool}: frame styles live with the tool; the old Studio rules are deleted`, async () => {
    const own = await selectors(spec.sheet);
    for (const name of spec.classes)
      assert.ok(
        own.some((selector) => names(selector).includes(name)),
        `${name} has no rule in ${spec.sheet}`,
      );
    for (const component of spec.components)
      assert.match(
        await read(`app/brand-studio/${component}.tsx`),
        new RegExp(`import "\\./${spec.sheet.split("/").pop().replace(".", "\\.")}";`),
        component,
      );
    const sources = await Promise.all(
      ["studio-app", ...spec.components].map((file) => read(`app/brand-studio/${file}.tsx`)),
    );
    for (const name of spec.gone)
      for (const source of sources) assert.doesNotMatch(source, new RegExp(`\\b${name}\\b`));
  });

test("the old Studio stylesheets are deleted", async () => {
  await assert.rejects(read("app/brand-studio/studio-portal.css"));
  await assert.rejects(read("app/brand-studio/brand-studio.css"));
  for (const layout of ["app/brand-studio/layout.tsx", "app/channel-studio/layout.tsx"])
    assert.doesNotMatch(await read(layout), /\.css/);
  for (const file of [
    "creator-submissions",
    "creator-release-panel",
    "studio-captions",
    "studio-app",
  ])
    assert.doesNotMatch(await read(`app/brand-studio/${file}.tsx`), /bsPortal|studio-portal\.css/);
});

test("tools render in the frame's panel with the shared frame styles", async () => {
  assert.match(await read("app/brand-studio/studio-frame.tsx"), /import "\.\/studio-tools\.css";/);
  const shared = await read("app/brand-studio/studio-tools.css");
  const foundation = await read("app/figma-page-frame.css");
  for (const [token, color] of Object.entries({
    panel: "#151816",
    border: "#303630",
    text: "#f4f5ef",
    muted: "#a5ada5",
    accent: "#c5da20",
    placeholder: "#2a2e2b",
  })) {
    assert.ok(shared.includes(`var(--${token})`), `Studio uses the ${token} token`);
    assert.ok(foundation.includes(`--${token}: ${color};`), `Approved ${token} colour`);
  }
  assert.match(shared, /min-height: 48px/);
  assert.match(shared, /border-radius: 6px/);
  assert.match(shared, /min-height: 46px/);
  const app = await read("app/brand-studio/studio-app.tsx");
  assert.match(app, /<Placecard kind=\{isVideo \? "film" : "image"\} \/>/);
  assert.doesNotMatch(app, /From private media to Studio review/);
});
