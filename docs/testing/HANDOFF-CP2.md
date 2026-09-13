# CP2 handoff — sitemap and visitor journeys validated locally

## Completed

- Started from clean `9391cf2`; confirmed existing Site identity and live version 74.
- Added canonical `/sitemap.xml` using existing verified-brand and published-course gates. Unpublished courses, private workflows and query variants are excluded; robots references the sitemap and excludes private/utility route families. Review noindex remains intact.
- Fixed Creators' links to unavailable POF/Archon channels by checking destination eligibility before showing example cards.
- Corrected the user-reported condensed-letter overlap in shared age-gate, film-label and Academy styles; fixed mobile course-plan overflow. All 32 local typography/viewport checks passed, with screenshots saved under `evidence/CP2-typography/`.
- Saved the human-readable sitemap, scope and limitations in `CP2-SITEMAP.md`; updated CP2 route coverage and checkpoint register. HTTP/browser evidence and validation summary are in `evidence/CP2-*.json`. Added repeatable public-crawl and navigation probes.

## Verification and state

`node scripts/cloud-verify.mjs` passed Site identity, typecheck, lint, production build and **251 tests across 44 files**. Five new integration cases pass. Lint: 68 warnings, zero errors; existing punycode/large-chunk warnings remain. Node 22.22.1 and installed Linux dependencies reused; lockfile unchanged.

Live HTTP crawl checked 30 URLs; all discovered public page links returned 200. Four intentionally unknown routes returned 404. Live sitemap is still missing on version 74. Six live browser checks passed after hydration, with non-GET requests blocked. No provider, signed-in, enquiry, payment or playback acceptance is inferred.

Isolated current-source crawl checked 23 URLs with no broken discovered links. Actual sitemap XML returned 200 and contained seven public static paths plus the eligible fixture course. Integration tests cover dynamic brand inclusion/exclusion. The default preview DB is behind current migrations; it was not altered. A separate ignored migrated D1 fixture under `.sites-runtime/cp2-state` was used, then its temporary Vite config/server was removed/stopped.

Source and documentation are checkpointed with Git message `Complete CP2 sitemap and visitor journey checks`. The commit containing this file is the handoff; no recursive self-hash is embedded. No deployment, production data/configuration changes, media import, publication or Stripe activity. Live remains version 74.

## Remaining gates

- Carry CP1-01 through CP1-04 unchanged: real email/inbox/login/recovery, Google consent and named hosted role acceptance.
- Recheck sitemap, robots and the Creators condition on the validated CP6 release. Keep review noindex until an explicit indexing launch decision.
- CP3 must use a freshly migrated isolated fixture for local checks; the ordinary preview DB is not a current acceptance environment. Local fixture course success does not establish approved live course availability.
- TV was checked as a public HTML shell only; full activation/playback and enquiries belong to CP4.

## Exact next task

Continue CP3 from `docs/testing/HANDOFF-CP2.md`. Complete only Academy end-to-end: course creation, media, review, test-only payment, access, progress and paywall lifecycle. Preserve CP1 live acceptance gates and official/editorial separation. Distinguish local fixtures from real provider/human acceptance; do not create or publish production fixture content or enable live Stripe. Use the current plan's Academy acceptance criteria. Verify fixes, save `HANDOFF-CP3.md`, update the register, commit, then stop.

CP2 stops here. No new task was created and CP3 was not started.
