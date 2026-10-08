# Task 2 artwork child controls — 8 October 2026

Base: 5b088db5b11314f4c5a74d9e1b8e738b71c62988, existing VPS five-template branch.

The actual full Channel Studio browser reproduced three defects: refreshing overwrote an unsaved accessible description; a delayed previous-channel artwork response overwrote the newly selected channel; and a real revoked-membership artwork 403 left private child fields and parent authority on screen.

The existing ChannelAppearance component now tracks request generations and dirty description slots, retains loaded records and valid drafts on transient errors, clears private fields on 401/403 and informs the parent shell, ignores late read/upload/review completions, and does not show a review-success notice if its follow-up read failed. The parent keys this child by channel and connects its existing protected-workspace clear callback. No design or API permission change was made.

The browser fixture now routes actual artwork upload/slot handlers and holds synthetic PNG bytes in an isolated in-memory bucket. Real image validation, exact canvas dimensions, SHA-256, SQLite writes and stored fixture bytes are checked. It also proves newer typing survives a delayed successful upload, invalid dimensions never reach the upload route, and a review saved before a read outage produces an honest error, stale-version conflict and successful refresh.

Verification:
- Before: three of three appearance lifecycle journeys failed at 390 pixels.
- After: 30 of 30 full-shell/social/appearance journeys pass at 390 and 1440 pixels; no browser exceptions.
- Focused Node tests: 95 passed, no failures/skips.
- TypeScript passed. Canonical ESLint: 0 errors, 71 existing warnings.
- Existing migration-chain checks remain root integration work because this lane lacks root-owned0057/journal0058; no migration or shared journal changes in this increment.

Actual handlers, services, components and migrated SQLite execute on the VPS. Identity ingress and initial approved artwork metadata are synthetic; uploaded PNGs are inert synthetic fixture files, held only in the in-memory bucket. No production or real provider object changes. Native HTTP/Next Link shim remains distinct from deployed Vinext/RSC and real Clerk acceptance.

Follow-up already identified for independent reproduction: older artwork POST/PATCH transaction paths need atomic audit/current-authority and exact revision race checks. This checkpoint completes the reproduced child-control defects, not all artwork server acceptance or all original Task2 criteria. Root integration and combined verification remain necessary.
