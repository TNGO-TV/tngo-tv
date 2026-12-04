import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../lib/server/r2-multipart.ts", import.meta.url), "utf8");
const routeSource = await readFile(
  new URL("../app/api/studio/media-uploads/[uploadId]/complete/route.ts", import.meta.url),
  "utf8",
);
const queueRouteSource = await readFile(
  new URL("../app/api/studio/media-uploads/route.ts", import.meta.url),
  "utf8",
);
const intakePageSource = await readFile(
  new URL("../app/studio/intake/page.tsx", import.meta.url),
  "utf8",
);
const compiled = transpileFixture(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  },
  fileName: "r2-multipart.ts",
}).outputText;
const { archiveIdentityFailure, canReverifyArchiveIdentity, resolveMultipartArchive } =
  await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);

const expected = {
  byteSize: 10_754_363,
  organizationId: "org_tngo",
  assetId: "asset_test",
};
const canonicalArchive = {
  size: expected.byteSize,
  etag: "archive-etag",
  customMetadata: {
    organization: expected.organizationId,
    asset: expected.assetId,
  },
};

function r2Harness({ heads, completeResult = {}, completeError = null }) {
  const calls = { head: 0, resume: 0, complete: 0 };
  const remainingHeads = [...heads];
  const bucket = {
    async head() {
      calls.head += 1;
      return remainingHeads.shift() ?? null;
    },
    resumeMultipartUpload() {
      calls.resume += 1;
      return {
        async complete() {
          calls.complete += 1;
          if (completeError) throw completeError;
          return completeResult;
        },
      };
    },
  };
  return { bucket, calls };
}

const input = {
  storageKey: "private-ingest/org_tngo/asset_test/source",
  providerUploadId: "upload-provider-test",
  parts: [
    { partNumber: 1, etag: "part-one" },
    { partNumber: 2, etag: "part-two" },
  ],
};

test("multipart completion validates canonical HEAD metadata when complete omits it", async () => {
  const harness = r2Harness({
    heads: [null, canonicalArchive],
    completeResult: { size: expected.byteSize, etag: "archive-etag" },
  });
  const archived = await resolveMultipartArchive(harness.bucket, input);

  assert.equal(archived, canonicalArchive);
  assert.equal(archiveIdentityFailure(archived, expected), "");
  assert.deepEqual(harness.calls, { head: 2, resume: 1, complete: 1 });
});

test("canonical HEAD metadata mismatch remains quarantinable", async () => {
  const wrongArchive = {
    ...canonicalArchive,
    customMetadata: { organization: "org_other", asset: expected.assetId },
  };
  const harness = r2Harness({ heads: [null, wrongArchive] });
  const archived = await resolveMultipartArchive(harness.bucket, input);

  assert.equal(archiveIdentityFailure(archived, expected), "archive_metadata_mismatch");
});

test("an existing completed object is idempotently reused without completing again", async () => {
  const harness = r2Harness({ heads: [canonicalArchive] });
  const archived = await resolveMultipartArchive(harness.bucket, input);

  assert.equal(archived, canonicalArchive);
  assert.deepEqual(harness.calls, { head: 1, resume: 0, complete: 0 });
});

test("NoSuchUpload is recovered when a concurrent completion is visible by HEAD", async () => {
  const missing = new Error("The specified multipart upload does not exist");
  missing.name = "NoSuchUpload";
  const harness = r2Harness({ heads: [null, canonicalArchive], completeError: missing });
  const archived = await resolveMultipartArchive(harness.bucket, input);

  assert.equal(archived, canonicalArchive);
  assert.deepEqual(harness.calls, { head: 2, resume: 1, complete: 1 });
});

test("a successful complete with no readable object fails retryably instead of reporting missing", async () => {
  const harness = r2Harness({ heads: [null, null] });

  await assert.rejects(
    resolveMultipartArchive(harness.bucket, input),
    /completion succeeded but the completed object was not readable/,
  );
  assert.deepEqual(harness.calls, { head: 2, resume: 1, complete: 1 });
});

test("only the known metadata false-positive quarantine is eligible for re-verification", () => {
  assert.equal(
    canReverifyArchiveIdentity("integrity_quarantined", "archive_metadata_mismatch"),
    true,
  );
  assert.equal(canReverifyArchiveIdentity("integrity_quarantined", "archive_size_mismatch"), false);
  assert.equal(canReverifyArchiveIdentity("uploading", "archive_metadata_mismatch"), false);
  assert.match(
    routeSource,
    /status = 'integrity_quarantined' AND failure_code = 'archive_metadata_mismatch'/,
  );
  assert.doesNotMatch(
    routeSource,
    /status = 'integrity_quarantined' AND failure_code = 'archive_size_mismatch'/,
  );
  assert.match(routeSource, /const completionFromStatus = canReverifyArchive/);
  assert.match(queueRouteSource, /mu\.failure_code AS failureCode/);
  assert.match(
    intakePageSource,
    /upload\.status === "integrity_quarantined"[\s\S]*?upload\.failureCode === "archive_metadata_mismatch"/,
  );
  assert.match(intakePageSource, />Re-verify archive<\/button>/);
});
