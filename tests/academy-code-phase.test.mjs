import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

test("catalogue filters combine real metadata and never classify missing durations", async () => {
  const { filterAcademyCourses } = await load("lib/domain/academy-catalogue.ts");
  const rows = [
    { level: "Beginner", estimatedDurationMinutes: 59, accessModel: "free" },
    { level: "Beginner", estimatedDurationMinutes: 60, accessModel: "paid" },
    { level: "", estimatedDurationMinutes: null, accessModel: "free" },
    { level: "Advanced", estimatedDurationMinutes: 181, accessModel: "paid" },
  ];
  assert.deepEqual(
    filterAcademyCourses(rows, { level: "Beginner", price: "paid", length: "medium" }),
    [rows[1]],
  );
  assert.deepEqual(filterAcademyCourses(rows, { length: "short" }), [rows[0]]);
  assert.deepEqual(filterAcademyCourses(rows, { length: "long" }), [rows[3]]);
  assert.equal(filterAcademyCourses(rows, {}).length, 4);
});

test("transcript parser preserves cue timing and strips markup without inventing cues", async () => {
  const { parseAcademyTranscript } = await load("lib/domain/academy-transcript.ts");
  const cues = parseAcademyTranscript(
    "WEBVTT\n\n1\n00:01.000 --> 00:02.500 align:start\n<v Speaker>Hello</v>\n\n00:01:30.000 --> 00:01:31.000\nNext",
  );
  assert.deepEqual(cues, [
    { start: 1, end: 2.5, text: "Hello" },
    { start: 90, end: 91, text: "Next" },
  ]);
  assert.deepEqual(parseAcademyTranscript("WEBVTT\n\nNOTE private\nno cue"), []);
});
