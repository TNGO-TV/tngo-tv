import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("Academy learner mutations require exact browser identity and same-origin requests", async () => {
  const [helper, enroll, progress] = await Promise.all([
    read("../lib/server/academy-learner.ts"),
    read("../app/api/academy/courses/[courseId]/enroll/route.ts"),
    read("../app/api/academy/learner/courses/[courseId]/progress/route.ts"),
  ]);

  assert.match(helper, /actorEmail\(request\)/);
  assert.match(helper, /actorUserId\(request\)/);
  assert.match(helper, /if \(options\.sameOrigin\)/);
  assert.match(helper, /requireSameOrigin\(request\)/);
  assert.match(enroll, /requireAcademyLearner\(request, \{ sameOrigin: true \}\)/);
  assert.match(progress, /requireAcademyLearner\(request, \{ sameOrigin: true \}\)/);
  assert.match(enroll, /enrollment\.account_user_id = \?/);
  assert.match(enroll, /enrollment\.user_email = \?/);
  assert.match(progress, /enrollment\.account_user_id = \?/);
  assert.match(progress, /enrollment\.user_email = \?/);
});

test("self-enrollment is idempotent and restricted to released free courses", async () => {
  const enroll = await read(
    "../app/api/academy/courses/[courseId]/enroll/route.ts",
  );

  assert.match(enroll, /INSERT OR IGNORE INTO academy_enrollments/);
  assert.match(enroll, /course\.status = 'published'/);
  assert.match(enroll, /programme\.status = 'published'/);
  assert.match(enroll, /programme\.rights_confirmed = 1/);
  assert.match(enroll, /course\.access_model = 'free'/);
  assert.match(enroll, /course\.price_minor = 0/);
  assert.match(enroll, /SELECT \?, 'org_tngo', course\.programme_id, NULL/);
  assert.match(enroll, /ACADEMY_COMMERCE_UNAVAILABLE/);
  assert.match(enroll, /replayed: true/);
  assert.match(enroll, /JOIN channels instructor/);
  assert.match(enroll, /profile\.verification_status = 'verified'/);
});

test("protected learner view requires an approved instructor without exposing media credentials", async () => {
  const [view, access] = await Promise.all([
    read("../app/api/academy/learner/courses/[courseId]/route.ts"),
    read("../lib/server/academy-access.ts"),
  ]);

  assert.match(view, /enrollment\.account_user_id = \?/);
  assert.match(view, /enrollment\.user_email = \?/);
  assert.match(view, /academyEnrollmentAccessPredicate/);
  assert.match(view, /AND \$\{academyEnrollmentAccessPredicate\}/);
  assert.match(access, /enrollment\.entitlement_id IS NULL/);
  assert.match(access, /course\.access_model = 'free'/);
  assert.match(access, /course\.access_model = 'paid'/);
  assert.match(access, /orders\.status = 'paid'/);
  assert.match(view, /JOIN channels instructor/);
  assert.match(view, /revision\.status = 'approved'/);
  assert.match(view, /articleBody/);
  assert.match(view, /ACADEMY_SIGNED_PLAYBACK_NOT_CONFIGURED/);
  assert.doesNotMatch(
    view,
    /provider_asset_id|providerAssetId|storage_key|storageKey|signedToken|playbackUrl/,
  );
});

test("lesson progress is bounded, monotonic, versioned and uses a durable event ledger", async () => {
  const progress = await read(
    "../app/api/academy/learner/courses/[courseId]/progress/route.ts",
  );

  assert.match(progress, /readAcademyLearnerJson<unknown>\(request, 8 \* 1024\)/);
  assert.match(progress, /expectedVersion/);
  assert.match(progress, /progressPercent < Number\(current\.progressPercent\)/);
  assert.match(progress, /progress_percent <= \?/);
  assert.match(progress, /version = version \+ 1/);
  assert.match(progress, /audit_academy_progress_/);
  assert.match(progress, /NOT EXISTS \(SELECT 1 FROM audit_events WHERE id = \?\)/);
  assert.match(progress, /last_event_sha256/);
  assert.match(progress, /ACADEMY_PROGRESS_EVENT_CONFLICT/);
  assert.match(progress, /paidAccessAvailable: false/);
  assert.match(progress, /course\.automatic_publish = 0/);
  assert.match(progress, /profile\.verification_status = 'verified'/);
  assert.doesNotMatch(progress, /playback-sessions|provider_asset_id|storage_key/);
});

test("learner library uses the real email column and includes unfinished lessons in progress", async () => {
  const publicData = await read("../lib/server/academy-public.ts");

  assert.match(publicData, /enrollment\.user_email = \?/);
  assert.doesNotMatch(publicData, /enrollment\.learner_email/);
  assert.match(publicData, /progress\.lesson_episode_id = lesson\.episode_id/);
  assert.match(
    publicData,
    /AVG\(COALESCE\(progress\.progress_percent, 0\)\)/,
  );
  assert.match(publicData, /instructor_profile\.status = 'active'/);
  assert.equal(
    (publicData.match(/JOIN channels instructor_channel/g) ?? []).length,
    2,
  );
  assert.doesNotMatch(
    publicData,
    /LEFT JOIN academy_instructor_profiles instructor_profile/,
  );
  assert.match(publicData, /instructor_profile\.verification_status = 'verified'/);
});

test("v1 Academy content and opportunity contracts match implemented workflows", async () => {
  const domain = await read("../lib/domain/academy.ts");

  assert.match(domain, /ACADEMY_LESSON_TYPES = \["video", "article"\]/);
  assert.doesNotMatch(domain, /"quiz"|"live"/);
  assert.match(
    domain,
    /ACADEMY_OPPORTUNITY_TYPES = \[\s*"sponsorship",\s*"presented_by",\s*"resource_offer"/,
  );
});

test("Course Studio readiness count includes review-ready and published lessons", async () => {
  const session = await read("../app/api/academy-studio/session/route.ts");

  assert.match(
    session,
    /ready_lesson\.status IN \('ready', 'published'\)/,
  );
  assert.doesNotMatch(session, /ready_lesson\.status = 'published'/);
  assert.match(
    session,
    /row\.status === "ready" \|\| row\.status === "published"/,
  );
});
