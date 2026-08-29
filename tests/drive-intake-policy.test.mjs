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
    drive.isPermanentlyExcludedDriveItem({ path: "Grayboe Rifle Stocks/01. strategy/forecast.xlsx" }),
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
    drive.isPermanentlyExcludedDriveItem({ title: "  Letter   of Demand Edco Services (Pty) Ltd .pdf  " }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({
      title: "Letter of Demand Edco Services (Pty) Ltd .pdf — Jonathan’s MacBook Pro",
    }),
    true,
  );
  assert.equal(
    drive.isPermanentlyExcludedDriveItem({ path: "Grayboe Rifle Stocks/Official/New Grayboe Logo, Black.png" }),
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
  assert.deepEqual(plan.batch.map(({ sourceFileId }) => sourceFileId), ["safe"]);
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

test("new POF videos remain metadata-only private draft candidates", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../data/pof-video-intake-manifest.json", import.meta.url), "utf8"),
  );
  assert.equal(manifest.source.accessMode, "read_only");
  assert.equal(manifest.source.scanMode, "metadata_only");
  assert.equal(manifest.policy.archiveVisibility, "private");
  assert.equal(manifest.policy.automaticPublish, false);
  assert.equal(manifest.policy.automaticSyndication, false);
  assert.equal(manifest.policy.databaseMediaRowsCreated, false);
  assert.equal(manifest.policy.liveChannelContentCreated, false);
  assert.equal(manifest.policy.localMediaIngestion, false);
  assert.equal(manifest.items.length, 3);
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
        item.storageStatus === "metadata_only_not_ingested" &&
        item.canDownload === true &&
        item.video.orientation === drive.mediaOrientation(item.video.width, item.video.height),
    ),
  );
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
  assert.deepEqual(provenance.permanentExclusions.fileIds, [...drive.GRAYBOE_LEGAL_DEMAND_FILE_IDS]);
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
    const bytes = await readFile(new URL(`../public${output.path}`, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), output.sha256, output.path);
  }
});
