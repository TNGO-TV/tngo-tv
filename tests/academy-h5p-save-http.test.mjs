import assert from "node:assert/strict";
import test from "node:test";
import { parseDocument } from "htmlparser2";
import { ContentMetadata } from "@lumieducation/h5p-server/build/src/ContentMetadata.js";
import {
  fixture,
  principal,
  release,
  AcademyStudioInputError,
  readAcademyStudioJson,
} from "./support/academy-h5p-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
const requestHelpers = await loadD1Module("lib/server/request.ts");
const errors = await loadD1Module("lib/server/academy-studio.ts", {
  BrandStudioInputError: AcademyStudioInputError,
  apiError: requestHelpers.apiError,
});
async function setup(t) {
  const f = await fixture(t),
    api = await loadD1Module("lib/server/academy-h5p-save.ts", {
      ContentMetadata,
      AcademyStudioInputError,
      academyStudioError: errors.academyStudioError,
      readAcademyStudioJson,
      requireSameOrigin: requestHelpers.requireSameOrigin,
      createAcademyH5pEditor: f.createAcademyH5pEditor,
      H5pDraftConflictError: f.H5pDraftConflictError,
      H5pDraftAttachmentError: f.H5pDraftAttachmentError,
    });
  const base = `https://tngo.tv/api/academy-studio/h5p/${f.draft.id}`;
  const payload = (text) => ({
    params: { text },
    metadata: { title: "Draft" },
    library: "H5P.QuestionSet 1.20",
  });
  const save = (
    body,
    version = { "if-none-match": "*" },
    actor = principal,
    origin = "https://tngo.tv",
  ) =>
    api.saveAcademyH5pDraft(
      new Request(base + "/save", {
        method: "POST",
        headers: { origin, "content-type": "application/json", ...version },
        body: JSON.stringify(body),
      }),
      f.bucket,
      actor,
      f.draft.id,
      release,
    );
  const read = (actor = principal, method = "GET", bucket = f.bucket) =>
    api.readAcademyH5pDraft(
      new Request(base + "/params/lesson", { method }),
      bucket,
      actor,
      f.draft.id,
      release,
    );
  return { ...f, ...api, base, payload, save, read };
}
test("private HTTP saves return strong versions and a single manifest read supplies matching metadata, parameters and ETag", async (t) => {
  const f = await setup(t),
    initial = await f.read();
  assert.equal(initial.status, 404);
  assert.equal(initial.headers.get("x-tngo-draft-state"), "unsaved");
  const headEmpty = await f.read(principal, "HEAD");
  assert.equal(headEmpty.status, 404);
  assert.equal((await headEmpty.arrayBuffer()).byteLength, 0);
  const created = await f.save(f.payload("First"));
  assert.equal(created.status, 200, await created.clone().text());
  const etag = created.headers.get("etag");
  assert.match(etag, /^"[a-f0-9]{32}"$/);
  let gets = 0;
  const observed = new Proxy(f.bucket, {
    get(target, key) {
      const value = target[key];
      if (key === "get")
        return (...args) => {
          gets++;
          return target.get(...args);
        };
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const stored = await f.read(principal, "GET", observed);
  assert.equal(gets, 1);
  assert.equal(stored.headers.get("etag"), etag);
  assert.equal((await stored.json()).params.params.text, "First");
  const updated = await f.save(f.payload("Second"), { "if-match": etag });
  assert.equal(updated.status, 200);
  assert.notEqual(updated.headers.get("etag"), etag);
  assert.equal((await f.save(f.payload("Stale"), { "if-match": etag })).status, 409);
  assert.equal((await (await f.read()).json()).params.params.text, "Second");
  const head = await f.read(principal, "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("etag"), updated.headers.get("etag"));
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM lesson_progress").get().n, 0);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM enrolments").get().n, 0);
});
test("simultaneous first HTTP saves cannot overwrite one another", async (t) => {
  const f = await setup(t),
    replies = await Promise.all([f.save(f.payload("Window A")), f.save(f.payload("Window B"))]);
  assert.deepEqual(replies.map((response) => response.status).sort(), [200, 409]);
  assert.equal(
    (await (await f.read()).json()).params.params.text,
    replies[0].status === 200 ? "Window A" : "Window B",
  );
});
test("save preconditions, format and media guards reject invalid requests without creating a manifest", async (t) => {
  const f = await setup(t);
  assert.equal((await f.save(f.payload("No version"), {})).status, 428);
  for (const version of [
    { "if-match": "*" },
    { "if-match": 'W/"abc"' },
    { "if-match": '"abc"', "if-none-match": "*" },
  ])
    assert.equal((await f.save(f.payload("Invalid version"), version)).status, 400);
  assert.equal(
    (await f.save({ ...f.payload("Wrong format"), library: "H5P.InteractiveVideo 1.27" })).status,
    400,
  );
  assert.equal(
    (
      await f.save({
        ...f.payload("Invalid metadata"),
        metadata: { title: "Draft", invalid: true },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await f.save({
        ...f.payload("Unsafe metadata"),
        metadata: {
          title: "Draft",
          authors: [JSON.parse('{"name":"Author","role":"Author","__proto__":{"isOwner":true}}')],
        },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await f.save({
        ...f.payload("External media"),
        params: { image: { path: "https://unselected.invalid/image.png" } },
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await f.save({
        ...f.payload("Missing attachment"),
        params: { image: { path: "images/missing.png#tmp" } },
      })
    ).status,
    422,
  );
  assert.equal((await f.read()).status, 404);
});
test("HTTP save/read reauthorize ownership, require same-origin writes and enforce actual JSON body limits", async (t) => {
  const f = await setup(t);
  assert.equal(
    (await f.save(f.payload("Cross origin"), undefined, principal, "https://unselected.invalid"))
      .status,
    403,
  );
  assert.equal(
    (await f.save(f.payload("Other"), undefined, { ...principal, accountUserId: "other" })).status,
    404,
  );
  assert.equal((await f.read({ ...principal, accountUserId: "other" })).status, 404);
  assert.equal((await f.save(f.payload("x".repeat(2 * 1024 * 1024)))).status, 413);
  f.raw.exec("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'");
  assert.equal((await f.save(f.payload("Revoked"))).status, 403);
  assert.equal((await f.read()).status, 403);
  assert.equal(
    (await f.bucket.list()).objects.some((object) => object.key.endsWith("/manifest.json")),
    false,
  );
});

test("the actual upstream save sanitizer does not retain executable HTML in lesson text", async (t) => {
  const f = await setup(t),
    response = await f.save(
      f.payload(
        '<script>globalThis.unwanted=1</script><img src=x onerror="globalThis.unwanted=2"><a href="javascript:alert(1)">Text</a>',
      ),
    );
  assert.equal(response.status, 200, await response.clone().text());
  const text = (await (await f.read()).json()).params.params.text;
  const document = parseDocument(text);
  function inspect(node) {
    assert.notEqual(node.name, "script");
    assert.notEqual(node.name, "iframe");
    for (const [name, value] of Object.entries(node.attribs ?? {})) {
      assert.equal(/^on/i.test(name), false);
      if (["href", "src"].includes(name)) assert.equal(/^javascript:/i.test(value.trim()), false);
    }
    for (const child of node.children ?? []) inspect(child);
  }
  inspect(document);
});
