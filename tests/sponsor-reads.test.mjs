import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./helpers/studios-fixture.mjs";
import { fixture } from "./support/creator-submission-fixture.mjs";

const reads = await load("lib/domain/sponsor-reads.ts");
const defaults = reads.sponsorReadSettings({});

test("sponsor read caps follow the owner's rules and are settings", () => {
  assert.deepEqual(defaults, {
    shortVideoMax: 1,
    longVideoMax: 2,
    longFromMinutes: 20,
    maxSeconds: 60,
  });
  assert.equal(reads.sponsorReadCap(19 * 60_000, defaults), 1);
  assert.equal(reads.sponsorReadCap(20 * 60_000, defaults), 2);
  const custom = reads.sponsorReadSettings({
    TNGO_SPONSOR_READS_SHORT_MAX: "0",
    TNGO_SPONSOR_READ_MAX_SECONDS: "30",
    TNGO_SPONSOR_READS_LONG_MAX: "nonsense",
  });
  assert.equal(custom.shortVideoMax, 0);
  assert.equal(custom.maxSeconds, 30);
  assert.equal(custom.longVideoMax, 2, "a malformed setting keeps the default");
  const read = (startMs, endMs, sponsor = "Acme Optics") => ({ startMs, endMs, sponsor });
  const check = (list, durationMs) => reads.validateSponsorReads(list, defaults, durationMs);
  assert.deepEqual(check([read(30_000, 60_000, "  Acme Optics ")], 600_000), [
    read(30_000, 60_000),
  ]);
  const fails = (list, durationMs, code) =>
    assert.throws(
      () => check(list, durationMs),
      (error) => error.code === code,
      code,
    );
  fails([read(0, 61_000)], 600_000, "SPONSOR_READ_TOO_LONG");
  fails([read(0, 10_000), read(60_000, 70_000)], 10 * 60_000, "SPONSOR_READS_OVER_CAP");
  fails([read(0, 10_000), read(5_000, 15_000)], 30 * 60_000, "SPONSOR_READS_OVERLAP");
  fails([read(10_000, 10_000)], 600_000, "SPONSOR_READ_TIME_INVALID");
  fails([read(0, 10_000, "")], 600_000, "SPONSOR_NAME_REQUIRED");
  fails([read(590_000, 610_000)], 600_000, "SPONSOR_READ_PAST_END");
  // Two reads fit a long video, in time order.
  assert.deepEqual(
    check([read(25 * 60_000, 25 * 60_000 + 30_000), read(60_000, 90_000)], 30 * 60_000).map(
      (entry) => entry.startMs,
    ),
    [60_000, 25 * 60_000],
  );
  assert.equal(reads.sponsorReadAt([read(1000, 2000)], 1500).sponsor, "Acme Optics");
  assert.equal(reads.sponsorReadAt([read(1000, 2000)], 2000), null);
  assert.deepEqual(reads.storedSponsorReads("not json"), []);
  assert.equal(reads.formatReadTime(3_723_000), "1:02:03");
  assert.equal(reads.parseReadTime("1:05"), 65_000);
  assert.equal(reads.parseReadTime("1:x"), null);
});

test("creators must mark their sponsor reads before review, within the caps", async (t) => {
  const f = await fixture(t, { channelType: "creator" });
  f.media("film");
  let item = await f.create("film");
  assert.equal(item.sponsorReadsRequired, true);
  // Captions ready but the sponsor question unanswered: not ready to submit.
  let result = await f.patch(item, "save", {
    captionStatus: "provided",
    captionText: "WEBVTT\n\n00:00.000 --> 00:01.000\nHi",
  });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  item = result.data.item;
  assert.equal(item.readiness.sponsorReadsReady, false);
  assert.match(item.readiness.blockers.join(" "), /sponsor read/);
  assert.equal((await f.patch(item, "submit")).response.status, 409);
  // Two reads in a 30-second video, or a read longer than the cap, are refused at upload.
  const read = (startMs, endMs) => ({ startMs, endMs, sponsor: "Acme Optics" });
  result = await f.patch(item, "save", { sponsorReads: [read(0, 5000), read(10_000, 15_000)] });
  assert.equal(result.data.error, "SPONSOR_READS_OVER_CAP");
  result = await f.patch(item, "save", { sponsorReads: [read(0, 40_000)] });
  assert.equal(result.response.status, 400);
  result = await f.patch(item, "save", { sponsorReads: [read(5000, 20_000)] });
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  item = result.data.item;
  assert.equal(item.sponsorReadsDeclared, true, "marking a read answers the question");
  assert.deepEqual(item.sponsorReads, [read(5000, 20_000)]);
  result = await f.patch(item, "submit");
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  item = result.data.item;
  assert.deepEqual(item.submittedSnapshot.sponsorReads, [read(5000, 20_000)]);
  // The review must confirm every read is marked before clearing.
  result = await f.patch(
    item,
    "clear",
    { reviewNote: "", sponsorReadsChecked: false },
    { role: "owner" },
  );
  assert.equal(result.data.error, "SPONSOR_READS_CHECK_REQUIRED");
  // An unmarked read sends the video back to its creator.
  result = await f.patch(
    item,
    "remove",
    { reviewNote: "This video has a sponsor read that is not marked." },
    { role: "owner" },
  );
  assert.equal(result.response.status, 200, JSON.stringify(result.data));
  assert.equal(result.data.item.status, "changes_requested");
  // Business and brand videos carry no creator sponsor reads.
  const brand = await fixture(t);
  brand.media("film");
  const brandItem = await brand.create("film");
  assert.equal(brandItem.sponsorReadsRequired, false);
  assert.equal(
    (await brand.save(brandItem)).readiness.sponsorReadsReady,
    true,
    "no declaration needed outside creator channels",
  );
});

test("the player labels sponsor reads and only members may skip them", async () => {
  const media = { currentTime: 6, duration: 30, addEventListener() {}, removeEventListener() {} };
  const component = await load("app/player/tngo-sponsor-reads.tsx", {
    ...reads,
    React,
    useEffect: () => {},
    useState: React.useState,
  });
  const list = [{ startMs: 5000, endMs: 20_000, sponsor: "Acme Optics" }];
  const render = (canSkip) =>
    renderToStaticMarkup(
      React.createElement(component.TngoSponsorReads, { media, reads: list, canSkip }),
    );
  // Before the media reports its time the first render shows no band; state starts at zero.
  assert.doesNotMatch(render(true), /Skip sponsor/);
  const playing = await load("app/player/tngo-sponsor-reads.tsx", {
    ...reads,
    React,
    useEffect: () => {},
    useState: (initial) => [initial === 0 ? 6000 : initial, () => {}],
  });
  const at = (canSkip) =>
    renderToStaticMarkup(
      React.createElement(playing.TngoSponsorReads, { media, reads: list, canSkip }),
    );
  assert.match(at(true), /Sponsored · Acme Optics/);
  assert.match(at(true), /Skip sponsor/);
  assert.doesNotMatch(at(false), /Skip sponsor/, "free viewers cannot skip");
  assert.match(at(false), /tngoSponsorBand/);
});
