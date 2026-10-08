# Completed refund integration

The original acceptance baseline remains 8/15. No deployment, provider mutation, live database migration, billing change or access-policy change was performed.

Integrated source includes the separate historical accounting reader (25 SQLite cases and 7 actual Miniflare/workerd D1 cases in Commerce), the GET-only saved-refund provider reader (55 focused cases), the owner review UI (earlier 10-case actual React/API/SQLite browser acceptance), and the explicit accounting-finalization UI. These are different evidence scopes; the new finalization UI and observer composition await combined verification.

Command added:
- Current owner/mapping protected finalization, completed credit GET/replay, and completed refund GET.
- Explicit completed refund observation through saved-provider-ID GET only. The existing unresolved native processor remains unchanged.
- A 120-second journal lease, exact lost-acknowledgement recovery, paired provider evidence and parent receipts.
- A same-batch dispute order receipt and exact postcondition. Confirmed money, credit identities and native state remain retained. Provider observation does not claim native synchronization or reverse accounting.
- Holds for failed/pending completed observations, including earlier refunds on the same order. New native effects and atomic writes are blocked while completed history is held.
- Studio navigation to Refunds & credits.
- Full-suite test workers capped at two via supported Node CLI, with a bounded ten-minute deadline. Previous six-worker run took 299 seconds of its 300-second limit under shared VPS contention. Failure and timeout behavior remain strict.

Before the zero-load scheduling reservation, Command focused batches passed 44 accounting/history checks and 45 cloud/runtime/HTTP/history checks. Later source edits, newly prepared observer/recovery tests and the finalized UI are not covered by those earlier runs.

At this source checkpoint no TNGO tests, builds, browser acceptance or container setup is running. The external QA scheduling reservation is temporary and does not require another user approval. Source review and evidence preparation continue.

The prior full verified revision remains d015a16bf1c2786cdbd7f332c20b44b977d2c9cc: 3408 passed, one expected Linux skip, zero failed, with identity/types/lint/build passing. Its independently restored VPS checkpoint receipt is copied under COMMAND-ACCOUNTING-BROWSER-20261008.

Remaining acceptance boundaries include real configured tenant/provider execution, native synchronization/reconciliation of late provider changes, and actual isolated Enterprise booking/subscription lifecycle execution. Synthetic provider/Clerk boundaries are not counted as those proofs.
