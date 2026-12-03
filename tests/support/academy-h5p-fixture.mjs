import { decodeHTMLStrict } from "entities";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import { createWorker, scriptManifest } from "./miniflare.mjs";
import H5PEditorModule from "@lumieducation/h5p-server/build/src/H5PEditor.js";
import H5PAjaxEndpointModule from "@lumieducation/h5p-server/build/src/H5PAjaxEndpoint.js";
import H5PConfigModule from "@lumieducation/h5p-server/build/src/implementation/H5PConfig.js";
import InstalledModule from "@lumieducation/h5p-server/build/src/InstalledLibrary.js";
import {
  ContentPermission,
  TemporaryFilePermission,
} from "@lumieducation/h5p-server/build/src/types.js";
import { d1Fixture, loadD1Module } from "./academy-d1-fixture.mjs";

const H5PEditor = H5PEditorModule.default ?? H5PEditorModule;
const H5PAjaxEndpoint = H5PAjaxEndpointModule.default ?? H5PAjaxEndpointModule;
const H5PConfig = H5PConfigModule.default ?? H5PConfigModule;
const InstalledLibrary = InstalledModule.default ?? InstalledModule;
const content = await loadD1Module("lib/server/academy-h5p-content-storage.ts", { Readable });
const attachments = await loadD1Module("lib/server/academy-h5p-save-attachments.ts", content);
const videoText = await loadD1Module("lib/server/academy-h5p-video-text.ts", { decodeHTMLStrict });
const atomic = await loadD1Module("lib/server/academy-h5p-atomic-storage.ts", {
  ...content,
  ...videoText,
});
const temporary = await loadD1Module("lib/server/academy-h5p-temporary-storage.ts", {
  Readable,
  Buffer,
  ...content,
});
const libraries = await loadD1Module("lib/server/academy-h5p-library-storage.ts", {
  Readable,
  Buffer,
  InstalledLibrary,
  ...content,
});
const permissions = await loadD1Module("lib/server/academy-h5p-permissions.ts", {
  ContentPermission,
  TemporaryFilePermission,
});
export const principal = {
  actor: "instructor@example.test",
  organizationId: "org_tngo",
  accountUserId: "instructor",
  isOwner: false,
  channels: [{ channelType: "instructor", role: "brand_editor" }],
};
const sha = (data) => createHash("sha256").update(data).digest("hex");
const bodies = {
  "semantics.json": JSON.stringify([{ name: "text", type: "text", label: "Text" }]),
  "script.js": "/* runtime wiring fixture only, not an H5P content release */",
};
export const release = {
  id: sha("editor wiring fixture"),
  libraries: {
    "H5P.QuestionSet-1.20": {
      metadata: {
        machineName: "H5P.QuestionSet",
        majorVersion: 1,
        minorVersion: 20,
        patchVersion: 31,
        coreApi: { majorVersion: 1, minorVersion: 26 },
        title: "Question Set",
        runnable: 1,
        preloadedJs: [{ path: "script.js" }],
      },
      files: Object.fromEntries(
        Object.entries(bodies).map(([file, body]) => [
          file,
          { size: Buffer.byteLength(body), sha256: sha(body) },
        ]),
      ),
    },
  },
};
const brandStudio = await loadD1Module("lib/server/brand-studio.ts");
export const AcademyStudioInputError = brandStudio.BrandStudioInputError;
export const readAcademyStudioJson = brandStudio.readBoundedJson;

export async function fixture(t) {
  const f = await d1Fixture(t);
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    AcademyStudioInputError,
  });
  const drafts = await loadD1Module("lib/server/academy-h5p-drafts.ts", {
    ...f.deps,
    ...content,
    ...temporary,
    studioScope: studio.studioScope,
    AcademyStudioInputError,
  });
  const api = await loadD1Module("lib/server/academy-h5p-editor.ts", {
    H5PEditor,
    H5PConfig,
    AcademyStudioInputError,
    ...content,
    ...attachments,
    ...atomic,
    ...temporary,
    ...libraries,
    ...permissions,
    ...drafts,
  });
  const ajax = await loadD1Module("lib/server/academy-h5p-ajax.ts", {
    H5PAjaxEndpoint,
    AcademyStudioInputError,
  });
  f.raw.exec("UPDATE lessons SET kind='quiz' WHERE id='lesson'");
  const draft = await drafts.createH5pDraft(principal, "course", "lesson", release.id);
  const runtime = createWorker({
    manifest: scriptManifest('export default {fetch(){return new Response("fixture");}}'),
    env: { BUCKET: { type: "r2", name: "BUCKET" } },
  });
  t.after(() => runtime.dispose());
  const bucket = await runtime.getR2Bucket("BUCKET");
  for (const [file, body] of Object.entries(bodies))
    await bucket.put(`academy/h5p/libraries/${release.id}/H5P.QuestionSet-1.20/${file}`, body);
  return { ...f, ...api, ...ajax, ...atomic, ...attachments, draft, bucket };
}
