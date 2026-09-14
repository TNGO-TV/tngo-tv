# AA18 — Marketing opportunity UI

Clean baseline `00716e4`; third and final checkpoint requested in this task. Task-entry Site metadata active/latest version 79. No application fix required by the final browser checks; no deployment or actual opportunity publication.

**28 browser observations** at 390×900 and 1440×900 cover:

- Owner/admin/editor/viewer presentation: only the owner sees create/open controls; a draft clearly has no assigned brand.
- Draft/open/reserved/closed cards and their appropriate opening control; existing reservation names are supplied fixture data, not a new assignment.
- Empty and invalid-placement create forms cannot submit.
- 403/409/503 opening failures retain draft state, expected version and identical retry key/body; opening locks the other opening controls while pending.
- Synthetic opening reloads open state and removes the repeated opening control without adding a brand.
- Successful private fixture creation for presenting-partner, sponsorship and resource-offer types; form resets, selected subject/null course scope is captured, status remains draft and no opening/activation request is sent.

This supplements AA4's failed-create form retention and AA2's actual create/open handler cases. Current full Course Studio and Marketing component execute, but all session/create/open APIs are intercepted and successful writes affect in-memory fixtures only. Browser visibility is not owner authorization; successful simulated opening is not real opportunity publication. No brand assignment/reservation/activation, provider or production data mutation occurs. Existing repository logo is used by the Studio shell.

Harness `scripts/acceptance/academy-aa18.mjs` uses global/owned styles through direct esbuild bundling, optional `TNGO_PLAYWRIGHT_MODULE`/`TNGO_EVIDENCE_DIR`, and sandbox-escalated Chromium. It is not a complete production app-shell, physical-device or accessibility audit. Final evidence/screenshots and verifier results are in `evidence/AA18/`. No shared helper/API/schema/migration/dependency/hosting or other-owner change.

All three requested checkpoints are now independently reviewable: AA16 consolidation, AA17 inventory display/guidance fixes, AA18 Marketing UI. Hosted account/inbox, actual approved course/media/Stripe test flows, playback/revocation, devices and human/editorial acceptance remain open. Central Command reconciles v79 and the local candidate before combined validation/publication; no release acceptance inferred.

Next **AA19 device activation UI**: inspect `app/activate/activation-form.tsx`, `/activate` query-code handling and existing device handler tests. Use isolated GET/POST/session fixtures to verify input/code states, required owner sign-in, denied/expired/conflict responses and error retention. Preserve current owner-only approval; do not silently implement learner self-activation or claim physical TV/provider acceptance. Fix demonstrated owned defects, validate, save handoff and commit.

Full cloud verifier passed Site identity, typecheck, lint, production build and **49 test files**, with 68 existing lint warnings and zero errors. Final browser checks found no uncaught page errors or horizontal overflow; mobile private-created screenshot was visually inspected.
