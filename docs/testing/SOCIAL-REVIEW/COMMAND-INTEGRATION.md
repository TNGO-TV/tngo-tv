# Command integration review

This reconciliation retains Part A and Part B's existing Stories, comments,
notifications, onboarding and settings. Messaging remains design-only. It is a
local preparation, not remote CI, merge, deployment or customer acceptance.

## Current reconciliation

- Current integration recovery `29ba953c` is retained.
- Shared authentication correction `70a7c26a` is included unchanged. Its provider
  and native/device policy is not expanded by this preparation.
- Brands candidate `38c5c5e` is included for integration preparation; its final
  performance acceptance remains with the independent Brands reviewer.
- Watch 76/77, Home 78, Academy 79/80 and Social A 81 remain registered. Brands
  follow SQL stays at 82; unchanged Social B SQL follows at 83. Journal, rehearsal
  and Social fixtures point to the correct files. Social B SQL SHA-256 remains
  `f08bbe3d433e7c001eef8e376324f1c614d68e9bc18b9ba10b0093f0809e0f70`.
- Shared Mux signing preserves Watch thumbnail width/fit and Brands width/time.
  The Story lifetime is a separate sixth argument, with both real Story callers
  explicitly requesting 120 seconds. Default lifetime remains 7200 seconds with
  the existing 30–7200-second clamp. Thumbnail width/time/fit claims never enter
  video tokens. The combined regression tests width, time and lifetime together.

## SOCIAL-07 settings correction

A delayed successful save previously showed `Saved` for edits made after its
submitted snapshot. A second simultaneous submit also issued a duplicate write.
The form now tracks draft revisions, permits one pending write, retains newer
edits and reports `Unsaved changes` until those edits are separately persisted.
Failures preserve the latest draft and allow an intentional retry.

Independent review then caught that the previous save-triggered `reload()` made
`useSocialData` clear its data and unmount the editor, destroying newer edits.
The save no longer starts that unnecessary reload; unrelated block-list refresh
behavior is unchanged. No backend, authentication, provider or persistence policy
was changed.

Two actual-component regressions failed on the old source and passed after the
correction. The lifecycle negative control also failed before removal of the
save reload. Cases cover privacy/comments/notification edits during a delayed
write, unrelated parent rerender, edit after Saved, duplicate pending submit,
failure and retry. The final scoped lint passed. Independent scoped review passed
at `431f5611`; full combined and fresh exact-head remote checks remain required.

## Combined boundaries and verification provenance

The shared authentication regression now loads actual Part A and B migrations
and actual community handlers. Signed-in settings updates and notification read
receipts remain scoped to the verified account, including a forged account ID
in submitted JSON. Anonymous/invalid sessions and missing/cross-origin writes
are refused before route storage. No principal is injected around the actual
request authentication/context boundary.

The first reconciliation passed 23 focused Mux, actual Story signing, Social and
migration tests. The expanded Social/authentication suite passed 34 focused tests
before the final settings lifecycle adjustment; that adjustment separately passed
both actual-component tests. These results do not replace final combined full
verification. The final Brands performance source and uncontended audit are still
pending, so this preparation has not started a redundant full run yet.

Historical preparation before this reconciliation passed 3,911 tests, zero failed
and 23 skipped. That historical result does not describe this new candidate.

Approved icons, populated Figma parity, private provider ingestion/playback,
registered deletion webhook and hosted customer journeys remain unverified.
No denied access was retried; no credentials, deployments, releases or production
changes were performed. Root Command alone publishes or merges candidates.
