import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { load } from "./helpers/studios-fixture.mjs";
const json = async (path) =>
  JSON.parse(await readFile(new URL("../" + path, import.meta.url), "utf8"));
const reviewV1 = await json("app/legal/revisions/review-20260914-v1.json");
const reviewV2 = await json("app/legal/revisions/review-20261027-v2.json");
const reviewV3 = await json("app/legal/revisions/review-20261223-v3.json");
const reviewV4 = await json("app/legal/revisions/review-20261223-v4.json");
const manifest = await json("app/legal/release-manifest.json");
const reviewDocuments = reviewV4;
const { resolvePolicyRevision, currentPublishedPolicyRelease } = await load(
  "app/legal/policy-registry.ts",
  { reviewV1, reviewV2, reviewV3, reviewV4, manifest },
);
test("preserved review bytes match every declared hash and exact revision", () => {
  assert.equal(manifest.reviewRevision, "review-20261223-v4");
  for (const [version, documents] of [
    ["review-20261223-v4", reviewV4],
    ["review-20261223-v3", reviewV3],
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
    assert.equal(resolvePolicyRevision(document.key).version, "review-20261223-v4");
    assert.doesNotMatch(resolvePolicyRevision(document.key).markdown, /tngotv/i);
    assert.equal(
      document.markdown,
      reviewV1.find((d) => d.key === document.key).markdown.replaceAll("tngotv.com", "tngo.tv"),
    );
  }
});
test("the published privacy policy names its operator and sign-in provider, and no other supplier", () => {
  const privacy = resolvePolicyRevision("privacy");
  assert.equal(privacy.status, "published");
  assert.match(privacy.markdown, /\*\*TNGO TV, LLC\*\* operates TNGO/);
  assert.match(privacy.markdown, /\*\*Trigger CRM\*\*, a product of \*\*Tervory AI, Inc\.\*\*/);
  assert.doesNotMatch(
    privacy.markdown,
    /Clerk|Cloudflare|Stripe|Google|\bR2\b|PlanetScale|Tactical Nation/i,
  );
  assert.deepEqual(manifest.releases[0].documents.find((d) => d.publishedAt).approval, {
    by: "TNGO TV owner",
    kind: "owner",
    date: "2026-12-23",
  });
  for (const document of reviewV3.filter((d) => d.key !== "privacy"))
    assert.deepEqual(
      document,
      reviewV2.find((d) => d.key === document.key),
    );
});
test("every current policy names TNGO TV, LLC, and only the company name changed", () => {
  for (const document of reviewV4) {
    assert.doesNotMatch(document.markdown, /Tactical Nation/i);
    assert.equal(
      document.markdown,
      reviewV3
        .find((d) => d.key === document.key)
        .markdown.replaceAll("The Tactical Nation, Inc.", "TNGO TV, LLC"),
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
  for (const doc of reviewDocuments.filter((d) => d.key !== "privacy")) {
    assert.equal(resolvePolicyRevision(doc.key).status, "candidate");
    assert.equal(resolvePolicyRevision(doc.key).publishedAt, null);
  }
});
