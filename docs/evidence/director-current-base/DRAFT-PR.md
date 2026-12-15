# A4: gated Director review and native newsroom drafts

Director review now lives in the authenticated `/studio` workspace, with private review, exact-render corrections and individual artifact decisions separated from whole-version approval. The existing `/studio/news` API creates source-linked Drafts. The feature defaults off, and its server transport is unconfigured outside the local offline harness. No production provider or publication action is added.

Base: `claude/integrate-lanes-20261009` at `708723b9c225a4bad9c2c58a6a9bd4510f390f90`. Preserved source: `82d85673ca4ecc56f1142d3392cedfe145b6de3d`. The four scoped commits applied cleanly; application blobs match the preserved source. Newer base changes in public news, embed, player, worker and migrations are inherited without modifications.

Affected routes: `/studio`, `/studio/news`, `/api/studio/director/access`, `/api/studio/director`, `/api/studio/director/opli/*`, and the owner-only settings presence check. The existing newsroom API remains authoritative. No migrations, dependencies, workflows or deployment configuration changed.

Validation on this base: type-check/build passed; repository lint has zero errors and 130 warnings; 35 focused tests passed; joined real-Opli playback/decisions and native Draft-only browser journeys passed at 390/1440; the existing affected-page checker passed 4/4. The browser bundle contains none of the five checked server transport/session identifiers. The full repository suite and remote CI were not rerun. Exact receipts and commands are in `docs/evidence/director-current-base/`.

The non-owner Studio document still returns 503 locally, while APIs deny with 403 and expose no Director content. Hosted transport/durable multi-worker grants, live providers, resumable upload, persisted timers and thumbnail/caption private playback are not verified or enabled. The newsroom browser fixture is explicitly separate from the real-engine joined proof.

This is a prepared description, not an opened PR. The repository is public and cannot host a private branch. Classic-protection and webhook reads returned GitHub 403, so remote trigger/rule safety remains incomplete. No push, workflow dispatch, PR, merge or deployment occurred. Establish the permitted remote visibility and exact trigger/rule conditions before publishing. Merging into this live base can promote/deploy after verification; it requires independent review and a separate release decision.

Last verification lines:

```text
ℹ tests 35
ℹ suites 0
ℹ pass 35
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 18183.743437
ok   390 /studio
ok   390 /studio/news
ok   1440 /studio
ok   1440 /studio/news
RENDERED_PAGES {"checked":4,"failed":0,"widths":[390,1440]}
Director join passed: desktop/phone decoding, range streaming, stale denial, replacement and explicit bundle approval
[native newsroom] 390/1440 source-linked Draft-only journey passed
```
