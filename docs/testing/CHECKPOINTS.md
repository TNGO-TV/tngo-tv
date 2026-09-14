# TNGO testing checkpoints

User instruction: finish one bounded checkpoint per task, save a handoff, then continue in a new task. For CP6-L/M/N-PUBLIC, the owner explicitly authorized three consecutive checkpoints in the same task; retain a separate commit and handoff for each.

Target: internal and external invited testing on 14 September 2026. 08:00 SAST is an assumed planning target; the user did not confirm a time. Full scope and acceptance criteria are in `TNGO-TEST-READINESS-PLAN-20260914.md`.

| Checkpoint | Task scope | Required handoff result | Status |
| --- | --- | --- | --- |
| CP0 | Plan and inventory | Full work plan, 42-page/112-API register, current baseline and next-task brief | Complete |
| CP1 | Accounts and testing environment | Current provider/configuration evidence; usable internal/external account paths; role/return-to/session checks; isolated test setup and explicit dependencies | Checks complete; live acceptance gates open |
| CP2 | Sitemap and visitor journeys | Human-readable sitemap, XML sitemap/robots, public-route navigation and indexing checks; broken links/routes fixed | Validated locally; release verification pending |
| CP3 | Academy end-to-end | Creation/media/review/payment/access/progress and paywall lifecycle tested; fixes and exact provider-versus-fixture evidence | Validated locally; hosted/provider acceptance gates open |
| CP4 | Studio and remaining product workflows | Homepage, brands, instructors, partners, enquiries, permissions, account/device/TV and broadcast workflow coverage; defects fixed or explicitly blocked | Validated locally; hosted/device/broadcast gates open |
| CP5 | Infrastructure and recovery | Existing media/storage/scheduler checks, isolated restore rehearsal, monitoring/recovery evidence and bounded performance observations | Locally checked; production recovery/alert/performance gates open |
| CP6 | Final regression and testing handoff | Closed P0/P1 defects for testing scope, frozen candidate, applicable publication approval, successful deployment/smoke, tester pack and go/no-go | Handoff complete; NO-GO, release and live acceptance blocked |
| CP6-A | Accounts and testing coordination | Fresh provider/anonymous checks and normal account-holder acceptance; named lead/roster/time | Prechecks passed; human acceptance and coordination pending |
| CP6-B | Production recovery, storage and alerts | Actual backup/media recovery evidence and owner alert rehearsal | Wiring healthy; recipient confirmed; backup/storage/alert delivery gates open |

| CP6-C-PUBLIC | Public Experience owned route/evidence reconciliation | Ten routes mapped; unchanged CP2 evidence reused; current HTTP probe blocked; Central integration and hosted/player/device acceptance remain open | Documentation checkpoint complete; see HANDOFF-CP6-C-PUBLIC.md |
| CP6-D-PUBLIC | Watch/library search and keyboard regression | Fixed displayed-title search and malformed-fragment crash; 11 isolated browser checks and complete verifier passed | Validated locally; Central release and hosted/device acceptance pending |
| CP6-E-PUBLIC | Public contact/player mobile keyboard and text resize | Restored visible consent checkbox state; 21 isolated checks and complete verifier passed | Validated locally; physical browser and hosted acceptance remain open |
| CP6-F-PUBLIC | Public player seek/mute/fullscreen and caption contract | Fixed fullscreen labels/focus boundary; 14 control checks, 11 regressions and complete verifier passed | Local validation complete; library caption contract and hosted/device gates open |
| CP6-G-PUBLIC | Homepage/Watch public composition states | Six rendered-state regressions; catalogue retry and disabled hero links fixed; complete verifier passed | Local checkpoint complete; stop and continue in a new task per owner |

| CP6-H-PUBLIC | Manufacturer directory and brand-page composition/navigation | Fixed misleading empty/outage search state; six added rendered-state checks; complete verifier passed (277 tests) | Local checkpoint complete; Central integration and hosted acceptance pending |

| CP6-I-PUBLIC | Hardy collection navigation | Permanent hero destination and visible-section journey links; 22 isolated browser checks; full verifier passed (277 tests) | Local checkpoint complete; Central release and hosted/device acceptance pending |

| CP6-J-PUBLIC | Creators and Shooting Sports destination states | Creators film link uses dedicated Watch; three added composition cases; full verifier passed (280 tests) | Local checkpoint complete; Central integration and hosted acceptance pending |

| CP6-K-PUBLIC | Official-library empty and recovery states | Empty/image-only catalogues distinguished from no search matches; 38 isolated browser checks and full verifier passed (280 tests) | Local checkpoint complete; Central integration and hosted acceptance pending |

| CP6-L-PUBLIC | Serialized sitemap/robots readiness | Seven focused cases and lint passed; actual framework response serialization verified; no application defect reproduced | Local evidence complete; hosted verification pending |

| CP6-M-PUBLIC | Public page canonical metadata | Four missing canonical destinations and Watch title fixed; 19 focused cases and full verifier passed (286 tests) | Local validation complete; review noindex preserved |

| CP6-N-PUBLIC | Brand error/not-found recovery | Scoped recovery screens, framework route registration, 26 browser checks and full verifier passed (288 tests) | Third authorized checkpoint complete; Central release/hosted acceptance pending |

| CP6-O-PUBLIC | Integration readiness against Central 0b56c0b | Complete 12-commit chain reconciled; 56/56 historical hashes match; read-only merge preview clean; hosted checklist/decisions saved | Ready for Central integration review; combined and hosted acceptance pending |

| CP6-P-PUBLIC | H06 full-framework brand error/retry | 16 local HTTP/RSC checks passed for page/metadata faults and persistent/recovered keyboard retry at 1440/390px; no source fix needed | Local framework acceptance complete; Worker/hosted/device/provider limits remain |

| CP6-Q-PUBLIC | Full-framework Watch recovery | 12 full-framework checks and lint passed; application source unchanged | Local acceptance complete; hosted/provider/device limits retained |

Owner additionally authorized CP6-Q/R/S/T/U-PUBLIC as five consecutive checkpoints in one task, each with a separate commit/handoff.

| CP6-R-PUBLIC | Full-framework brand-directory recovery | 14 full-framework checks and lint passed; application source unchanged | Local acceptance complete; hosted/provider/device limits retained |

| CP6-S-PUBLIC | Full-framework Hardy navigation and retry | 14 full-framework checks and lint passed; application source unchanged | Local acceptance complete; hosted/provider/device limits retained |

| CP6-T-PUBLIC | Full-framework unavailable-brand recovery | 18 full-framework checks and lint passed; application source unchanged | Local acceptance complete; hosted/provider/device limits retained |

| CP6-U-PUBLIC | Full-framework public metadata responses | 20 full-framework checks and lint passed; application source unchanged | Local acceptance complete; hosted/provider/device limits retained |

| CP6-V-PUBLIC | Repeated full-framework player focus | 38 checks passed; 12 close cycles restore trigger, 9 immediate samples precede restoration; original CP6-I evidence retained | Local focus acceptance complete; physical/hosted/provider limits remain |

## Rules for each task

1. Read `AGENTS.md`, this register and the immediately preceding handoff. Consult specific plan sections/files as needed; do not reread the entire task history or all old evidence.
2. Inspect current commit, working tree and relevant live state. Preserve unrelated changes and existing TNGO identity/resources.
3. Complete only the assigned checkpoint. If its scope grows substantially, define a named sub-checkpoint and hand it off separately rather than growing the task indefinitely.
4. Run focused checks while fixing issues. Run the required full verifier for application changes before calling the checkpoint validated. Do not rerun an unchanged passing suite for documentation-only handoffs.
5. Save evidence with clear provenance: static/local integration/mocked browser/real provider/human test. Never represent a dependency-blocked check as passed.
6. Save `HANDOFF-CP<number>.md`: completed work; commit/working-tree state; tests and evidence; deployed versus local state; unresolved defects/dependencies; exact next task. Keep it concise and exclude credentials or copied logs.
7. Update this register and checkpoint the authorized source/document changes in Git. Preserve source history.
8. End the task after the handoff. Start a fresh task for the next checkpoint when a create-task tool is available; otherwise give the user one copy/paste continuation prompt. Do not claim a task was created when the tool is unavailable.
9. If an external dependency blocks the checkpoint, record what is blocked and why, complete independent work within that checkpoint, and hand off the next independent checkpoint. Carry the blocker into the final readiness gate; never silently drop it.

Publication approval for version 74 is recorded. That does not mean future builds are already published. Follow the applicable authorization and supported Sites release workflow. Test-only Stripe, manual editorial approval and private-by-default content remain mandatory.
