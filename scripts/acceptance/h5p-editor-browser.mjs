import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import EditorModule from "@lumieducation/h5p-server/build/src/H5PEditor.js";
import ConfigModule from "@lumieducation/h5p-server/build/src/implementation/H5PConfig.js";
import InstalledModule from "@lumieducation/h5p-server/build/src/InstalledLibrary.js";
import AjaxModule from "@lumieducation/h5p-server/build/src/H5PAjaxEndpoint.js";
import RendererModule from "@lumieducation/h5p-server/build/src/renderers/default.js";
import {
  ContentPermission,
  TemporaryFilePermission,
} from "@lumieducation/h5p-server/build/src/types.js";
import { loadD1Module } from "../../tests/support/academy-d1-fixture.mjs";
import { chromium } from "playwright";
if (!process.argv[2] || !process.argv[3])
  throw new Error(
    "Usage: node scripts/acceptance/h5p-editor-browser.mjs STAGED_DIR NEW_REPORT_DIR",
  );
const root = resolve(process.argv[2]),
  reportDirectory = resolve(process.argv[3]);
await mkdir(reportDirectory, { recursive: false });
const release = JSON.parse(await readFile(join(root, "release.json"), "utf8"));
const unbox = (m) => m.default ?? m,
  H5PEditor = unbox(EditorModule),
  H5PConfig = unbox(ConfigModule),
  InstalledLibrary = unbox(InstalledModule),
  Ajax = unbox(AjaxModule),
  render = unbox(RendererModule);
const content = await loadD1Module("lib/server/academy-h5p-content-storage.ts", { Readable });
const attachments = await loadD1Module("lib/server/academy-h5p-save-attachments.ts", content);
const atomic = await loadD1Module("lib/server/academy-h5p-atomic-storage.ts", content);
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
const formats = {
  slides: "H5P.CoursePresentation",
  quiz: "H5P.QuestionSet",
  video: "H5P.InteractiveVideo",
};
const authorizeH5pDraft = async (_p, id) => ({
  id,
  organization_id: "org_tngo",
  course_id: "course",
  lesson_id: "lesson",
  release_id: release.id,
  main_library: formats[id.replace("draft_browser_", "")],
});
class AcademyStudioInputError extends Error {}
const { createAcademyH5pEditor } = await loadD1Module("lib/server/academy-h5p-editor.ts", {
  H5PEditor,
  H5PConfig,
  AcademyStudioInputError,
  ...content,
  ...attachments,
  ...atomic,
  ...temporary,
  ...libraries,
  ...permissions,
  authorizeH5pDraft,
});
const { applySecurityHeaders } = await loadD1Module("worker/security-headers.ts");
const prefix = `academy/h5p/libraries/${release.id}/`;
const bucket = {
  async get(key) {
    if (!key.startsWith(prefix)) return null;
    const relative = key.slice(prefix.length);
    content.h5pFilePath(relative);
    try {
      const bytes = await readFile(join(root, "objects", key));
      return {
        size: bytes.length,
        arrayBuffer: async () =>
          bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        uploaded: new Date(0),
      };
    } catch (e) {
      if (e.code === "ENOENT") return null;
      throw e;
    }
  },
  async head(key) {
    return this.get(key);
  },
};
// Browser engine fixture only. Actual D1 authorization and R2 are checked by
// h5p-staged-release.mjs and the full suite. This fixture never writes content.
const readAdapters = await loadD1Module("lib/server/academy-h5p-ajax.ts", {
  H5PAjaxEndpoint: Ajax,
  AcademyStudioInputError,
});
const editors = {};
for (const kind of Object.keys(formats)) {
  const capability = await createAcademyH5pEditor(
    bucket,
    { accountUserId: "instructor" },
    `draft_browser_${kind}`,
    release,
  );
  const model = await capability.editor.render(undefined, "en", capability.user);
  model.urlGenerator = capability.editor.urlGenerator;
  const uber = `${capability.mainLibrary.machineName} ${capability.mainLibrary.majorVersion}.${capability.mainLibrary.minorVersion}`;
  let html = render(model).replaceAll(
    "new ns.Editor(undefined, undefined, $editor[0])",
    `window.testEditor = new ns.Editor(${JSON.stringify(uber)},JSON.stringify({params:{},metadata:{title:'Runtime acceptance fixture'}}),$editor[0])`,
  );
  editors[kind] = { ...capability, ajax: new Ajax(capability.editor), html };
}
const errors = [],
  requests = [];
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const headers = new Headers();
    applySecurityHeaders(headers, new Request(url));
    if (headers.get("content-security-policy")?.includes("'unsafe-eval'"))
      throw new Error("Editor browser acceptance requires unsafe evaluation to remain blocked");
    for (const [name, value] of headers) res.setHeader(name, value);
    if (editors[url.pathname.slice(1)]) {
      res.setHeader("Content-Type", "text/html");
      res.end(editors[url.pathname.slice(1)].html);
      return;
    }
    const match = /^\/api\/academy-studio\/h5p\/draft_browser_(slides|quiz|video)\/(.+)$/.exec(
      url.pathname,
    );
    if (!match) {
      res.writeHead(404);
      res.end();
      return;
    }
    const [, kind, path] = match;
    requests.push({ method: req.method, path, action: url.searchParams.get("action") });
    if (path === "ajax") {
      const q = url.searchParams,
        action = q.get("action");
      let data;
      if (req.method === "GET") data = await readAdapters.readAcademyH5pAjax(editors[kind], q);
      else if (req.method === "POST" && ["libraries", "translations"].includes(action)) {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 16384) throw new Error("Oversized probe request");
        }
        const params = new URLSearchParams(body);
        data = await readAdapters.readAcademyH5pLibraryBatch(
          editors[kind],
          action,
          params.getAll("libraries[]"),
          "en",
        );
      } else throw new Error("Unexpected probe action " + action);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(data));
      return;
    }
    const [group, ...parts] = path.split("/");
    const relative = parts.join("/");
    content.h5pFilePath(relative);
    let file;
    if (group === "libraries") {
      const [id, ...segments] = parts;
      if (!release.libraries[id]?.files[segments.join("/")])
        throw new Error("Unknown library asset " + relative);
      file = join(root, "objects", prefix, relative);
    } else if (["core", "editor"].includes(group)) {
      if (!release.framework[group].files[relative])
        throw new Error("Unknown framework asset " + path);
      file = join(root, "objects", prefix, "framework", group, relative);
    } else throw new Error("Unknown probe path " + path);
    const type = path.endsWith(".js")
      ? "application/javascript"
      : path.endsWith(".css")
        ? "text/css"
        : path.endsWith(".svg")
          ? "image/svg+xml"
          : path.endsWith(".woff")
            ? "font/woff"
            : path.endsWith(".woff2")
              ? "font/woff2"
              : "application/octet-stream";
    res.setHeader("Content-Type", type);
    res.end(await readFile(file));
  } catch (error) {
    errors.push({ message: error.message, path: req.url });
    res.writeHead(500);
    res.end("Probe failed");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  headless: true,
  ...(process.env.TNGO_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE }
    : {}),
});
const results = [];
try {
  for (const kind of Object.keys(formats)) {
    const context = await browser.newContext();
    const external = [];
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(origin + "/") || url.startsWith("data:") || url === "about:blank")
        route.continue();
      else {
        external.push(url);
        route.abort();
      }
    });
    const page = await context.newPage(),
      pageErrors = [],
      consoleErrors = [],
      failed = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    page.on("pageerror", (e) => pageErrors.push({ message: e.message, stack: e.stack }));
    page.on("response", (r) => {
      if (r.status() >= 400) failed.push({ url: r.url(), status: r.status() });
    });
    await page.goto(origin + "/" + kind);
    const frame = page.frameLocator(".h5p-editor-iframe");
    const expected = {
      slides: /^Slide 1 of 1$/i,
      quiz: /^Add question$/i,
      video: /^Add interactions$/i,
    }[kind];
    try {
      await frame
        .getByText(expected, { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await page.waitForLoadState("networkidle");
    } catch (error) {
      pageErrors.push({ message: error.message });
    }
    const frames = [];
    for (const frame of page.frames())
      frames.push({
        url: frame.url(),
        inputs: await frame.locator("input,textarea,select,button").count(),
        text: (await frame.locator("body").innerText()).slice(0, 1200),
      });
    await page.screenshot({
      path: join(reportDirectory, kind + "-runtime-probe.png"),
      fullPage: true,
    });
    results.push({ kind, pageErrors, consoleErrors, failed, external, frames });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
await writeFile(
  join(reportDirectory, "browser-probe.json"),
  JSON.stringify(
    {
      releaseId: release.id,
      results,
      serverErrors: errors,
      requests: requests.length,
      scope:
        "Browser initialization of real editors with a read-only local asset fixture; not Course Studio visual, upload, publication, learner or production acceptance.",
      cspAllowsUnsafeEval: false,
    },
    null,
    2,
  ) + "\n",
);
if (
  errors.length ||
  results.some(
    (r) => r.pageErrors.length || r.consoleErrors.length || r.failed.length || r.external.length,
  )
)
  process.exitCode = 1;
console.log(
  JSON.stringify({
    results: results.map((r) => ({
      kind: r.kind,
      errors: r.pageErrors.length,
      consoleErrors: r.consoleErrors.length,
      failed: r.failed.length,
      external: r.external.length,
      inputs: r.frames.map((f) => f.inputs),
    })),
    serverErrors: errors.length,
  }),
);
