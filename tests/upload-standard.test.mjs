import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

const { uploadStandardProblem, videoUploadProblem } = await load("lib/domain/upload-standard.ts");
const { isVettedBusiness } = await load("lib/domain/vetted-publish.ts");

test("films, Stories and Flares accept only the agreed sizes and name the file that was refused", () => {
  assert.equal(uploadStandardProblem("film", 1920, 1080, 600), null);
  assert.match(uploadStandardProblem("film", 3840, 2160, 10), /exactly 1920×1080/);
  assert.match(uploadStandardProblem("film", 1280, 720, 30), /1280×720/);
  assert.match(uploadStandardProblem("film", 1920, 1080, 30) ?? "", /^$/);
  assert.match(uploadStandardProblem("film", 1080, 1920, 30), /1080×1920/);
  assert.equal(uploadStandardProblem("story", 1080, 1920, 180), null);
  assert.match(uploadStandardProblem("story", 1080, 1920, 181), /no longer than 3 minutes/);
  assert.match(uploadStandardProblem("story", 720, 1280, 20), /720×1280/);
  assert.equal(uploadStandardProblem("flare", 1080, 1350), null);
  assert.match(uploadStandardProblem("flare", 2160, 2700), /exactly 1080×1350/);
  assert.match(uploadStandardProblem("story", 2160, 3840, 20), /exactly 1080×1920/);
  assert.match(uploadStandardProblem("flare", 1080, 1080), /1080×1080/);
  assert.match(videoUploadProblem(null, null, 10), /unknown size/);
  assert.equal(videoUploadProblem(1920, 1080, 90), null);
  assert.equal(videoUploadProblem(1080, 1920, 20), null);
});

test("vetted businesses can publish and academy review is unchanged", async () => {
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
  const academy = await readFile(
    new URL("../lib/server/academy-media.ts", import.meta.url),
    "utf8",
  );
  assert.match(academy, /quarantined/);
  assert.match(academy, /rightsConfirmed !== true/);
  assert.doesNotMatch(academy, /upload-standard|isVettedBusiness/);
});

test("the site player uses hls.js before trusting the browser playlist claim", async () => {
  const library = await readFile(
    new URL("../app/manufacturers/official-media-library.tsx", import.meta.url),
    "utf8",
  );
  const gate = library.indexOf("if (Hls.isSupported())");
  const native = library.indexOf('video.canPlayType("application/vnd.apple.mpegurl")');
  assert.ok(gate > 0 && native > gate);
  assert.match(library, /media\.error\?\.code === 4/);
  assert.match(library, /hlsRef\.current\) return/);
  assert.match(library, /Up next/);
  assert.match(library, /officialFormat-\$\{kind\}/);
  assert.match(library, /title="Films"/);
  assert.match(library, /title="Stories"/);
  assert.match(library, /<BrandFlares/);
});
