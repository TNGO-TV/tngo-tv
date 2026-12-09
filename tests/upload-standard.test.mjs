import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

const { uploadStandardProblem, videoUploadProblem } = await load("lib/domain/upload-standard.ts");
const { isVettedBusiness } = await load("lib/domain/vetted-publish.ts");

test("films, Stories and Flares accept TNGO's exact shape at TNGO size or larger and name the file that was refused", () => {
  assert.equal(uploadStandardProblem("film", 1920, 1080, 600), null);
  assert.equal(uploadStandardProblem("film", 3840, 2160, 10), null);
  assert.equal(uploadStandardProblem("film", 2560, 1440, 10), null);
  assert.match(uploadStandardProblem("film", 1921, 1080, 10), /exactly 16:9, at least 1920×1080/);
  assert.match(uploadStandardProblem("film", 960, 540, 10), /960×540/);
  assert.match(uploadStandardProblem("film", 1280, 720, 30), /1280×720/);
  assert.match(uploadStandardProblem("film", 1920, 1080, 30) ?? "", /^$/);
  assert.match(uploadStandardProblem("film", 1080, 1920, 30), /1080×1920/);
  assert.equal(uploadStandardProblem("story", 1080, 1920, 180), null);
  assert.match(uploadStandardProblem("story", 1080, 1920, 181), /no longer than 3 minutes/);
  assert.match(uploadStandardProblem("story", 720, 1280, 20), /720×1280/);
  assert.equal(uploadStandardProblem("flare", 1080, 1350), null);
  assert.equal(uploadStandardProblem("flare", 2160, 2700), null);
  assert.equal(uploadStandardProblem("flare", 1440, 1800), null);
  assert.match(
    uploadStandardProblem("flare", 1350, 1688),
    /exactly 4:5 photos, at least 1080×1350/,
  );
  assert.match(uploadStandardProblem("flare", 864, 1080), /864×1080/);
  assert.equal(uploadStandardProblem("story", 2160, 3840, 20), null);
  assert.match(uploadStandardProblem("story", 2160, 3840, 200), /no longer than 3 minutes/);
  assert.equal(videoUploadProblem(3840, 2160, 90), null);
  assert.match(uploadStandardProblem("flare", 1080, 1080), /1080×1080/);
  assert.match(videoUploadProblem(null, null, 10), /unknown size/);
  assert.equal(videoUploadProblem(1920, 1080, 90), null);
  assert.equal(videoUploadProblem(1080, 1920, 20), null);
});

test("vetted businesses can publish", async () => {
  assert.equal(
    isVettedBusiness({
      channelType: "manufacturer",
      verificationStatus: "verified",
      publishingStatus: "active",
    }),
    true,
  );
  assert.equal(
    isVettedBusiness({
      channelType: "business",
      verificationStatus: "verified",
      publishingStatus: "active",
    }),
    true,
  );
  assert.equal(
    isVettedBusiness({
      channelType: "creator",
      verificationStatus: "verified",
      publishingStatus: "active",
    }),
    false,
  );
  assert.equal(
    isVettedBusiness({
      channelType: "manufacturer",
      verificationStatus: "pending",
      publishingStatus: "active",
    }),
    false,
  );
});

test("the official media library plays in TngoPlayer and keeps its rows", async () => {
  const library = await readFile(
    new URL("../app/manufacturers/official-media-library.tsx", import.meta.url),
    "utf8",
  );
  assert.match(library, /<TngoPlayer/);
  assert.doesNotMatch(library, /hls\.js|Hls\./);
  assert.match(library, /Up next/);
  assert.match(library, /officialFormat-\$\{kind\}/);
  assert.match(library, /title="Films"/);
  assert.match(library, /title="Stories"/);
  assert.match(library, /<BrandFlares/);
});
