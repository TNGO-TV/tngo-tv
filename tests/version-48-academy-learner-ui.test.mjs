import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("published course detail offers free enrollment and explicit Stripe test checkout", async () => {
  const [detail, enrollment, paywall] = await Promise.all([
    read("../app/academy/courses/[slug]/page.tsx"),
    read("../app/academy/enrollment-action.tsx"),
    read("../app/academy/course-paywall.tsx"),
  ]);

  assert.match(detail, /getPublishedAcademyCourse\(slug\)/);
  assert.match(detail, /getCustomerUser\(\)/);
  assert.match(detail, /<AcademyCoursePaywall/);
  assert.match(paywall, /<AcademyEnrollmentAction/);
  assert.match(paywall, /courseId=\{course\.id\}/);
  assert.match(paywall, /testCheckoutAvailable=\{course\.testCheckoutAvailable\}/);
  assert.match(enrollment, /accessModel === "paid"/);
  assert.match(enrollment, /Buy course/);
  assert.match(enrollment, /\/academy\/purchase\//);
  assert.match(enrollment, />Sign in</);
  assert.match(enrollment, /Join free/);
  assert.match(
    enrollment,
    /\/api\/academy\/courses\/\$\{encodeURIComponent\(courseId\)\}\/enroll/,
  );
  assert.match(
    enrollment,
    /router\.push\(\`\/academy\/learn\/\$\{encodeURIComponent\(courseId\)\}\`\)/,
  );
  assert.match(enrollment, /<button type="button" disabled>/);
  assert.doesNotMatch(enrollment, /"Checkout"/);
  assert.doesNotMatch(enrollment, /checkout\.stripe\.com/);
  assert.match(enrollment, /Payment Element only/);
  assert.doesNotMatch(enrollment, /test checkout/i);
  assert.doesNotMatch(enrollment, /TEST MODE/);
  assert.doesNotMatch(enrollment, /no real charge/i);
  assert.match(enrollment, /Unavailable/);
  assert.doesNotMatch(enrollment, /paymentIntent|simulate|mock checkout/i);
});

test("learner course page is protected and reads only the account-backed learner endpoint", async () => {
  const [page, player] = await Promise.all([
    read("../app/academy/learn/[courseId]/page.tsx"),
    read("../app/academy/learn/[courseId]/lesson-player.tsx"),
  ]);

  assert.match(page, /export const dynamic = "force-dynamic"/);
  assert.match(page, /requireCustomerUser\(returnTo\)/);
  assert.match(page, /\/academy\/learn\/\$\{encodeURIComponent\(courseId\)\}/);
  // T3-B: the learner page renders the D1 LessonPlayer from the signed-in account's enrolment.
  assert.match(page, /d1LearnerCourse\(courseId, user\.accountUserId\)/);
  assert.match(page, /<LessonPlayer initial=\{initial\}/);
  assert.match(player, /\/api\/academy\/learner\/courses\/\$\{encodeURIComponent\(course\.course\.id\)\}/);
  assert.match(player, /lesson\.progress\.status !== "completed"/);
  // The player renders the approved learner frames; the course outline is the frame's own list.
  assert.match(player, /<FigmaLayoutView layouts=\{layouts\}/);
  assert.match(page, /initialFrames=\{initialFrames\}/);
});

test("library cards continue into the protected learner route and responsive styles are present", async () => {
  const [components, css] = await Promise.all([
    read("../app/academy/_ui/course-card.tsx"),
    read("../app/academy/academy.css"),
  ]);

  assert.match(components, /href=\{`\/academy\/learn\/\$\{encodeURIComponent\(course\.id\)\}`\}/);
  assert.doesNotMatch(components, /Paid or invitation access is unavailable/);
  for (const className of [
    "academyEnrollment",
    "academyLearnHero",
    "academyLearnWorkspace",
    "academyLearnOutline",
    "academyLessonPane",
    "academyArticleBody",
    "academyPlaybackUnavailable",
    "academyProgressControls",
  ]) {
    assert.match(css, new RegExp("\\." + className));
  }
  assert.match(
    css,
    /@media\(max-width:1050px\)[\s\S]*?\.academyLearnHeroGrid,\.academyLearnWorkspace\{grid-template-columns:1fr\}/,
  );
  assert.match(
    css,
    /@media\(max-width:760px\)[\s\S]*?\.academyEnrollment\{align-items:stretch;flex-direction:column\}/,
  );
});
