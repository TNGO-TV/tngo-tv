# Task 2 / Task 4 social profile control completion — 8 October 2026

This continues the existing approved build from full-shell checkpoint d5707f011e4b1a3f1875851990d4ad8319facaaa in the existing VPS media lane. It does not replace a template, change tariffs, grant access or deploy any feature.

## Reproduced gaps and bounded corrections

- Existing Creator and Business editors were offered social-link submission in the full Channel Studio page, but migration 0024's later tenant trigger rejected their inserts with HTTP 500. Migration 0058 changes only the two social tenant triggers. It preserves the existing Manufacturer and exact TNGo Originals branches and adds only Creator/Business in org_tngo with an exact active standard_channel_v1 workspace. Organization/channel remain immutable. Existing verification and TNGo Originals owner-publication triggers are unchanged.
- The public social API accepted Manufacturer channels only, and the actual Creator/Business pages did not render these links. Both now reuse the existing BrandSocialLinks component. The API permits only the existing three supported public channel kinds, resolves their actual current reviewed profile, checks exact tenant/workspace/identity, exposes only provider/label/handle/HTTPS URL, omits pending/hidden links and uses no-store. Credential-bearing and unsafe URLs fail closed.
- Actual submit/review handlers could persist a change with a missing audit receipt or accept a membership/owner revoked after preflight. They now check exact current authority inside the write and inside a final atomic assertion. A unique mutation token binds the audit to this particular write. A losing CAS, missing audit, rebinding, role demotion or workspace/owner revocation leaves no extra social row or event. Existing same-origin/role/validation behavior is retained.

## Evidence

- Before correction: Creator and Business real POST handlers returned 500; four of five initial regressions failed. The existing Brand path passed.
- Before atomic correction: all six missing-audit/revocation/workspace race cases failed.
- Final dedicated social suite: 18 passed, no failures/skips.
- Final focused suite: 92 passed, no failures/skips.
- TypeScript: passed.
- Canonical ESLint scope: 0 errors, 71 pre-existing warnings.
- Actual full Channel Studio browser plus public social roundtrips: 20 passed, no browser exceptions, at 390 and 1440 pixels. Includes signed-out/member/editor/viewer/owner guards, stale async completion, background revocation, 503/409 recovery, real SQLite save/reload, owner stale-review conflict, keyboard approval, actual public Creator/Business page functions and social component, withdrawal, and 44-pixel social controls.
- Migration regression applies 0000–0024, retains existing Brand/Originals public rows, proves Creator rejected there, then applies remaining known migrations through 0058. Preserved rows and independent public/owner guards match exactly; foreign-key check is empty.
- Mobile screenshots were inspected with actual root and public layout CSS. Artwork prerequisites are synthetic metadata and the fixture deliberately has no real artwork bytes; broken fixture image placeholders are not a production artwork assessment.

Evidence is in NEXT15-SOCIAL-TEMPLATE-20261008/. before-trigger.log and before-atomic.log record the reproduced defects. Browser telemetry contains only paths/methods/status; identities and content are inert fixture values.

## Integration

Root owns the migration journal, schema and rehearsal. Append migration 0058 after root-owned 0057; this branch intentionally changes none of those shared files. Three version-42 complete-chain checks remain pending root integration because 0057 and the new journal entry are absent from this lane. Do not fabricate 0057 here or weaken the contiguity test. Root must run the combined canonical verification and migration rehearsal.

Task 2 social controls and Task 4 reviewed public-social technical gaps are implemented and tested here; they close only after integration and combined retest. This does not close all original template criteria.

## Honest boundaries

The fixture executes actual guards, handlers, services, page functions and React components against migrated SQLite on the VPS. Verified identity ingress and approved artwork prerequisites are synthetic. Native HTTP and native-anchor Next Link replace hosted Vinext/RSC. The public social scenario deliberately supplies an empty unrelated Creator film projection. It does not claim real Clerk login, deployed RSC navigation, real provider artwork/media, regional provider acceptance or any live release. No production database, provider, account, secret, delivery or payment setting changed.
