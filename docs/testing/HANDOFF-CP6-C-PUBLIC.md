# CP6-C-PUBLIC — public route evidence reconciled

## Candidate and scope

Public Experience branch `codex/tngo-public-experience`, clean starting source `da223023e01f1b6a71fbc1bd8b1fd820846e28d9`. This documentation-only checkpoint reconciles eight public page patterns and two metadata endpoints in `public-route-coverage-20260913.csv`. The commit containing this handoff is the checkpoint commit. No new application fix or fresh whole-candidate validation is claimed.

Fresh Sites metadata identifies the original Site as active at version 77. The newer recovery receipt supersedes CP6-B's old access blocker; no backup recapture is needed. Public source in the compared paths is unchanged since CP2 commit `d434746`. Against recorded v77 source `b1cd33c`, the outstanding public files are `app/creators/page.tsx`, `app/robots.ts`, and `app/sitemap.ts`. These existing CP2 changes remain for Central Command to integrate; this commit does not recreate them. Keep all other owners' unpublished work.

## Coverage and evidence

The route CSV names test sources, existing evidence, remaining acceptance and ownership for every public route. Tests listed are mapped evidence, not new runs. CP2 already recorded 251 tests in 44 files, five sitemap/eligibility integration cases, six mixed public/Academy browser journeys and 32 mixed-area viewport/typography checks. Three of the six browser journeys belong to Academy. CP5 records the later 46-file full-verifier pass. No application source changed here, so the required documentation-only evidence reuse rule applies; no install/build/test repetition.

Fresh anonymous GET probes of ten URLs all returned HTTP 403; robots/sitemap bodies reported `error code: 1010`. The first sandbox attempt could not resolve DNS; an approved network-enabled retry obtained these responses. This blocks this probe's hosted acceptance; it does not establish broken application routes or a general visitor outage. No access-policy change or bypass was attempted. Evidence: `evidence/CP6-C-PUBLIC-http.json` and `evidence/CP6-C-PUBLIC-reconciliation.json`.

## Named remaining work

| Item | Classification | Owner and next action |
| --- | --- | --- |
| PUB-01 Hosted navigation/indexing | Acceptance gap; existing CP2 fixes local | Central Command integrates the three named files, validates combined source, and verifies Creators/robots/XML on the release through an ordinary browser. Preserve review noindex. |
| PUB-02 Search and player | Acceptance gap; no confirmed new defect | Public Experience tests eligible channel search/filter/no-match/retry, modal Tab/Shift-Tab/Escape and return focus, play/pause/seek/captions/fullscreen, portrait/landscape media. Use isolated data and authentic existing media. |
| PUB-03 Mobile/accessibility | Partial historical evidence | Public Experience reuses CP2 geometry checks and adds keyboard/text-resize checks for hydrated player and contact form; physical Safari/Chrome acceptance remains required. DPR/viewport emulation is not physical-device or complete text-resize proof. |
| PUB-04 Enquiries/support/policies | Cross-owner acceptance/input | Public Experience owns form/error/policy presentation. Operations owns enquiry processing and support mailbox operation; Central Command coordinates approved policy copy. Creators `#terms` exists, but it is not a complete approved policy suite. Do not send a test enquiry or message without authorization. |
| PUB-05 TV | Shell/server fixture evidence only | Public Experience owns remote focus/player UI; Academy owns device access decisions; Operations owns delivery. Complete physical device acceptance after the intended authorization contract is confirmed. |

No new confirmed application defect was established in this evidence-reconciliation checkpoint. None of these gaps is marked passed or silently excluded from launch. Public launch remains unaccepted.

## Integration boundaries and changed files

Only this handoff, the public CSV, two evidence JSON files, and an additive `CHECKPOINTS.md` row changed. Central Command should integrate the register row alongside other owners' entries. The consolidated route register remains intact; the public CSV is its owned subset, not a replacement. No API/schema/migration, shared header/layout/style, Site/DB/BUCKET or lockfile changes. Homepage rendering continues to consume the existing Operations document; no contract change requested. Academy routes, course previews, auth policy and all Studio implementations are excluded.

## Exact next task

Continue Public Experience with PUB-02: install locked dependencies once in this assigned fresh worktree using `npm run install:ci`, map existing player/search checks, exercise one isolated Watch/official-library keyboard and search journey, fix only reproducible owned defects, run focused checks and `node scripts/cloud-verify.mjs` for application changes, then save a bounded handoff and local commit. Report shared-contract changes explicitly to Central Command. Publication stays with Central Command. No deployment, provider activation, production data write or messages occurred in this task.
