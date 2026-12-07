import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(
  new URL("../lib/client/public-film-release.ts", import.meta.url),
  "utf8",
);
const compiled = transpileFixture(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { canReleaseFilm, publishApprovedFilm, releaseFingerprint } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);
const film = () => ({
  id: "official_film",
  channel: { id: "channel", slug: "hardy-rifles", name: "Hardy Rifles" },
  source: { filename: "authentic.mov" },
  release: {
    version: 1,
    publicApprovedAt: null,
    automaticPublish: false,
    automaticSyndication: false,
  },
  editorial: { curatedTitle: "Official film", version: 0, cardArtworkPath: "/authentic.jpg" },
  playback: { status: "stream_ready", sourceKind: "mux", version: 2 },
  archive: {
    assetId: "asset",
    provider: "r2_owned",
    verificationStatus: "verified",
    verifiedAt: "2026-09-05",
  },
  stream: { assetStatus: "ready", jobStatus: "ready", accessPolicy: "signed_required" },
  rights: {
    uploadId: "upload",
    owner: "Hardy Rifles",
    confirmed: true,
    musicStatus: "licensed",
    publicReleaseConfirmed: false,
    declarationVersion: 2,
  },
});
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });

test("public batch excludes unready, rights-blocked, already released and static-preview films", () => {
  assert.ok(canReleaseFilm(film()));
  const changes = [
    ["release", "publicApprovedAt", "approved"],
    ["release", "automaticPublish", true],
    ["release", "automaticSyndication", true],
    ["rights", "confirmed", false],
    ["rights", "musicStatus", "unconfirmed"],
    ["rights", "declarationVersion", 0],
    ["archive", "verificationStatus", "pending"],
    ["archive", "assetId", null],
    ["playback", "sourceKind", "public_site_asset"],
    ["stream", "jobStatus", "processing"],
    ["stream", "accessPolicy", "unverified"],
  ];
  for (const [group, field, value] of changes) {
    const item = film();
    item[group][field] = value;
    assert.equal(canReleaseFilm(item), false, `${group}.${field}`);
  }
});

test("public release records explicit rights first then publishes only the same reviewed film", async () => {
  const original = film();
  const current = film();
  const calls = [];
  await publishApprovedFilm(original, async (url, options) => {
    calls.push([url, options]);
    if (!options.method) return response({ items: [current] });
    if (url.endsWith("/rights")) {
      const body = JSON.parse(options.body);
      assert.equal(body.publicReleaseConfirmed, true);
      assert.equal(body.expectedVersion, 2);
      current.rights.publicReleaseConfirmed = true;
      current.rights.declarationVersion++;
      return response({ upload: { declarationVersion: 3 } });
    }
    assert.equal(url, "/api/studio/official-channel-media/official_film/release");
    assert.deepEqual(JSON.parse(options.body), {
      action: "approve_public",
      expectedVersion: 1,
      expectedUploadId: "upload",
      expectedAssetId: "asset",
      expectedRightsDeclarationVersion: 3,
    });
    return response({ media: { releaseVersion: 2 } });
  });
  assert.equal(calls.length, 4);
  assert.ok(calls.every(([url]) => !/submit|processing|syndicat|social/.test(url)));
});

test("already confirmed release permission does not create another rights declaration", async () => {
  const item = film();
  item.rights.publicReleaseConfirmed = true;
  const calls = [];
  await publishApprovedFilm(item, async (url, options) => {
    calls.push(url);
    return response(options.method ? { media: {} } : { items: [item] });
  });
  assert.equal(calls.length, 2);
  assert.ok(!calls.some((url) => url.endsWith("/rights")));
});

test("stale review and changed master fail before a write", async () => {
  for (const mutate of [
    (item) => item.release.version++,
    (item) => (item.archive.assetId = "replacement"),
    (item) => item.rights.declarationVersion++,
  ]) {
    const target = film();
    const current = film();
    mutate(current);
    let writes = 0;
    await assert.rejects(
      publishApprovedFilm(target, async (_url, options) => {
        if (options.method) writes++;
        return response({ items: [current] });
      }),
      /changed/,
    );
    assert.equal(writes, 0);
  }
});

test("rights failure never attempts publication", async () => {
  const item = film();
  let releases = 0;
  await assert.rejects(
    publishApprovedFilm(item, async (url, options) => {
      if (url.endsWith("/release")) releases++;
      return options.method
        ? response({ message: "Rights conflict" }, 409)
        : response({ items: [item] });
    }),
    /Rights conflict/,
  );
  assert.equal(releases, 0);
});

test("concurrent change after rights write cannot be included in the approved batch", async () => {
  const target = film();
  const current = film();
  let releases = 0;
  await assert.rejects(
    publishApprovedFilm(target, async (url, options) => {
      if (!options.method) return response({ items: [current] });
      if (url.endsWith("/release")) releases++;
      current.rights.declarationVersion += 2;
      current.rights.publicReleaseConfirmed = true;
      return response({ upload: {} });
    }),
    /rights declaration changed/,
  );
  assert.equal(releases, 0);
});

test("failed release is surfaced and a completed release is excluded on refresh", async () => {
  const item = film();
  item.rights.publicReleaseConfirmed = true;
  await assert.rejects(
    publishApprovedFilm(item, async (_url, options) =>
      options.method ? response({ message: "Refresh required" }, 409) : response({ items: [item] }),
    ),
    /Refresh required/,
  );
  item.release.publicApprovedAt = "2026-09-05";
  assert.equal(canReleaseFilm(item), false);
});

test("approval fingerprint changes when the exact selected media or rights version changes", () => {
  const original = film();
  const changed = film();
  changed.rights.declarationVersion++;
  assert.notEqual(releaseFingerprint(original), releaseFingerprint(changed));
});

const routeSource = await readFile(
  new URL("../app/api/studio/official-channel-media/[mediaId]/release/route.ts", import.meta.url),
  "utf8",
);
const mockedRoute =
  routeSource.replace(/^import .*;\r?\n/gm, "") +
  `
export function setTestRecord(value) { record = value; writes = []; }
export function getTestWrites() { return writes; }
let record; let writes = [];
function getD1() { return {
  prepare(sql) { return { bind(...args) { return { sql, args, first: async () => record }; } }; },
  async batch(statements) { writes.push(...statements); return statements.map(() => ({ meta: { changes: 1 } })); }
}; }
async function requireStudioOwner() { return { actor: 'owner@example.com', organizationId: 'org_tngo' }; }
function requestId() { return 'test'; }
function apiError(error, message, status = 400) { return Response.json({ error, message }, { status }); }
`;
const routeCompiled = transpileFixture(mockedRoute, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const route = await import(
  `data:text/javascript;base64,${Buffer.from(routeCompiled).toString("base64")}`
);
const record = () => ({
  mediaId: "official_film",
  uploadId: "upload",
  assetId: "asset",
  rightsDeclarationVersion: 3,
  releaseVersion: 1,
  automaticPublish: 0,
  automaticSyndication: 0,
  archiveProvider: "r2_owned",
  videoProvider: "mux",
  providerAssetId: "MuxAsset0001",
  uploadStatus: "archive_validated",
  archiveVerificationStatus: "verified",
  archiveVerifiedAt: "2026-09-05",
  rightsConfirmed: 1,
  publicReleaseConfirmed: 1,
  musicRightsStatus: "licensed",
  assetStatus: "ready",
  processingStatus: "ready",
  playbackStatus: "stream_ready",
  streamAccessPolicy: "signed_required",
  uploadVersion: 7,
});
const pins = {
  action: "approve_public",
  expectedVersion: 1,
  expectedRightsDeclarationVersion: 3,
  expectedUploadId: "upload",
  expectedAssetId: "asset",
};
const callRoute = (body) =>
  route.POST(
    new Request("https://tngo.tv/api/test", { method: "POST", body: JSON.stringify(body) }),
    { params: Promise.resolve({ mediaId: "official_film" }) },
  );

test("release endpoint rejects changed exact approval pins without any writes", async () => {
  for (const changed of [
    { rightsDeclarationVersion: 4 },
    { uploadId: "other" },
    { assetId: "other" },
    { releaseVersion: 2 },
  ]) {
    route.setTestRecord({ ...record(), ...changed });
    assert.equal((await callRoute(pins)).status, 409);
    assert.equal(route.getTestWrites().length, 0);
  }
});

test("release endpoint requires complete valid pins while preserving legacy callers", async () => {
  for (const incomplete of [
    { expectedUploadId: "upload" },
    { ...pins, expectedRightsDeclarationVersion: 0 },
    { ...pins, expectedAssetId: undefined },
  ]) {
    route.setTestRecord(record());
    assert.equal(
      (await callRoute({ action: "approve_public", expectedVersion: 1, ...incomplete })).status,
      400,
    );
    assert.equal(route.getTestWrites().length, 0);
  }
  route.setTestRecord(record());
  assert.equal((await callRoute({ action: "approve_public", expectedVersion: 1 })).status, 200);
});

test("atomic release condition includes every reviewed pin with complete SQL bindings", async () => {
  route.setTestRecord(record());
  assert.equal((await callRoute(pins)).status, 200);
  const statements = route.getTestWrites();
  for (const statement of statements)
    assert.equal((statement.sql.match(/\?/g) || []).length, statement.args.length);
  const update = statements[0];
  assert.match(update.sql, /current_upload\.id = \?/);
  assert.match(update.sql, /current_asset\.id = \?/);
  assert.match(update.sql, /MAX\(current_rights\.declaration_version\)/);
  assert.deepEqual(update.args.slice(-6), ["upload", "upload", "asset", "asset", 3, 3]);
});
