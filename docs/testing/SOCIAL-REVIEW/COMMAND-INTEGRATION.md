# Command integration review

> Historical record. Figma was retired on 6 Dec 2026 (see docs/handoff/decisions.md). Every Figma instruction, frame reference or Figma check in this file is void.

This reconciliation retains Part A and Part B's existing Stories, comments,
notifications, onboarding and settings. Messaging remains design-only. It is a
local preparation, not remote CI, merge, deployment or customer acceptance.

## Current reconciliation

- Current integration recovery `29ba953c` is retained.
- Shared authentication correction `70a7c26a` is included unchanged. Its provider
  and native/device policy is not expanded by this preparation.
- Final Brands candidate `15af0e8e` is included. Its original age gate is
  restored unchanged; independent Brands evidence owns performance acceptance.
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
Failures preserve the latest draft and allow an intentional retry. The new
short status copy `Unsaved changes` is owner-to-confirm under OWNER-DEFAULTS.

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

## SOCIAL-08 comment draft correction

A successful comment POST previously cleared text and reply selections entered
while the older snapshot was pending. Repeated same-render submits could also
issue duplicate writes. The editor now tracks body and reply/cancel revisions,
clears only the unchanged successful snapshot, and retains newer unsent drafts.
One synchronous pending guard also covers the existing row actions. Failure
retains the current draft for an intentional retry. Comment-list refresh remains.

Three regressions execute the actual CommentsScreen and useSocialData hook,
including its cleanup that sets data to null and its restored response. They
failed on `9da9e70e` and passed at `e9c3924a`, together with both Settings tests
(5 passed, zero failed/skipped). Cases cover newer body/reply, reply-only changes,
cancel reply, unchanged success, duplicate pending submits and failure/retry.
Scoped lint and independent source/regression review passed at `e9c3924a`.
No backend, authentication policy or provider behavior was changed.

## Combined boundaries and verification provenance

The shared authentication regression now loads actual Part A and B migrations
and actual community handlers. Signed-in settings updates and notification read
receipts remain scoped to the verified account, including a forged account ID
in submitted JSON. Anonymous/invalid sessions and missing/cross-origin writes
are refused before route storage. No principal is injected around the actual
request authentication/context boundary.

The first reconciliation passed 23 focused Mux, actual Story signing, Social and
migration tests. The expanded Social/authentication suite passed 34 focused tests
before the final settings lifecycle adjustment. Final combined source at
`c8206aee` (including Brands `a2e5b863`, shared auth `70a7c26a`, and SOCIAL-08)
passed 42 focused tests, zero failed/skipped: Mux signing, actual Story signing,
Social A/B, real authentication/account boundaries, Settings/Comments lifecycle,
Brand follow ordering and combined migrations. The later merge of final Brands
`15af0e8e` changed documentation only. These results do not replace complete
exact-head CI or prove provider/hosted acceptance. A long full local run was not
repeated; Command requires fresh complete GitHub verification before integration.
Node 22.23.4 type-check, full repository lint and production build also passed
on this combined source. The isolated worktree used its own successful locked
install; no dependencies were copied from another checkout.

Historical preparation before this reconciliation passed 3,911 tests, zero failed
and 23 skipped. That historical result does not describe this new candidate.

Approved icons, populated Figma parity, private provider ingestion/playback,
registered deletion webhook and hosted customer journeys remain unverified.
No denied access was retried; no credentials, deployments, releases or production
changes were performed. Root Command alone publishes or merges candidates.

## Follow-up: final Brands CSS dependency and local WebM evidence

The prior `f2ad469a` exact-head full GitHub Verify passed 3,953 tests with zero
failures and 24 skips, as checked by Command. Its push Lighthouse opening score
was 89; the sibling PR Lighthouse pass did not override that failure. That result
is historical and does not certify this follow-up candidate.

The final Brands correction `964dfa32` (audited source `56801962`) is now merged.
It scopes built CSS resources without changing route content. Brands migration
82, Social B migration 83, shared authentication and SOCIAL-07/08 are preserved.
The application reconciliation contains no new Social feature or provider change.

The existing WebM regression now also asks ffmpeg to decode the sanitized frames
with errors treated as fatal, instead of relying only on ffprobe headers. On
combined source `307c5fce`, using Node 22.23.4 and the already-installed
`/usr/bin/ffmpeg` and `/usr/bin/ffprobe`, all 8 Social community tests passed with
zero failures or skips. The test generates a local 90×160 VP8 WebM, confirms the
private title is removed from bytes and format tags, confirms 9:16 dimensions,
and successfully decodes the sanitized video. No provider or hosted media is
used. This local execution does not rewrite the historical CI skip count.

The other 34 focused integration, signing, authentication, ownership, UI and
migration tests passed on the new combined source. An initial CSS-resource check
was accidentally run before rebuilding and failed one assertion against the old
emitted resource graph; that stale-build result is retained in the local evidence.

The fresh combined type-check, full repository lint and production build passed.
After that build, all 3 CSS-resource regressions passed: Brands retains gate and
carousel styles without unrelated route CSS, other routes retain their styles,
and every emitted resource reference resolves. The final bounded total is 45
passed, zero failed/skipped across the 8 community, 34 other focused and 3 fresh
CSS-resource tests. No long local full-suite rerun was started; fresh exact-head
GitHub Verify and Lighthouse remain coordinator gates for this candidate.
