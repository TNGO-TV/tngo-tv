# Academy layout and media templates — 12 September 2026

Owner direction: use Udemy as the layout reference, retaining TNGO branding. Show honest video/banner placeholders for assessment, with backend destinations that replace them through the normal publication workflow.

## Navigation and templates

Academy subjects, in owner-requested order: Firearms 101, Range Days, Precision Rifle, Reloading, Tactical Training. Subject links use /academy?subject=<slug>. The four owner-named course plans remain upcoming; Range Days has an explicitly labelled empty video space, not a fabricated course. Be Prepared: Protecting Your Castle is grouped under Tactical Training for this layout. No instructor identity, ratings, prices, enrolments or videos fabricated.

- Main page: search, category navigation, wide feature area, four-column desktop/two-column phone course cards, advertising banner and Firearms 101 topics.
- Cover template: landscape 1920×1080, 16:9. Existing private Course Studio cover upload.
- Trailer/lesson template: landscape 16:9, 1080p recommended. Existing private Stream upload with exact course/lesson destination, screening and owner review.
- Planned course page: one video placeholder at a time, selectable trailer/topics, Next lesson, Course Outline, Essentials and Recommended Tools.
- Announced-course starter in Course Studio pre-fills the owner-supplied course title and subject. It creates through the existing private draft workflow. Matching published slugs replace announcement cards; saved upcoming links redirect to the approved published course.
- Feature artwork: 1600×500 recommended. One Academy-wide slot and one for each of the five subjects.
- Advertising artwork: 1600×400 recommended. Academy-wide advertising slot. PNG/JPEG/WebP up to 8 MB; fitted without cropping.

## Banner backend

Owner screen: /studio/academy-layout, linked from Course Studio. Choose named destination, upload artwork through the existing protected R2 partner-asset path, add headline/alt text/rights owner and optional internal or HTTPS link. Save draft by default. Active state requires an explicit publication confirmation and rights confirmation; pause restores the visible placeholder. Replacements use version checks and require fresh publication confirmation. Unauthorised saves are rejected before storage access. Public banner/image routes expose only active artwork from this organisation; no draft artwork or private storage key is returned publicly.

Migration 0031 creates academy_banners and registers the four new empty Academy subject channels alongside the existing Firearms 101 channel. Course creation, access and selection accept all requested subjects. This does not publish course content, change billing, migrate videos or create new infrastructure. Existing private course-media controls and Stripe test-only behavior remain.

## Verification

Desktop 1440×1000 and simulated phone 390×844: topic search, no-results/reset, Range Days category, selectable Firearms 101 lesson placeholders, next lesson, resource tabs, and no page-width overflow. This is browser viewport acceptance, not a claim of physical-device testing. Initial overflow and old layout-specific assertions were corrected.

New SQLite/backend tests cover owned asset validation, draft invisibility, explicit publication, stale-write refusal, pause/revocation, unsafe destinations and unauthorised writes. Placeholder artwork is authored layout material; no automated content classification was connected or claimed.

Final release: Version 67, environment 14. All 237 tests passed; live owner artwork upload/draft persistence and anonymous denial verified. Full evidence and exact deployment in docs/TNGO-NEXT-STEP-20260909.md.
