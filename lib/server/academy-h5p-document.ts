import { authorizeH5pDraft } from "./academy-h5p-drafts";
import { createAcademyH5pEditor } from "./academy-h5p-editor";
import { academyH5pRelease } from "./academy-h5p-release";
import type { AcademyStudioPrincipal } from "./academy-studio";
const encode = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");
const attribute = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
// The host and its nested authoring document share Course Studio's dark frame palette.
export const studioEditorTheme = `
:root {
  color-scheme: dark;
  --shop-light-page: #2a2e2b;
  --shop-light-deep: #050605;
  --shop-light-raised: #1e221f;
  --shop-light-border: #414642;
  --shop-light-text: #f4f5ef;
  --shop-light-muted: #bac0bb;
}
.tngo-toolbar { background: var(--shop-light-deep); }
.tngo-toolbar button, .h5peditor-form button, .h5peditor-form .h5peditor-button {
  color: #0b0d0c !important;
}
`;

export async function h5pEditorDocument(
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  draftId: string,
) {
  const capability = await createAcademyH5pEditor(bucket, principal, draftId, academyH5pRelease);
  const model = await capability.editor.render("", "en", capability.user);
  const base = capability.editor.config.baseUrl;
  // The frame is embedded within Course Studio; it has no independent navigation.
  const integration = model.integration;
  const theme = base + "/studio-theme.css";
  integration.editor.assets.css.push("/tngo-h5p/theme.css", theme);
  integration.editor.assets.js.push(
    "/tngo-h5p/hls.min.js",
    "/tngo-h5p/video.js",
    "/tngo-h5p/native-video.js",
  );
  integration.core = {
    styles: [
      ...model.styles.filter((url: string) => url.includes("/core/")),
      "/tngo-h5p/theme.css",
    ],
    scripts: [
      ...model.scripts.filter((url: string) => url.includes("/core/")),
      "/tngo-h5p/hls.min.js",
      "/tngo-h5p/video.js",
    ],
  };
  // h5peditor.js copies its parent's integration and namespace. It belongs in
  // the inner widget frame, whose parent is this document, never in this host
  // frame whose parent is the React Course Studio application.
  const hostScripts = model.scripts.filter(
    (url: string) =>
      !url.includes("/editor/") ||
      url.includes("/scripts/h5peditor-editor.js") ||
      url.includes("/language/"),
  );
  const main = capability.mainLibrary;
  const draft = await authorizeH5pDraft(principal, draftId, academyH5pRelease.id);
  const existing = await bucket.head(capability.manifestKey);
  const config = {
    saved: Boolean(existing),
    title: draft.lessonTitle,
    canReview: principal.isOwner,
    nativeVideoPath:
      draft.main_library === "H5P.InteractiveVideo" && draft.muxReady
        ? `https://tngo.tv/api/academy/h5p-video/${capability.lessonId}`
        : null,
    base,
    lessonId: capability.lessonId,
    library: `${main.machineName} ${main.majorVersion}.${main.minorVersion}`,
  };
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lesson editor | TNGO</title><link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <script>window.H5PIntegration=${encode(integration)};window.TNGOLesson=${encode(config)};</script>
    ${model.styles.map((url: string) => `<link rel="stylesheet" href="${attribute(url)}">`).join("")}
    <link rel="stylesheet" href="/tngo-h5p/theme.css"><link rel="stylesheet" href="${attribute(theme)}">
    ${hostScripts.map((url: string) => `<script src="${attribute(url)}"></script>`).join("")}
    <script src="/tngo-h5p/hls.min.js"></script><script src="/tngo-h5p/video.js"></script>
    <script src="/tngo-h5p/editor.js" defer></script></head><body>
    <main><div id="lesson-editor"></div><footer class="tngo-toolbar"><button id="lesson-save" type="button" disabled>Save lesson</button><button id="lesson-review" type="button" disabled>Review and approve</button><button id="lesson-close" type="button">Close editing session</button><p id="lesson-status" role="status"></p></footer></main></body></html>`,
    {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    },
  );
}
