import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

test("academy course page matches the published-course design", async () => {
  const [page, paywall, enrollment] = await Promise.all([
    readFile("app/academy/courses/[slug]/page.tsx", "utf8"),
    readFile("app/academy/course-paywall.tsx", "utf8"),
    readFile("app/academy/enrollment-action.tsx", "utf8"),
  ]);
  assert.match(page, /data-academy="course"/);
  assert.match(page, /getPublishedAcademyCourse\(slug\)/);
  assert.match(page, /if \(!course\) notFound\(\)/);
  assert.match(page, /"Open"/);
  assert.match(page, /"Unlock"/);
  assert.doesNotMatch(page, /The lesson outline is not published yet\./);
  assert.match(page, /<AcademyCoursePaywall/);
  assert.doesNotMatch(page, /<video|<audio|youtube|vimeo|academy\.tngo\.tv/i);
  assert.match(paywall, /anchorId = "course-access"/);
  assert.match(enrollment, /Buy course/);
  assert.match(enrollment, /\/academy\/purchase\//);
  assert.doesNotMatch(enrollment, /"Checkout"/);
  assert.doesNotMatch(enrollment, /checkout\.stripe\.com/);
  assert.doesNotMatch(enrollment, /TEST MODE/);
  assert.doesNotMatch(enrollment, /no real charge/i);
});
