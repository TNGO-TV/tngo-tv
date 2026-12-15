# A4 Director view — native Studio/newsroom hookup

Standalone A4 in `TNGO-TV/tngo-tv`. Local evidence only; **not joined Opli proof and not production proof**.

## Exact source and preservation

- Origin: `https://github.com/TNGO-TV/tngo-tv.git`.
- Original A4 commit `caa196ee1b6afabbc33ad2032a038fbb5037f280` is preserved on local `codex/tngo-studio-director-view`.
- The authorized exact base was fetched and verified: `43e004e56444f4a13df6c2f40891a2d44a7b14f8` (#471). It contains `app/(newsroom)/studio/news/page.tsx` and the native `app/api/studio/news/route.ts` importing `saveStudioDraft`.
- Review branch: `codex/a4-director-newsroom-review`, separate worktree `/workspace/tngo-director-a4`. Only the original A4 diff was cherry-picked before the scoped hookup changes. No release/integration branch was modified or promoted.
- The initial finding concerned remote `main` at `ff2acbda`, which lacks the newsroom; the authorized #471 source resolves that blocker without copying a separate newsroom.

## What is connected locally

`/studio` mounts `DirectorEntry` within the established Studio layout and navigation. The layout continues to use the existing customer context, owner identity binding and owner membership checks. `/api/studio/director/access` repeats `requireStudioOwner` and enables the feature only for the exact server value `TNGO_STUDIO_DIRECTOR_ENABLED=true`; the default is off. No deployment configuration enables it. The authenticated root boundary returns an empty, non-fixture job snapshot until a worker transport is connected.

The draft action now posts **multipart `article` only** to the existing `/api/studio/news` route. It does not send a transition/action, schedule, publication state, or version that could overwrite an existing article. The existing `saveStudioDraft` performs persistence. No SQL or migrations were added or modified. Draft slugs include job revision and a digest of exact artifact bindings; a lost response can be recovered by reading that exact slug and validating the draft receipt without overwriting an editor's work.

Source references use the existing paragraph/span model. The newsroom accepts only validated canonical `/studio?director=...&source=...` references, preserves them on edit, and shows an “Open private source” link. `/studio/news?draft=...` opens the existing editor for a native Studio article in Draft state. The Director client has no publish action. Existing newsroom publication controls and permissions remain unchanged.

## Opli contract comparison and explicit limits

Initial source: [Director API contract](https://github.com/Tervory-USA/tervory-opli/blob/865cef6b74cdd72a93a58327cbaf778988a7fa2c/studio/docs/director-api.md), blob `4ab829464c6fdb70d09f8ef4fdf6829dfff70a64`. Request/response shapes were also checked in `studio/opli_studio/web.py` and correction fields in `editorial.py` at the same commit. These were read-only lookups; no Opli code or resources were changed.

| Capability | Actual pinned Opli contract | A4 treatment |
| --- | --- | --- |
| Project status | `job.state`: idle, queued, working, done, failed; separate review/publication states | Typed client/parser and contract tests |
| Render identity | `job.version`, distinct from `cuts[].revision` | Exact bundle version for approve/correct; EDL revision in every correction |
| Approval | Completed current bundle with exact file hashes; current approved brand assets required | No optimistic approval; refresh project detail and trust only `job.approval` |
| Correction | `{version, stem, corrections}`; correction carries revision/item/author/op/reason; queued result invalidates approval | Typed correction client and synthetic contract test; no live dispatch |
| Retry | Failed job only | Typed client guards state and refreshes detail |
| Originals | Multipart immutable private POSIX originals | Resumable/private R2 upload controls disabled outside the explicit browser fixture interceptor |
| Playback | Authenticated returned private file links; Mux adapter not wired to the app | No live pre-approval Mux/signed-playback claim; controls disabled |
| Artifact review | Current bundle approval, not per-artifact worker approval | Per-artifact UI remains fixture-only and disabled in the real capability response |

`lib/client/director-opli.ts` is the pinned-contract client. It calls only the authenticated same-origin `/api/studio/director/opli/...` boundary. That server boundary deliberately returns **503** to authorized users until a server-owned, tenant-scoped session transport is separately configured; unauthorized and cross-origin requests fail first. It makes no upstream requests. No service key, tenant key, upstream URL or session secret is accepted from or exposed to the browser. No provider changes, credentials or live tests were made.

The older `tngo.director.v1` model remains an explicitly synthetic UI proposal, not Opli's API. Resumable transfer, signed preview, individual artifact reviews and exact-artifact timer tests exercise that proposal only. The real access route always returns `fixtureControls:false`; the local browser test interceptor enables those hypothetical controls only after the real server owner check succeeds. Production code never imports the synthetic fixture.

## SQLite/R2 contract comparison and remaining mismatches

The typed client is now pinned to Opli `0f035bf72bf66baf6b093f4985bfc3ec98831898`. Its [updated Director API](https://github.com/Tervory-USA/tervory-opli/blob/0f035bf72bf66baf6b093f4985bfc3ec98831898/studio/docs/director-api.md), [R2 multipart contract](https://github.com/Tervory-USA/tervory-opli/blob/0f035bf72bf66baf6b093f4985bfc3ec98831898/studio/docs/r2-multipart.md), and `web.py` were compared read-only. `job.review_state` (`ready_for_review`/`unavailable`) and `job.publication_state` (`unapproved`/`approved`) are typed and validated separately; approval still requires refreshed exact-version evidence.

Remaining exact gaps for any later joined proof:

1. **Identity and transport:** TNGO owner authentication has no configured server-owned Opli tenant session bridge. The same-origin boundary deliberately returns 503; the actual Opli client is not feeding the Director UI proposal. No browser keys.
2. **Upload and safe close:** A4 proposes offset-based chunk routes and a durable close receipt. Opli has immutable multipart POSIX originals plus an offline SQLite/SigV4 R2 request planner; it exposes no R2 upload HTTP route or live dispatcher. Completion is quarantined until whole-object verification, and verification does not admit/render an original. These cannot be equated with `safeToClose` or a queued render.
3. **Review media:** the A4 signed-preview grant is synthetic. The later `fa805e71b42509c3ef4e44e6db4636a8438330b5` [private-review contract](https://github.com/Tervory-USA/tervory-opli/blob/fa805e71b42509c3ef4e44e6db4636a8438330b5/studio/docs/private-review.md) now adds an offline pre-approval route. A4 has not joined that route; precise next-step mapping is below. Mux publication remains separate and unconfigured.
4. **Review granularity and timing:** A4 proposes per-artifact approval, rationale and exact-artifact time receipts. Opli approval is a whole render bundle; no matching per-artifact approval or timer/rationale persistence API is defined. These controls remain disabled outside the test interceptor.
5. **Brief and status mapping:** A4’s narrative producer brief and revision/history model are not an adapter for Opli’s structured source exclusions, required sources, duration constraints and EDL corrections. The pinned client supports project status, bundle approval, corrections (trim/drop/move/caption) and retry only. `migration_required` fails closed and needs an operator migration; the client never imports legacy projects.

The native source-linked newsroom draft is independent of those gaps and uses the existing TNGO draft API. This comparison does not claim joined proof.

### Closeout-only private-review diff (`fa805e71b42509c3ef4e44e6db4636a8438330b5`)

The new document was read after the final code/test pass started. It does not restart or change the newsroom pass. The executable client stays pinned to `0f035bf`; these are the exact next integration changes, not implemented claims:

- Extend project parsing with `job.review_artifacts: Record<mp4Filename, lowercaseSha256>`, usable only for `job.state=done` and `job.review_state=ready_for_review`. The current A4 artifact model and checksum grant must be mapped to that authoritative map, not guessed from a local fixture.
- Add an authenticated same-origin server bridge for `POST /api/projects/{id}/review` with `{version, artifact, sha256, ttl_seconds}` (TTL 1–300, default 120). Validate returned `purpose=review`, exact project/version/artifact/hash, `review_state=ready_for_review`, expiry and `mode=offline`. Retain tenant session authority on the server.
- Proxy only the returned relative `/api/projects/{id}/review/{version}/files/{filename}?token=...` through that same authenticated boundary. Do not expose upstream keys, persist/log signed URLs, construct an arbitrary media path, or fall back to another route. Clear playback and refresh detail on 403/409; display unavailable on 503. Responses retain private/no-store and no-referrer.
- Only an explicitly enabled offline harness (`STUDIO_PRIVATE_REVIEW_ENABLED=1` plus injected `OfflineReviewGateway`) can serve it. Real codec/browser playback, persistent signing across restarts, multi-worker behavior and live provider transport are separate unverified work. This A4 task does not enable or call that harness.
- Add synthetic adapter/browser tests for exact-version/hash selection, same-session playback, stale version, artifact substitution, expiry and missing gateway. Keep approval as separate version-wide `POST .../approve {version}`; a review request or playback must not approve an artifact or publish anything. Thumbnail/VTT review continues to need an explicit mapped contract because this new route accepts rendered MP4 only.

## Test entry points and evidence

- `node --import=./tests/support/d1-changes.mjs --test tests/access-map.test.mjs tests/content-check.test.mjs tests/director-contract.test.mjs tests/director-newsroom.test.mjs tests/director-opli-contract.test.mjs`: 19 targeted tests (14 A4, 3 access-registry and 2 content-copy tests). Native newsroom tests use real migrations and the actual draft handler; no mocked `saveStudioDraft`.
- `node scripts/cloud-verify.mjs`: required whole-repository type-check, lint, build and test suite. Current result is recorded in `validation.json`; any baseline failures are recorded without changing thresholds or unrelated code.
- `node scripts/acceptance/director-a4.mjs`: **built application** routes, local Clerk fixture signatures and disposable migrated D1 using the existing checker. Real off gate, signed-in member/anonymous denials, same-origin boundary, native draft and source-link navigation. Worker/media only are intercepted with synthetic editorial responses. Both 390 and 1440 widths. No production services or data.
- `node scripts/acceptance/rendered-pages-check.mjs --only=/studio,/studio/news`: existing affected-page checker, with the feature off by default.
- `browser-receipt.json`, `director-390.png`, `director-1440.png`, `newsroom-draft-390.png`, `newsroom-draft-1440.png`: passing native-route browser receipts and visually inspected captures.

Completed full suite: **1,883/1,889**, no cancellations/skips. The six failures were diagnosed and passed focused rechecks: two custody tests needed the existing hard-coded `/var/tmp` GPG directory; public speed needed a writable local Wrangler registry; two public visitor builds copied `git ls-files` before the new files were staged; and the Director flag needed its row in `docs/SETTINGS.md` and the existing owner-only settings presence check. No test or threshold was weakened. The approved Cloud-only rerun of the custody/public files passed **11/11**, and settings passed **2/2**. The full suite was not run again after these corrections; the evidence is cumulative local coverage, **not a fresh single green full-suite run**. The Director/native browser tests and affected-page checker independently passed on the rebuilt application.

Observed limitation: the signed-in non-owner `/studio` document returns **503** through the existing layout/Clerk denial path in the local built fixture. It contains no Director view. The same identity receives **403** from the Director and newsroom APIs; the anonymous Director API returns **401**. Owner workflows at both widths have no page JavaScript errors. This is a denial-page status issue, not a claimed clean 404, and was not changed outside A4.

The actual Opli application, provider signing, immutable storage, durable worker restart recovery and full producer-close/next-morning workflow remain unverified. No training, deployment, production writes, external messages, checkout changes or firearm-specific feature changes are part of A4.

## Publication policy

The exact base has `verify.yml` on every pull request; release/promotion jobs are tied to integration-branch pushes. Other deploy workflows are branch-specific or manually dispatched. GitHub-hosted PR CI would run; its cost/approval conditions and a safe remote PR target ref containing the authorized exact base were not established. No workflow was changed or dispatched. Feature/base publication is withheld unless exact trigger/base policies can be verified safe and authorized. A local branch, binary patch, SHAs and receipts remain reviewable by Anti; A4 does not merge or deploy.
