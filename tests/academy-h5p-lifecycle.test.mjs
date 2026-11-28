import test from "node:test";
import assert from "node:assert/strict";
import {
  fixture,
  principal,
  release,
  AcademyStudioInputError,
} from "./support/academy-h5p-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { Readable } from "node:stream";
const content = await loadD1Module("lib/server/academy-h5p-content-storage.ts", { Readable });
const attachments = await loadD1Module("lib/server/academy-h5p-save-attachments.ts", content);
test("close and expiry collect failed-save files and temporary uploads while retaining committed images and immutable publications", async (t) => {
  const f = await fixture(t);
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    AcademyStudioInputError,
  });
  const drafts = await loadD1Module("lib/server/academy-h5p-drafts.ts", {
    ...f.deps,
    ...content,
    studioScope: studio.studioScope,
    AcademyStudioInputError,
  });
  const life = await loadD1Module("lib/server/academy-h5p-lifecycle.ts", {
    getD1: () => f.db,
    ...attachments,
    ...drafts,
  });
  const prefix = `academy/h5p/org_tngo/course/lesson/${f.draft.id}/`;
  await f.bucket.put(
    prefix + "manifest.json",
    JSON.stringify({ metadata: {}, parameters: { image: { path: "images/keep.png" } } }),
  );
  for (const path of [
    "files/images/keep.png",
    "files/images/failed.png",
    "temporary/instructor/upload.png",
  ])
    await f.bucket.put(prefix + path, "private");
  await f.bucket.put("academy/h5p/publications/reviewed/files/images/keep.png", "published");
  await life.closeH5pDraft(f.bucket, principal, f.draft.id, release.id);
  assert.ok(await f.bucket.head(prefix + "manifest.json"));
  assert.ok(await f.bucket.head(prefix + "files/images/keep.png"));
  assert.equal(await f.bucket.head(prefix + "files/images/failed.png"), null);
  assert.equal(await f.bucket.head(prefix + "temporary/instructor/upload.png"), null);
  assert.ok(await f.bucket.head("academy/h5p/publications/reviewed/files/images/keep.png"));
  assert.ok(
    f.raw.prepare("SELECT closed_at FROM academy_h5p_drafts WHERE id=?").get(f.draft.id).closed_at,
  );
  // Simulate a late R2 put from an upload already in flight at close.
  await f.bucket.put(prefix + "files/images/late.png", "orphan");
  await life.collectH5pDrafts(f.db, f.bucket);
  assert.equal(await f.bucket.head(prefix + "files/images/late.png"), null);
  f.raw
    .prepare(
      "UPDATE academy_h5p_drafts SET closed_at=NULL,expires_at=datetime('now','-1 minute') WHERE id=?",
    )
    .run(f.draft.id);
  await f.bucket.put(prefix + "files/images/expired.png", "orphan");
  await life.collectH5pDrafts(f.db, f.bucket);
  assert.equal(await f.bucket.head(prefix + "files/images/expired.png"), null);
  assert.ok(await f.bucket.head(prefix + "files/images/keep.png"));
});
