# Command integration review

This reconciliation retains Part A's corrections and Part B's existing Stories,
comments, notifications, onboarding and settings. Messaging remains design-only.

The shared Mux helper keeps Watch's fifth thumbnail-options argument. The
existing optional Story lifetime is a separate sixth argument; both Story
callers explicitly request 120 seconds. Default expiry remains 7200 seconds,
with the existing 30–7200-second clamp. Thumbnail claims remain limited to the
thumbnail audience; video tokens do not acquire image claims.

The regression invokes actual Story playback with an isolated SQLite fixture
and the actual signer using a generated fixture RSA key. It checks both poster
and video signatures and 120-second expiry. Restoring the conflicting old
argument position fails the expiry assertion; the reconciled version passes.
The focused Mux/Social suite passes 21 tests with zero failures or skips on
Node 22.23.4. Full local verification also passed: type-check, lint, build and 3,911 tests,
zero failures and 23 skips. Fresh exact-head GitHub checks remain required
before merge.

Watch 76/77, Home 78, Academy 79/80 and Social A 81 remain registered. The unchanged
Part B SQL moves from 77 to 82, with journal, rehearsal and fixture references
updated. Existing routes, styles and community enablement are retained.

This is source integration evidence. It does not certify provider access,
approved icon parity, populated Figma screenshots or hosted customer journeys.
