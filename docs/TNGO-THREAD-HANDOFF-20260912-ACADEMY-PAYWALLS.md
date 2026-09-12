# Academy paywall architecture and workflow — saved, not published

Continue the existing TNGO repository and read `AGENTS.md`. The user requested Academy paywalls followed by architecture completion, clarified that the entire flow must work, and then directed “build the architecture and the workflow” when asked which real course to use for hosted acceptance. Do not turn that clarification into permission to fabricate or publish course content.

## Delivered

- One-time class access panel uses published USD pricing and existing test-only Stripe checkout.
- Current learners see Continue learning; locked outlines lead to the paywall; lesson links select their lesson; direct learner URLs show the paywall for published classes without access.
- Shared access summary reconciles course pages and payment return pages with publication/instructor/entitlement restrictions already enforced by library, lesson, progress and playback APIs.
- Verified purchase predicate also binds order course/account/email and Stripe purchase provenance.
- New trigger-only migration `0033_academy_enrollment_time_guard.sql` fixes the real ISO timestamp comparison bug that prevented a same-day signed payment from creating enrollment. Historical migrations were preserved.
- Actual checkout/webhook/learner/status/progress handlers pass an isolated database flow: locked → checkout → signed payment → lesson/library/progress → refund → locked → repurchase; duplicate/forged events, disputes and course withdrawal covered.

## Validation

`node scripts/cloud-verify.mjs` passed identity, typecheck, lint, production build and all 43 test files. Existing lint warnings remain, no errors. Real React component browser checks passed desktop/mobile, sign-in affordance, disabled checkout, recoverable checkout errors, enrolled learner actions, free enrollment and payment status unlock. Evidence is under `docs/evidence/20260912/academy-paywalls/`.

These tests use isolated identity/Stripe transport fixtures. They are not a real hosted sign-in/payment/video session. Existing media tests cover playback policy separately. Read-only live catalogue check returned an empty published course array, not a database error. User instructed architecture/workflow work rather than selecting content for a hosted test.

## Release status

- Workspace source checkpoint: `473c2c8`
- Native source commit pushed successfully: `47454a8c65f77f0ffb6151554006130ad155f80d`
- Exact matching source tree: `c0b83e8084d3b543b2c92d47c324821f48ad4471`
- Saved version: **73**
- Saved version ID: `appgprj_6a8c3d1418188191a3467d4d3b44d2b5~appgver_0558688de2bc8191b3d3e845c667add1`
- Validated archive: `/tmp/tngo-academy-paywalls-release.tar.gz` (temporary; saved archive is already attached to the version)
- **NOT deployed.** Automatic approval review rejected `sites_deploy_site_version` because the user authorized building architecture/workflow but had not explicitly approved publication to the live public Site. Do not work around the rejection.
- Version 72 remains the known live release. No production migration, course publication, payment, environment change or real-data acceptance write was performed.
- Hosted revision 14 was read only: Stripe test enable switch is true and secret entries exist. Secret presence is not validation of provider configuration.

After explicit publication approval, reuse saved version 73 and deploy through native Sites. Do not re-save/rebuild unchanged source. Check the resulting deployment status. This deploy applies migration 0033 and updates application code, retaining audience, D1/R2 and test-only payment restrictions.

See `academy-paywall-architecture-20260912.md` for implementation details and the broader unfinished platform readiness backlog. No claim that all production integrations, live payments, creator payouts or the entire platform architecture are finished is warranted.
