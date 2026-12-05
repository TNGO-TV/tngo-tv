import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

const drive = await import(new URL("../lib/domain/drive-intake.ts", import.meta.url));

test("shared Drive intake remains read-only, private and draft-only", () => {
  assert.equal(drive.TNGO_SHARED_DRIVE_ROOT_ID, "1lG0tzoeyAXsrDmp1sZrSwLZ-Hd6uv3Fk");
  assert.deepEqual(drive.sharedDrivePolicy, {
    accessMode: "read_only",
    oneWayCopy: true,
    archiveVisibility: "private",
    importedContentStatus: "draft_only",
    automaticPublish: false,
    automaticSyndication: false,
  });
  assert.deepEqual(drive.hardyDrivePolicy, drive.sharedDrivePolicy);
});

test("all Strategy paths and both Grayboe legal-demand files are permanently excluded", () => {
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({ path: "Hardy Rifles/01. Strategy/launch-plan.pdf" }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({
      path: "Grayboe Rifle Stocks/01. strategy/forecast.xlsx",
    }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({ sourceFileId: "1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg" }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({ sourceFileId: "1P1t548M8ASIHRFt36XA9TXbQ4MLfES-z" }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({
      title: "  Letter   of Demand Edco Services (Pty) Ltd .pdf  ",
    }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({
      title: "Letter of Demand Edco Services (Pty) Ltd .pdf — Jonathan’s MacBook Pro",
    }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({
      path: "Grayboe Rifle Stocks/Official/New Grayboe Logo, Black.png",
    }),
    false,
  );
});

test("Hardy allowlisting is preserved and the planner fails closed for permanent exclusions", () => {
  assert.equal(drive.isAllowlistedHardyPath("Hardy Rifles/The HYBRID/The HYBRID_0.png"), true);
  assert.equal(drive.isAllowlistedHardyPath("Hardy Rifles/01. Strategy/plan.pdf"), false);

  const item = (sourceFileId, title, path, dedupKey) => ({
    sourceFileId,
    title,
    path,
    dedupKey,
    mimeType: "application/pdf",
    byteSize: 1,
    modifiedTime: null,
    classification: "supporting_file",
    collection: "The Hardy Standard",
    modelTags: [],
  });
  const plan = drive.buildResumableCopyPlan(
    [
      item(
        "1lL8t21SdfkrcWqjxiF4b_uCkjvWYOnPg",
        "renamed.pdf",
        "Hardy Rifles/Legal/renamed.pdf",
        "excluded-by-id",
      ),
      item("safe", "owner-guide.pdf", "Hardy Rifles/Owner Guides/owner-guide.pdf", "safe"),
    ],
    0,
    new Set(),
    1,
  );
  assert.deepEqual(
    plan.batch.map(({ sourceFileId }) => sourceFileId),
    ["safe"],
  );
  assert.equal(plan.outputStatus, "draft_only");
  assert.equal(plan.sourceMutation, false);
  assert.equal(plan.automaticPublish, false);
  assert.equal(plan.automaticSyndication, false);
});

test("media orientation is derived only from valid source dimensions", () => {
  assert.equal(drive.mediaOrientation(676, 1280), "portrait");
  assert.equal(drive.mediaOrientation(1920, 1080), "landscape");
  assert.equal(drive.mediaOrientation(1080, 1080), "square");
  assert.equal(drive.mediaOrientation(null, 1080), "unknown");
  assert.equal(drive.mediaOrientation(1920, undefined), "unknown");
  assert.equal(drive.mediaOrientation(0, 1080), "unknown");
  assert.equal(drive.mediaOrientation(Number.NaN, 1080), "unknown");
});

test("new POF videos are authentic owner-only previews and remain private drafts", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../data/pof-video-intake-manifest.json", import.meta.url), "utf8"),
  );
  const previews = JSON.parse(
    await readFile(new URL("../data/pof-private-previews.json", import.meta.url), "utf8"),
  );
  assert.equal(manifest.source.accessMode, "read_only");
  assert.equal(manifest.source.scanMode, "read_only_copy_for_owner_preview");
  assert.equal(manifest.policy.archiveVisibility, "private");
  assert.equal(manifest.policy.automaticPublish, false);
  assert.equal(manifest.policy.automaticSyndication, false);
  assert.equal(manifest.policy.databaseMediaRowsCreated, true);
  assert.equal(manifest.policy.liveChannelContentCreated, true);
  assert.equal(manifest.policy.localMediaIngestion, true);
  assert.equal(manifest.policy.ownerOnlyPreview, true);
  assert.equal(manifest.policy.sourceMutation, false);
  assert.equal(manifest.items.length, 3);
  assert.equal(previews.source.accessMode, "read_only");
  assert.equal(previews.policy.siteVisibility, "owner_only");
  assert.equal(previews.policy.externalSourceNavigation, false);
  assert.equal(previews.items.length, 3);
  assert.deepEqual(
    manifest.items.map(({ sourceFileId }) => sourceFileId),
    [
      "1v_OfKDYfVCf6Q9eVqr6m84qlF9-l2pMR",
      "1nMx79o1kKXz_EK8PdMX6izila9ynlj-p",
      "1FbBd0awCp6tPGT8AIKMgZdxuq6_UhZ0_",
    ],
  );
  assert.ok(
    manifest.items.every(
      (item) =>
        item.reviewStatus === "unreviewed" &&
        item.publicationStatus === "draft_only" &&
        item.storageStatus === "awaiting_private_archive" &&
        item.canDownload === true &&
        item.video.orientation === drive.mediaOrientation(item.video.width, item.video.height),
    ),
  );

  for (const item of previews.items) {
    assert.equal(item.path, undefined);
    assert.ok(
      manifest.items.some(
        (candidate) =>
          candidate.sourceFileId === item.sourceFileId &&
          candidate.previewPath === undefined &&
          candidate.byteSize === item.byteSize &&
          candidate.sha256 === item.sha256,
      ),
    );
  }
});

test("founding-brand provenance records only authentic supplied logo bytes", async () => {
  const provenance = JSON.parse(
    await readFile(new URL("../data/brand-asset-provenance.json", import.meta.url), "utf8"),
  );
  assert.equal(provenance.sourceRoot.folderId, drive.TNGO_SHARED_DRIVE_ROOT_ID);
  assert.equal(provenance.sourceRoot.accessMode, "read_only");
  assert.equal(provenance.policy.importedContentStatus, "draft_only");
  assert.equal(provenance.policy.automaticPublish, false);
  assert.equal(provenance.policy.automaticSyndication, false);
  assert.equal(provenance.policy.videoIngestion, "none");
  assert.deepEqual(provenance.permanentExclusions.fileIds, [
    ...drive.GRAYBOE_LEGAL_DEMAND_FILE_IDS,
  ]);
  assert.deepEqual(
    provenance.assets.map((asset) => asset.brand),
    [
      "Hardy Rifles",
      "POF USA",
      "POF USA",
      "Archon Firearms",
      "Archon Firearms",
      "Archon Firearms",
      "Archon Firearms",
      "Grayboe Rifle Stocks",
    ],
  );

  const outputs = provenance.assets.flatMap((asset) => asset.outputs ?? [asset.output]);
  assert.equal(outputs.length, 9);
  assert.ok(outputs.every((output) => output.path.endsWith(".png")));
  for (const output of outputs) {
    const file = new URL(`../public${output.path}`, import.meta.url);
    if (/^\/(?:hardy\/|brands\/(?:hardy|archon|grayboe)\/)/.test(output.path)) {
      await assert.rejects(readFile(file), { code: "ENOENT" });
      continue;
    }
    const bytes = await readFile(file);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), output.sha256, output.path);
  }
});

test("transparent brand lockups remain authentic PNG derivatives with recorded provenance", async () => {
  const provenance = JSON.parse(
    await readFile(new URL("../data/brand-logo-presentations.json", import.meta.url), "utf8"),
  );

  assert.match(
    provenance.method,
    /no generative editing, redrawing, tracing, or text substitution/i,
  );
  assert.equal(provenance.sourcePolicy.accessMode, "read_only");
  assert.equal(provenance.sourcePolicy.sourceMutation, false);
  assert.equal(provenance.outputs.length, 3);

  for (const output of provenance.outputs) {
    assert.match(output.sourcePath, /\.png$/);
    assert.match(output.outputPath, /\.png$/);
    const file = new URL(`../public${output.outputPath}`, import.meta.url);
    if (/^\/(?:hardy\/|brands\/(?:hardy|archon|grayboe)\/)/.test(output.outputPath)) {
      await assert.rejects(readFile(file), { code: "ENOENT" });
      continue;
    }
    const bytes = await readFile(file);
    assert.equal(bytes.byteLength, output.byteSize, output.outputPath);
    assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", output.outputPath);
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      output.sha256,
      output.outputPath,
    );
  }
});
