# Command Player lifecycle correction

This continuation starts at App `659840f77273a48837d8b2758b74c4e4784e3628`.
PR #30 remains draft. Only the existing Player lifecycle, its regression tests
and these evidence notes changed; no dependency, lint rule/suppression, provider,
authentication, offline contract, workflow or feature was added.

## Findings and changes

The prior explicit mobile lint check exposed four render-time ref assignments.
They updated native-event callbacks during render, so an abandoned render could
replace callbacks belonging to the committed UI. The correction synchronizes
these refs in a layout effect after commit. Existing listeners remain stable and
observe the latest committed callbacks without resubscribing for every callback
identity change.

Two further diagnostics concerned assignment to the `currentTime` property of a
handle returned by a hook. Expo's installed API explicitly supports that mutable
native setter for precise absolute seeks. Its `seekBy` method is documented as
potentially approximate, so replacing the setter would change behavior. The
correction retains the setter through a committed imperative handle ref, clears
the ref on lifecycle cleanup, and requires identity with the current player
before seeking. Expo's own `useVideoPlayer` still creates and releases the native
resource. There is no manual duplicate release or lint suppression.

Source-switch regressions also exposed that once-only play/failure flags and a
seek revision could carry over when a caller changed the manifest without
remounting Player. The inner native-player component is now keyed by manifest.
Unchanged sources preserve their state; changed sources receive fresh callback
notification and seek bookkeeping, while the previous player/listeners are
cleaned up. The existing lesson-access context still unmounts native playback
while retaining the surrounding note/quiz editing state.

Independent review caught an additional cleanup-order defect in the first draft
and its test model. Expo registers its passive release before the later navigation
cleanup. Pausing unconditionally in that later cleanup could touch a released
handle. The focus cleanup now checks the committed handle ref: layout cleanup
clears it before passive release, while ordinary navigation blur still pauses a
mounted player. The corrected scheduler models layout cleanup, then Expo passive
release, then later focus/listener cleanup. A separate negative control against
the pre-guard draft fails all four cases; the guarded component passes them. The
earlier assumption that navigation cleanup always precedes disposal was wrong
and is not used as evidence.

## Verification and limits

Node 22.23.4, existing locked dependencies:

- Four actual-component tests execute the production Player functions through a
  controlled render/commit/abandon scheduler and native event/handle boundary.
  The original `659840f7` source fails all four regressions. Corrected source
  passes all four.
- The test native-hook model separately releases replaced handles, matching
  Expo's ownership contract; baseline failures are not caused by pretending the
  old hook failed to dispose its source. Failures concern abandoned-render
  callbacks, source-local notification/seek state and cleanup of a released handle.
- Regressions cover committed/current callbacks, unchanged listener counts,
  once-per-source play/failure notification, precise/clamped/readiness-gated
  seeks, repeated revision across a source change, play/pause, background-play
  settings, access suspension, listener removal and native ownership cleanup.
- All **74 mobile tests pass**, zero failures or skips. Mobile TypeScript passes.
  Explicit ESLint with `--no-ignore` on the changed Player/read/lesson source and
  regression files passes with **zero errors and zero warnings**. The normal
  repository mobile ignore was not changed or relied on for this result.
- No full repository suite was rerun for status. No new bundle export, APK,
  native decoding/device journey, hosted/provider acceptance or remote check is
  claimed for this follow-up. Root coordinates publication and exact-head CI.

Private evidence in `/workspace/command-evidence/`:
`app-player-lifecycle-red-final.log`, `app-player-cleanup-guard-red.log`,
`app-player-lifecycle-green.log`, `app-player-all-mobile-tests.log`,
`app-player-mobile-typecheck.log`, `app-player-explicit-mobile-lint.log`.
Installed API references inspected: `expo-video/src/VideoPlayer.types.ts`,
`expo-video/src/VideoPlayer.tsx`, and
`expo-modules-core/src/hooks/useReleasingSharedObject.ts`.
