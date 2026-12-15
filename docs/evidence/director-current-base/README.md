# A4 reconciled review candidate

The exact fetched `claude/integrate-lanes-20261009` base is `708723b9c225a4bad9c2c58a6a9bd4510f390f90`. Its verified newsroom ancestor is `43e004e56444f4a13df6c2f40891a2d44a7b14f8`; nine commits separate them. The preserved Director source is `82d85673ca4ecc56f1142d3392cedfe145b6de3d` on `codex/a4-artifact-decisions` in `/workspace/tngo-director-a4`.

A clean worktree at `/workspace/tngo-director-current`, branch `codex/a4-director-current-base`, received only the four Director commits. No conflicts occurred. Before adding new acceptance receipts, all 63 Director-scoped paths had byte-identical Git blobs to the preserved source, and those were the only changed paths relative to the new base. The reconciliation source commit is `82c80945b893c2130e5d4ad2d8fb25b836424a37`. The only further source changes make acceptance output locations configurable, add a wrapper for this receipt directory, and update the older native-browser assertion to require the existing `offlineReview: false` capability when no service is bound. The first native run exposed that stale assertion; the capability itself was already present in the preserved candidate. Application code is unchanged from the proven candidate. Earlier A4, private-review and artifact-decision evidence is unchanged.

The later base's public news, embed, player, migrations and worker changes are inherited without edits. No checkout, firearm-specific feature, dependency, workflow, provider configuration or deployment change is added by Director.

## Resulting behavior and verification

The existing `/studio` route contains the owner-only Director view, disabled unless the server flag equals `true`. The server service binding is absent from deployment configuration. Its authenticated principal/tenant mapping and signed upstream media URLs stay server-side; media handles still require owner authentication and tenant scope. The browser build is checked for server transport/session identifiers, and the real browser journey checks that JSON responses do not expose upstream credentials.

The pinned real offline Opli engine remains `cf2f83497626325cbda182fe7153d167669e986f`. It supplies actual current artifacts and exact manifest-bound decisions, private ranged playback, corrections and separate version-wide approval. Replacements inherit no decisions. Live providers, publication, resumable upload, persisted review timers and thumbnail/caption private media previews remain unavailable. Native newsroom handoff still calls the existing API to create only a source-linked Draft; no parallel CMS or publishing action is introduced.

Run these on the built reconciled candidate:

- `TNGO_VERIFY_PART=checks node scripts/cloud-verify.mjs`
- `node --import=./tests/support/d1-changes.mjs --test tests/access-map.test.mjs tests/content-check.test.mjs tests/director-contract.test.mjs tests/director-newsroom.test.mjs tests/director-opli-contract.test.mjs tests/director-review-boundary.test.mjs tests/director-artifact-decisions.test.mjs tests/css-ownership.test.mjs tests/studio-settings.test.mjs tests/newsroom.test.mjs`
- `node scripts/acceptance/director-current-base.mjs`: joined real-engine proof in `joined/`, both 390 and 1440.
- `node scripts/acceptance/director-a4.mjs docs/evidence/director-current-base/native-newsroom`: native authenticated routes and real migrated D1 draft handling, using explicitly synthetic worker/media responses. This is independent newsroom proof, not a second claim of joined Opli transport.
- `node scripts/acceptance/rendered-pages-check.mjs --only=/studio,/studio/news`: established navigation and pages with the feature off, both widths.

See `validation.json` and the two browser receipts for outcomes and exact versions. No full-suite rerun is claimed; no push was attempted. These are new-base regression checks, not repeated status checks.

## Remote review and release boundary

`remote-policy.json` records the exact workflow hashes and inspected GitHub results. The repository reports **public** visibility; a branch in it cannot be private. The proposed feature name matches none of the five declared push workflows. Verify runs on every PR and integration-branch push. Its `promote` job runs only after successful Verify on an integration-branch push. `release-production.yml` also runs on that live branch; the Boston deploy workflow targets a different exact branch, while both app workflows are manual. The default `main` ref at `ff2acbdae5aa8b8944e17082dd6b97d0cd07980a` contains no workflows.

The effective branch-rules endpoint returned an empty list, but GitHub returned **403 Resource not accessible by integration** for classic branch-protection and repository-webhook reads. These are API permission denials, not automatic approval-review rejections. No retry could establish the missing configuration. Third-party trigger and PR cost safety therefore remain unverified. The explicit private-branch publication condition also cannot be met in this public repository.

No push or draft was created. The precise prerequisites are authorization for a public feature branch here (or an explicitly authorized private destination), plus sufficient access or trusted exact evidence to establish classic protection, repository hooks and the required absence of forbidden deployment/provider/paid triggers. No new repository, fork, visibility change, rules change or workflow change is proposed or performed. The exact downloadable patch and receipt are the review handoff.

A merge into the live integration branch is **not a staging-only action**: once verified it can promote/deploy. This candidate is prepared for review, not a merge or release go-ahead. Independent review and a separately authorized release decision remain outstanding. No Command/Anti contact, merge, promotion, deployment, provider call or production test occurred.
