# AA4 handoff — Populated Academy UI checked locally

Academy & Accounts only. Baseline clean `c7a282a`; the containing commit checkpoints AA4 on the existing branch. Live checked active/version 77 before edits. No deployment; Central Command owns integration/publication.

- Fixed **AA4-F01/P1**: switching courses left the previous course's text in the brief editor while save targeted the newly selected course. Keying the editor form by course ID resets fields to the selected record; failed saves still retain input.
- Added `scripts/acceptance/academy-aa4.mjs`; **45 browser observations passed** across mobile, desktop and 200% zoom-equivalent reflow. Covers populated authoring failures/retries, selected-course payloads, keyboard interactions, successful learner partial/completion updates and in-memory fixture reload. Zero uncaught page errors or checked page overflow.
- Full cloud verifier passed all stages and **48 test files**. Lint: 68 warnings, zero errors. Before/after evidence and source hashes: `evidence/AA4/`; methodology/limits: `AA4-UI.md`. Two owned page coverage entries updated.
- Changed application file: `app/course-studio/course-studio.tsx`. Other changes are the harness, evidence, coverage/register and this documentation. No migration, dependency, shared helper/API contract, hosting configuration or other owner's checkout changed.

This is local component evidence with synthetic APIs, not hosted/provider/media/database acceptance. Native zoom and comprehensive keyboard/assistive-technology acceptance remain open. Keep real providers, private imports, test-only Stripe, account records and verified backups unchanged. Central Command should integrate this owned fix alongside AA2/AA3 and perform combined release validation.

## Next bounded task

Continue AA5 from `docs/testing/HANDOFF-AA4.md`: check Academy Studio Pricing & sales using isolated current-source browser fixtures, covering populated free/paid states, role/lock/disabled-provider states and failed/conflicting saves retaining edits. Fix only demonstrated owned defects, run required verification, save evidence/handoff and commit. Do not activate providers, change commercial policy, charge payments or deploy. Hosted account/media acceptance, exact timecode resume and learner self-activation remain separate gates/decisions.
