# Next 15: shared templates and Brand placements checkpoint

Source lane: /srv/ammosync/workspaces/tngo-next15-templates-20261008
Baseline: 40c7e76. Shared template commit: 45a775b. Root Brand capability dependency: 27e36c978faad0035afe5fc8818b7820532dcb1c, cherry-picked locally as 0e080d4.

Implemented:
- Five immutable shared page structures (Brand, Creator, Instructor/Teacher, Business, Personal) and authenticated /account/templates.
- Controls resolve existing stable-account Brand and Academy memberships. Personal profile stays private; enquiry links do not grant workspace or publication access.
- Account navigation and exact sign-in return paths for templates and the commerce lane's billing page.
- Four primary Brand video sections are preserved: paired Featured/Product rails, Instructional, User Experiences and Short-form. Product selections have an independent capacity within the existing Featured section.
- Standard 3+3 and server-configured Premium 12+12 Featured/Product limits. Instructional, customer experience and short-form limits remain three.
- Selection saves recheck exact capability version and active workspace inside the atomic batch. Client plan/limit flags do not grant capacity.
- Downgrade immediately clips public rendering while preserving saved selection history. A subsequent explicit selection trims only its affected shelf. Media/publication records are preserved.
- Unimplemented arbitrary Creator slug pages and private Personal slug pages return 404. Existing /creators/example and private workspaces remain intact.

Verification:
- 48 focused template/media/selection tests passed.
- Two public profile boundary tests passed.
- Type-check, lint and production build passed during full cloud verification.
- Full suite: 1,244 tests, 1,224 passed, 10 failed, 10 skipped.
- Eight failures are pending central migration integration: combined-beta-migrations (one), version-42-channel-studio (three), version-48-academy-schema (four). This lane has 0051 but root is coordinating media 0050 and journal ordering.
- Two studio-health-update failures were default-temp quota errors (-122). Both passed when rerun with TMPDIR set to this checkout's ignored work/tmp. No shared temporary files or backups were deleted.
- Full test output is saved alongside this handoff in full-tests.log.
- No browser acceptance or live deployment performed for this lane.

Integration:
Cherry-pick 45a775b, then this checkpoint's implementation commit. Do not duplicate the root capability commit. Root owns 0050-0052 journal integration and owner capability UI (/studio/brands/capacity). Complete combined cloud verification with a checkout-local TMPDIR.

Pending:
Creator publication is the next authorized slice, reusing reviewed profile snapshots and allocated 0052 trigger scope. Business publication, Instructor public profile/booking completion, commerce activation and live ad delivery are not implemented by this checkpoint. No production changes, external messages, provider purchases, payments, or media uploads occurred.
