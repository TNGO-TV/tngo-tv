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
  const [page, experience] = await Promise.all([
    read("../app/academy/learn/[courseId]/page.tsx"),
    read("../app/academy/learn/[courseId]/learner-course-experience.tsx"),
  ]);

  assert.match(page, /export const dynamic = "force-dynamic"/);
  assert.match(page, /requireCustomerUser\(returnTo\)/);
  assert.match(page, /\/academy\/learn\/\$\{encodeURIComponent\(courseId\)\}/);
  assert.match(page, /<LearnerCourseExperience/);
  assert.match(
    experience,
    /\/api\/academy\/learner\/courses\/\$\{encodeURIComponent\(courseId\)\}/,
  );
  assert.match(experience, /result\.course\.modules\.flatMap/);
  assert.match(experience, /lesson\.progress\.status !== "completed"/);
  assert.match(experience, /academyLearnOutline/);
  assert.match(experience, /academyLessonPane/);
});

test("article lessons render as text and progress writes carry retry and optimistic versions", async () => {
  const experience = await read(
    "../app/academy/learn/[courseId]/learner-course-experience.tsx",
  );

  assert.match(experience, /selectedLesson\.lessonType === "article"/);
  assert.match(
    experience,
    /<div className="academyArticleBody">\{selectedLesson\.articleBody\}<\/div>/,
  );
  assert.doesNotMatch(experience, /dangerouslySetInnerHTML/);
  assert.match(
    experience,
    /\/api\/academy\/learner\/courses\/\$\{encodeURIComponent\(courseId\)\}\/progress/,
  );
  assert.match(experience, /eventId: event\.id/);
  assert.match(experience, /progressPercent,/);
  assert.match(experience, /expectedVersion: lesson\.progress\.version/);
  assert.match(experience, /crypto\.randomUUID\(\)/);
  assert.match(experience, /pendingEvent\.current = event/);
  assert.match(experience, /version: progress\.version/);
  assert.match(experience, /Math\.max\(current, Math\.min\(100, requestedPercent\)\)/);
  assert.match(experience, /Mark lesson complete/);
  assert.doesNotMatch(experience, /Each update checks the latest lesson version\./);
});

test("video lessons request gated playback without embedding media credentials", async () => {
  const experience = await read(
    "../app/academy/learn/[courseId]/learner-course-experience.tsx",
  );

  assert.match(experience, /selectedLesson\.lessonType === "video"/);
  assert.match(experience, /<CourseVideo/);
  assert.match(experience, /lessons\/\$\{encodeURIComponent\(selectedLesson.id\)\}\/playback/);
  assert.doesNotMatch(experience, /<video|<source|videoAssetId|assetId|playbackUrl|signedUrl|\.src\s*=/);
  assert.match(
    experience,
    /selectedLesson\.lessonType === "video" && playableLessonId === selectedLesson\.id[\s\S]*?<LessonProgressControls/,
  );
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
