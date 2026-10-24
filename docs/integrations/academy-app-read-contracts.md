# Academy shared read contracts

These two GET adapters reuse the Academy Odoo services. Odoo remains the system of record. They do not write data, introduce authentication mechanisms, create enrollment mirrors, or define offline/download entitlements. App must use the existing authenticated request path; this change does not authorize client-supplied identity headers or establish native login acceptance.

## GET /api/academy/learner/courses

Requires the existing `requireAcademyLearner` principal. Caller query parameters (including email, accountUserId and partnerId) do not select the learner. The service receives only the authenticated account ID and email. Response is `200 { courses: LearnerCourse[] }`, with `Cache-Control: private, no-store` on successes and errors.

`getLearnerAcademyLibrary` in `lib/server/academy-source.ts` delegates to `odooLearnerLibrary`. The existing service resolves exactly one native partner by authenticated email and company scope, then reads that partner's `slide.channel.partner` rows with status joined/ongoing/completed. Missing or ambiguous partners return an empty collection. Only memberships whose course is in the existing published public catalogue are returned. Pending purchases alone are not enrollments.

```ts
type CourseSummary = {
  id: string;                         // odoo_<slide.channel id>
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  level: string;                      // empty when native level is absent
  accessModel: "free" | "paid";
  priceMinor: number | null;          // existing product-price projection; not an order quote
  currency: string | null;
  estimatedDurationMinutes: number | null;
  lessonCount: number;
  instructorName: string | null;
  academyChannelName: string;
  academyChannelSlug: string;
  coverUrl: string | null;            // relative Academy cover endpoint
  testCheckoutAvailable: boolean;    // existing flag, not payment/provider acceptance
};
type LearnerCourse = CourseSummary & {
  enrollmentId: string;               // odoo_enroll_<slide.channel.partner id>
  enrollmentStatus: "active" | "completed"; // joined/ongoing normalize to active
  progressPercent: number;            // native completion percentage
  enrolledAt: string;                 // native Odoo UTC datetime, YYYY-MM-DD HH:mm:ss
};
```

No pagination or total-count claim is added. Existing bounds are 2 partner candidates, 200 membership rows and 60 published catalogue candidates. The result is their intersection, in catalogue order; larger libraries can be incomplete under these existing limits. Do not interpret absence as an offline entitlement decision. Use existing `GET /api/academy/learner/courses/:courseId` for an individual enrolled course and progress.

## GET /api/academy/courses/:courseId

Public, no learner identity needed. Accepts the Odoo course ID (`odoo_` followed by a positive safe-integer native ID), not a slug. Response is `200 { course: CourseDetail }`, `Cache-Control: no-store`.

Delegates to `getPublishedAcademyCourse(courseId, "id")`, which is the existing `getOdooPublishedCourse` whitelist. The underlying catalogue requires published, public, website-scoped courses and published lessons, and excludes technical test/demo/example/sample/fixture course titles. An unpublished or missing course gets the same 404. This endpoint exposes metadata only: no raw Mux identifiers, playback tokens, lesson bodies, quiz answers, backend links or learner records.

```ts
type CourseDetail = CourseSummary & {
  outcomes: string[];
  audience: string;
  prerequisites: string;
  essentials: string;
  recommendedTools: string;
  hasTrailer: boolean;
  reviews: { id: string; rating: number; feedback: string; author: string }[];
  faq: { question: string; answer: string }[];
  modules: {
    id: string;                       // odoo_section_<native section id>, 0 for ungrouped
    title: string;
    summary: string;
    position: number;
    lessons: {
      id: string;                     // odoo_slide_<slide.slide id>
      slug: string;
      title: string;
      description: string;
      lessonType: string;
      durationMs: number | null;
      previewAvailable: boolean;      // native is_preview
      isIntro: boolean;               // existing intro tag mapping
      requiresSignIn: boolean;        // existing sign-in-required tag mapping
      position: number;
    }[];
  }[];
};
```

The schema describes the current Odoo projection, not the legacy D1 projection. Fields without native mapped content retain their existing empty values; clients hide empty sections. `hasTrailer` is currently false: use lesson `isIntro` plus `previewAvailable` for the intro, not that legacy field. Requirements come from published prerequisite courses; instructor is the existing native user display name; reviews are consumed, public `rating.rating` records; FAQ comes from source course details/summary markup. No additional copy is generated.

Existing limits are 200 published slides, 30 public reviews and 100 course tags. Existing catalogue cache TTL defaults to 60 seconds; HTTP no-store does not eliminate that provider cache. Price uses the current product list-price conversion (minor units), without a new currency conversion or quote contract. Checkout must still obtain the authoritative sale order.

Preview policy is descriptive, not a playback or download grant. Reuse the existing endpoints, which authorize the specific lesson independently:

- `GET /api/academy/courses/:courseId/preview/:lessonId` for video playback.
- `GET /api/academy/courses/:courseId/preview/:lessonId/content` for preview content.
- `GET /api/academy/courses/:courseId/preview/:lessonId/file` for an authorized preview document.
- Existing `POST /api/academy/courses/:courseId/preview/:lessonId/view` for preview-view tracking.

The existing preview authorizer enforces preview availability and, for non-intro lessons marked sign-in-required, authenticates and resolves the existing CRM enquiry flow. The new detail GET itself has no such side effects. Offline retention, downloading paid media and entitlement renewal remain undecided and are not supported by these contracts.

## Errors and validation

All errors use `{ error: string, message: string }`. No provider exception text is returned by the public route; the learner route retains the established learner-error mapping.

| Status | Contract |
| --- | --- |
| 401 | Learner collection only: `ACADEMY_LEARNER_AUTHENTICATION_REQUIRED` or `ACADEMY_LEARNER_ACCOUNT_ID_REQUIRED`, existing auth behavior |
| 404 | Public detail: `ACADEMY_COURSE_NOT_FOUND` for invalid, missing or nonpublic IDs |
| 503 | Both: `ACADEMY_ODOO_UNAVAILABLE` when test-copy configuration is absent; no successful empty fallback |
| 500 | Unexpected provider failure: `ACADEMY_LEARNER_REQUEST_FAILED` or `ACADEMY_COURSE_REQUEST_FAILED` |

`tests/academy-app-read-contracts.test.mjs` executes both route handlers with the actual auth helper, source adapter, native learning service, catalogue projection and mappers over isolated provider fixtures. It covers identity tampering, separate learner memberships, ambiguous/missing partners, configuration failure, bounded native queries, exact public field keys, private-media exclusion, invalid/missing IDs and sanitized failures. `tests/academy-public-content.test.mjs` additionally guards technical-content exclusion. These are local contracts, not native-provider acceptance.

## Blocked: native assessment prerequisite (saved evidence only)

The named host is `tngo-tv-test-12102026.odoo.com`, expiring 28 October 2026. Saved configuration identifies its database/UUID, but does **not** establish its actual Odoo version, hosting product or support for installing custom Python addons. The proposed assessment addon targets Odoo 19; its manifest is a target declaration, not evidence that this host runs or supports it.

Evidence: `lib/server/odoo/config.ts`; `integrations/odoo/addons/tngo_academy_assessment/__manifest__.py`; that addon's `README.md` (explicitly unverified and not installed); `docs/testing/evidence/academy-code-phase-20261023/provider-availability.json` (required test credentials absent). Existing Figma quota and provider acceptance holds remain unchanged.

There is also saved evidence for a **different host**, `tngo-tv.odoo.com`: `docs/testing/evidence/NEXT15-MERCHANDISE-20261008/online20-capability/CHECKPOINT.md` and `version.json` record Odoo Online 20.0+e on 8 October. That does not certify the named Academy test copy's version or addon support, and does not validate an Odoo 19 Python addon for Online 20. No new request to either host was made.

Exact prerequisite: authoritative confirmation of the test host's Odoo version and hosting/custom-addon capability, followed by an owner-approved supported native transaction implementation and test credentials for acceptance. If the host is Odoo Online, do not assume the Python addon can be installed there; an approved supported implementation of the transaction contract is needed. A fresh authorized test copy is needed after expiry. No host probe, installation, auth change, module activation or production action was performed for these adapters. Figma, physical/native App and provider acceptance remain held separately.
