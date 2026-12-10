import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CS7: Channel Studio removes technical jargon and 'Upload 0 private films'", () => {
  const receipt = read("app/brand-studio/media-processing-receipt.tsx");
  assert.match(receipt, /<dt>Master archive<\/dt>/);
  assert.doesNotMatch(receipt, /Original custody/);
  assert.match(receipt, /isOwner && media\.processingJobId/);
  assert.match(receipt, /<summary>Job details<\/summary>/);
  assert.doesNotMatch(receipt, /Processing reference/);

  const trust = read("app/brand-studio/publisher-trust.tsx");
  assert.match(trust, /Trusted publisher — skip manual release review for this channel/);

  const uploader = read("app/brand-studio/brand-media-uploader.tsx");
  assert.match(uploader, /videos\.length === 0\s*\?\s*"Select films to upload"/);
});

test("SO10: /studio/academy queries live D1 counts and links to Course Studio and Bookings", () => {
  const academy = read("app/studio/academy/page.tsx");
  assert.match(academy, /Published courses/);
  assert.match(academy, /Draft courses/);
  assert.match(academy, /Instructor profiles/);
  assert.match(academy, /Active enrolments/);
  assert.match(academy, /\/course-studio\/bookings/);
});

test("PB4: /shooting-sports wires live Sporting Calendar matches and TNGO Sport News", () => {
  const page = read("app/shooting-sports/page.tsx");
  assert.match(page, /listCalendarEvents/);
  assert.match(page, /homepageNewsFeed/);
  assert.match(page, /Upcoming matches/);
  assert.match(page, /TNGO Sport News/);
});
