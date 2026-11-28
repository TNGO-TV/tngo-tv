import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { load } from "./helpers/studios-fixture.mjs";
const json = async (path) =>
  JSON.parse(await readFile(new URL("../" + path, import.meta.url), "utf8"));
const reviewV1 = await json("app/legal/revisions/review-20260914-v1.json");
const reviewV2 = await json("app/legal/revisions/review-20261027-v2.json");
const manifest = await json("app/legal/release-manifest.json");
const reviewDocuments = reviewV2;
const { resolvePolicyRevision, currentPublishedPolicyRelease } = await load(
  "app/legal/policy-registry.ts",
  { reviewV1, reviewV2, manifest },
);
test("preserved review bytes match every declared hash and exact revision", () => {
  assert.equal(manifest.reviewRevision, "review-20261027-v2");
  for (const [version, documents] of [
    ["review-20261027-v2", reviewV2],
    ["review-20260914-v1", reviewV1],
  ]) {
    const release = manifest.releases.find((r) => r.version === version);
    assert.equal(documents.length, 5);
    for (const document of documents) {
      const hash = createHash("sha256").update(document.markdown, "utf8").digest("hex");
      assert.equal(hash, document.sha256);
      const resolved = resolvePolicyRevision(document.key, { version, sha256: hash });
      assert.equal(resolved.markdown, document.markdown);
      assert.equal(resolved.version, version);
      assert.equal(
        resolved.sha256,
        release.documents.find((d) => d.documentKey === document.key).sha256,
      );
    }
  }
});
test("the current review copy names only tngo.tv mailboxes; the earlier revision keeps its exact bytes", () => {
  for (const document of reviewV2) {
    assert.equal(resolvePolicyRevision(document.key).version, "review-20261027-v2");
    assert.doesNotMatch(resolvePolicyRevision(document.key).markdown, /tngotv/i);
    assert.equal(
      document.markdown,
      reviewV1.find((d) => d.key === document.key).markdown.replaceAll("tngotv.com", "tngo.tv"),
    );
  }
});
test("partial, duplicate, unknown and mismatched selectors cannot serve a newer or different document", () => {
  const doc = reviewDocuments[0];
  const valid = { version: manifest.reviewRevision, sha256: doc.sha256 };
  for (const selectors of [
    { version: valid.version },
    { sha256: valid.sha256 },
    { ...valid, version: "missing" },
    { ...valid, sha256: "f".repeat(64) },
    { ...valid, version: [valid.version, valid.version] },
    { ...valid, sha256: [valid.sha256] },
    { ...valid, version: "" },
    { ...valid, sha256: "" },
  ]) {
    assert.equal(resolvePolicyRevision(doc.key, selectors), null);
  }
  assert.equal(resolvePolicyRevision("missing", valid), null);
  assert.equal(resolvePolicyRevision(reviewDocuments[1].key, valid), null);
});
test("reading a candidate does not activate account or creator acceptance", () => {
  assert.equal(currentPublishedPolicyRelease(), null);
  assert.equal(manifest.activePublishedRevision, null);
  for (const doc of reviewDocuments) {
    assert.equal(resolvePolicyRevision(doc.key).status, "candidate");
    assert.equal(resolvePolicyRevision(doc.key).publishedAt, null);
  }
});
