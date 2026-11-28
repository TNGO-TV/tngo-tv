import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { Readable } from "node:stream";
import { Buffer } from "node:buffer";
import {
  fixture,
  principal,
  release,
  AcademyStudioInputError,
} from "./support/academy-h5p-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

const png = await sharp({ create: { width: 64, height: 36, channels: 3, background: "#ffffff" } })
  .png()
  .toBuffer();
const requestHelpers = await loadD1Module("lib/server/request.ts");
const errors = await loadD1Module("lib/server/academy-studio.ts", {
  BrandStudioInputError: AcademyStudioInputError,
  apiError: requestHelpers.apiError,
});
const artwork = await loadD1Module("lib/server/channel-artwork.ts");
async function setup(t) {
  const f = await fixture(t);
  const api = await loadD1Module("lib/server/academy-h5p-upload.ts", {
    Buffer,
    AcademyStudioInputError,
    academyStudioError: errors.academyStudioError,
    requireSameOrigin: requestHelpers.requireSameOrigin,
    ...artwork,
    createAcademyH5pEditor: f.createAcademyH5pEditor,
  });
  const storageHelpers = await loadD1Module("lib/server/academy-h5p-content-storage.ts", {
    Readable,
  });
  const range = await loadD1Module("lib/server/r2-range.ts", { apiError: requestHelpers.apiError });
  const images = await loadD1Module("lib/server/academy-h5p-image-response.ts", {
    AcademyStudioInputError,
    academyStudioError: errors.academyStudioError,
    createAcademyH5pEditor: f.createAcademyH5pEditor,
    h5pFilePath: storageHelpers.h5pFilePath,
    parseByteRange: range.parseByteRange,
  });
  const url = `https://tngo.tv/api/academy-studio/h5p/${f.draft.id}/ajax?action=files`;
  const form = (options = {}) => {
    const data = new FormData();
    data.set(
      "file",
      new File([options.bytes ?? png], options.name ?? "image.png", {
        type: options.mime ?? "image/png",
      }),
    );
    data.set(
      "field",
      JSON.stringify({ type: options.fieldType ?? "image", name: "backgroundImage" }),
    );
    data.set("contentId", options.contentId ?? "0");
    return data;
  };
  const upload = (body = form(), actor = principal, headers = { origin: "https://tngo.tv" }) =>
    api.uploadAcademyH5pImage(
      new Request(url, { method: "POST", headers, body }),
      f.bucket,
      actor,
      f.draft.id,
      release,
    );
  return { ...f, ...api, ...images, url, form, upload };
}
test("HTTP image upload reauthorizes native D1 and round-trips original bytes only through expiring private R2", async (t) => {
  const f = await setup(t),
    response = await f.upload();
  assert.equal(response.status, 200, await response.clone().text());
  assert.match(response.headers.get("cache-control"), /no-store/);
  const result = await response.json();
  assert.equal(result.width, 64);
  assert.equal(result.height, 36);
  assert.equal(result.mime, "image/png");
  assert.ok(result.path.endsWith("#tmp"));
  const capability = await f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, release);
  const chunks = [];
  for await (const chunk of await capability.editor.temporaryStorage.getFileStream(
    result.path.slice(0, -4),
    capability.user,
  ))
    chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks), png);
  const keys = (await f.bucket.list()).objects.map((object) => object.key);
  assert.equal(keys.filter((key) => key.includes("/temporary/instructor/")).length, 1);
  assert.equal(
    keys.some((key) => key.endsWith("/manifest.json")),
    false,
  );
  assert.equal(
    f.raw.prepare("SELECT status FROM lessons WHERE id='lesson'").get().status,
    "published",
  );
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM lesson_progress").get().n, 0);
});
test("image upload rejects forged media types, active content, video and cross-lesson targets without writes", async (t) => {
  const f = await setup(t),
    before = (await f.bucket.list()).objects.map((object) => object.key);
  for (const options of [
    { bytes: Buffer.from('<svg onload="alert(1)"/>'), name: "image.svg", mime: "image/svg+xml" },
    { bytes: Buffer.from("not a png") },
    { mime: "text/html" },
    { name: "image.jpg" },
    { fieldType: "video" },
    { contentId: "other-lesson" },
  ]) {
    const response = await f.upload(f.form(options));
    assert.ok([400, 404].includes(response.status), await response.text());
  }
  const duplicate = f.form();
  duplicate.append("file", new File([png], "second.png", { type: "image/png" }));
  assert.equal((await f.upload(duplicate)).status, 400);
  assert.deepEqual(
    (await f.bucket.list()).objects.map((object) => object.key),
    before,
  );
});
test("every upload rejects cross-origin, different author and revoked course ownership before storing bytes", async (t) => {
  const f = await setup(t),
    before = (await f.bucket.list()).objects.map((object) => object.key);
  assert.equal(
    (await f.upload(f.form(), principal, { origin: "https://unselected.invalid" })).status,
    403,
  );
  assert.equal((await f.upload(f.form(), { ...principal, accountUserId: "other" })).status, 404);
  f.raw.exec("UPDATE courses SET instructor_user_id='replacement' WHERE id='course'");
  assert.equal((await f.upload()).status, 403);
  assert.deepEqual(
    (await f.bucket.list()).objects.map((object) => object.key),
    before,
  );
});
test("multipart limits apply to the actual stream even when Content-Length is absent or understated", async (t) => {
  const f = await setup(t);
  let canceled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(1024 * 1024));
    },
    cancel() {
      canceled = true;
    },
  });
  const request = new Request(f.url, {
    method: "POST",
    headers: {
      origin: "https://tngo.tv",
      "content-type": "multipart/form-data; boundary=bounded",
      "content-length": "1",
    },
    body,
    duplex: "half",
  });
  const response = await f.uploadAcademyH5pImage(request, f.bucket, principal, f.draft.id, release);
  assert.equal(response.status, 413);
  assert.equal(canceled, true);
  assert.equal(
    (await f.bucket.list()).objects.some((object) => object.key.includes("/temporary/")),
    false,
  );
});

test("private image delivery supports exact byte ranges, HEAD and dropped temporary suffixes", async (t) => {
  const f = await setup(t),
    uploaded = await (await f.upload()).json(),
    filename = uploaded.path.slice(0, -4);
  const base = f.url.split("/ajax?")[0];
  for (const path of [
    `temp-files/${filename}`,
    `content/0/${filename}`,
    `content/lesson/${filename}`,
  ]) {
    const response = await f.academyH5pImageResponse(
      new Request(`${base}/${path}`, { headers: { range: "bytes=2-12" } }),
      f.bucket,
      principal,
      f.draft.id,
      release,
    );
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), `bytes 2-12/${png.length}`);
    assert.equal(response.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png.subarray(2, 13));
  }
  const headOnly = new Proxy(f.bucket, {
    get(target, key) {
      if (key === "get")
        return () => {
          throw new Error("HEAD must not read a body");
        };
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const head = await f.academyH5pImageResponse(
    new Request(`${base}/temp-files/${filename}`, { method: "HEAD" }),
    headOnly,
    principal,
    f.draft.id,
    release,
  );
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("content-length"), String(png.length));
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  const invalid = await f.academyH5pImageResponse(
    new Request(`${base}/temp-files/${filename}`, { headers: { range: "bytes=999999-" } }),
    f.bucket,
    principal,
    f.draft.id,
    release,
  );
  assert.equal(invalid.status, 416);
  assert.equal(invalid.headers.get("content-range"), `bytes */${png.length}`);
});

test("image reads never escape an authorized draft and expired uploads cannot be retrieved", async (t) => {
  const f = await setup(t),
    uploaded = await (await f.upload()).json(),
    filename = uploaded.path.slice(0, -4),
    base = f.url.split("/ajax?")[0];
  for (const path of [
    "temp-files/%2e%2e%2fsecret.png",
    "temp-files/image.svg",
    `content/other/${filename}`,
  ])
    assert.equal(
      (
        await f.academyH5pImageResponse(
          new Request(`${base}/${path}`),
          f.bucket,
          principal,
          f.draft.id,
          release,
        )
      ).status,
      404,
    );
  assert.equal(
    (
      await f.academyH5pImageResponse(
        new Request(`${base}/temp-files/${filename}`),
        f.bucket,
        { ...principal, accountUserId: "other" },
        f.draft.id,
        release,
      )
    ).status,
    404,
  );
  const object = (await f.bucket.list()).objects.find((object) =>
    object.key.includes("/temporary/"),
  );
  await f.bucket.put(object.key, png, { customMetadata: { expiresAt: "1" } });
  const expired = await f.academyH5pImageResponse(
    new Request(`${base}/temp-files/${filename}`),
    f.bucket,
    principal,
    f.draft.id,
    release,
  );
  assert.equal(expired.status, 404);
  assert.equal(expired.headers.get("content-length"), null);
  assert.match(expired.headers.get("content-type"), /application\/json/);
});

test("a draft content image takes precedence over its temporary upload without changing either object", async (t) => {
  const f = await setup(t),
    uploaded = await (await f.upload()).json(),
    filename = uploaded.path.slice(0, -4),
    base = f.url.split("/ajax?")[0];
  const capability = await f.createAcademyH5pEditor(f.bucket, principal, f.draft.id, release);
  const replacement = await sharp({
    create: { width: 32, height: 18, channels: 3, background: "#000000" },
  })
    .png()
    .toBuffer();
  await capability.editor.contentStorage.addFile(
    "lesson",
    filename,
    Readable.from([replacement]),
    capability.user,
  );
  const content = await f.academyH5pImageResponse(
    new Request(`${base}/content/lesson/${filename}`),
    f.bucket,
    principal,
    f.draft.id,
    release,
  );
  assert.deepEqual(Buffer.from(await content.arrayBuffer()), replacement);
  const temporary = await f.academyH5pImageResponse(
    new Request(`${base}/temp-files/${filename}`),
    f.bucket,
    principal,
    f.draft.id,
    release,
  );
  assert.deepEqual(Buffer.from(await temporary.arrayBuffer()), png);
});
