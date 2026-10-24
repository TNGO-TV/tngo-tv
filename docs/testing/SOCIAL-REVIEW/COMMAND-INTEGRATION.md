# Command integration review

This reconciliation retains Part A's corrections and Part B's existing Stories,
comments, notifications, onboarding and settings. Messaging remains design-only.

The shared Mux helper keeps Watch's fifth thumbnail-options argument. The
existing optional Story lifetime is a separate sixth argument; both Story
callers explicitly request120 seconds. Default expiry remains7200 seconds,
with the existing30–7200-second clamp. Thumbnail claims remain limited to the
thumbnail audience; video tokens do not acquire image claims.

The regression invokes actual Story playback with an isolated SQLite fixture
and the actual signer using a generated fixture RSA key. It checks both poster
and video signatures and120-second expiry. Restoring the conflicting old
argument position fails the expiry assertion; the reconciled version passes.
The focused Mux/Social suite passes21 tests with zero failures or skips on
Node22.23.4. Full candidate verification is required before publication/merge.

Watch76/77, Home78, Academy79/80 and Social A81 remain registered. The unchanged
Part B SQL moves from77 to82, with journal, rehearsal and fixture references
updated. Existing routes, styles and community enablement are retained.

This is source integration evidence. It does not certify provider access,
approved icon parity, populated Figma screenshots or hosted customer journeys.
