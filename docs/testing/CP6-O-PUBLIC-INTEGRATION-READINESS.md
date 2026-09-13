# CP6-O-PUBLIC — Integration readiness against Central `0b56c0b`

Prepared from clean Public Experience source `09b8fabf6929d33c3d193a9022bfcd9f2e7b642a`, branch `codex/tngo-public-experience`. Central's user-designated released candidate is `0b56c0b0a4d4f6119695dbdd1674b1b000a94acc`. Common ancestor: `da223023e01f1b6a71fbc1bd8b1fd820846e28d9`.

**Ready for Central integration review; combined validation and hosted acceptance remain pending.** This package does not merge, cherry-pick, deploy, change providers or write production data. Central retains integration, release and rollback authority.

## Complete pending chain

All 12 commits below are reachable from public HEAD and absent from Central. `git cherry 0b56c0b 09b8fab` reports `+` for all 12: no whole-commit patch equivalent was found in Central history. Apply the complete chain in order if cherry-picking, or merge the public branch into Central's separate candidate. Do not replace Central's working tree with the public tree. This package's documentation commit follows the chain and should travel with it.

| Order | Checkpoint | Commit | Result |
| --- | --- | --- | --- |
| 1 | CP6-C-PUBLIC | `3e5bd7c` | Reconcile Public Experience route evidence and checkpoint handoff |
| 2 | CP6-D-PUBLIC | `f0a9b7d` | Fix public film search and malformed deep-link recovery |
| 3 | CP6-E-PUBLIC | `4e965d3` | Restore visible contact consent and verify mobile keyboard layouts |
| 4 | CP6-F-PUBLIC | `8302777` | Fix public fullscreen controls and record caption acceptance boundaries |
| 5 | CP6-G-PUBLIC | `b721dff` | Fix public page recovery and prepare next-task handoff |
| 6 | CP6-H-PUBLIC | `941b77c` | Fix empty brand directory states and record public checkpoint |
| 7 | CP6-I-PUBLIC | `61e4018` | Keep Hardy collection links aligned with visible films |
| 8 | CP6-J-PUBLIC | `dfc5264` | Keep Creators film destination independent of homepage sections |
| 9 | CP6-K-PUBLIC | `1dc2262` | Distinguish empty official film catalogues from search misses |
| 10 | CP6-L-PUBLIC | `ac3484e` | Verify serialized public sitemap and robots responses |
| 11 | CP6-M-PUBLIC | `21de4e7` | Add canonical metadata to public destination pages |
| 12 | CP6-N-PUBLIC | `09b8fab` | Add public brand error and not-found recovery |

## Compatibility and preservation

The pending chain changes **68 files: 13 application files, plus tests/harnesses, documentation and evidence**. The JSON manifest provides every path, full commit IDs and base/Central/public SHA-256 hashes. Central changed 23 files since the common ancestor. The only shared changed path is `docs/testing/CHECKPOINTS.md`; all 13 public application paths are unchanged between the common ancestor and Central.

A read-only three-tree `git merge-tree` preview reports no conflict markers. A separate `git merge-file -p` of temporary register copies exits 0 and retains SO1–SO4 and public rows. This establishes textual compatibility of the two specified tips, not a tested integrated candidate or a guarantee for each individual cherry-pick. Preserve both owners' register entries and the scoped historical L/M/N three-checkpoint instruction. The new CP6-O row is additive.

Central's four operational source changes must remain:

- `app/api/studio/media-processing/[jobId]/reconcile/route.ts` — SO2 reconciliation attempt/race guards.
- `app/api/studio/media-uploads/[uploadId]/parts/[partNumber]/route.ts` and `app/api/studio/media-uploads/[uploadId]/route.ts` — SO3 multipart/lease protection.
- `app/api/studio/drive-migration/oauth/callback/route.ts` — SO4 validated error-callback handling.

Retain Central's corresponding media-recovery, multipart and OAuth tests and all SO evidence. The public branch alone does not contain those newer operational changes; its 288-test result cannot validate their combination.

`worker/index.ts`, `.openai/hosting.json`, `package.json`, `package-lock.json`, root layout, global CSS and shared SiteHeader are byte-identical between the two tips. No public API/server/schema/migration changes occur in the pending range. DB/BUCKET identity and review noindex remain. Academy, TV authorization, imports, billing and providers are untouched.

Earlier public handoffs said inherited CP2 sitemap/robots work still needed release reconciliation. That warning is now resolved **for source inclusion**: `app/sitemap.ts` and `app/robots.ts` are byte-identical in Central and public. CP6-L adds serialization evidence, not another metadata-route implementation. Creators' earlier eligibility behavior is also present in Central; the pending Creators source changes are its `/watch` film destination and canonical metadata.

## Application surfaces and contracts

| Pending application paths | Result / review boundary |
| --- | --- |
| `app/home-media-player.tsx` | Fullscreen state/action label; used by public homepage/Watch and inherited previews. No media contract change. |
| `app/homepage-view.tsx` | Hide hero actions for disabled Watch/Explore sections. Renderer is also consumed by Studio preview; persisted homepage document/API unchanged. Shared header/footer optional-section behavior remains a separate decision. |
| `app/manufacturers/official-media-library.tsx` | Displayed/raw-title search, malformed-fragment safety, fullscreen focus/labels, empty/image-only state, visible Hardy collection links. Optional component prop `showHardyJourney` defaults false; only Hardy opts in. No official-media/playback API change. |
| `app/manufacturers/official-media-library.css` | Restore native consent checkbox appearance. CSS affects the Operations-backed public contact form, but form submission/consent contract is unchanged. |
| `app/manufacturers/hardy-rifles/page.tsx` | Permanent hero film anchor and library-rendered visible collection journey. |
| `app/manufacturers/page.tsx` | Distinct empty directory/outage recovery and useful filters. |
| `app/manufacturers/error.tsx`, `not-found.tsx`, `brand-recovery.css` | Scoped public failure/missing-channel recovery. Retry reloads the current document. Does not catch global/root failures or promise service recovery. |
| `app/watch/page.tsx` | Outage differs from unavailable selection; retry preserves channel; Watch title/description and canonical `/watch`. |
| `app/page.tsx`, `app/creators/page.tsx`, `app/shooting-sports/page.tsx` | Page-owned canonicals; Creators film goes to dedicated Watch. Root layout remains unchanged. |

## Validation and evidence reuse

`evidence/CP6-O-PUBLIC-reconciliation.json` records the comparison, all 68 files, 12 per-commit file lists, the register merge result and the complete historical hash audit. All **56/56** recorded source hashes match their own checkpoint commits. **46/56** also match current public files. The ten older records that differ involve the library, Watch/Creators metadata, Hardy harness and the expanding page-state test; later checkpoints explain those edits. No hash discrepancy with a recorded checkpoint was found.

| Evidence | Reuse and limit |
| --- | --- |
| CP6-N full verifier | Identity, type-check, lint, production build and 288 tests passed on public source. CP6-O changes documentation only, so that result is reused without rerunning unchanged tests. It is not Central+Public validation. |
| CP6-G/H/J/M/N composition suite | Current 21 cases pass in CP6-N, covering homepage/Watch/brand/Creators/Sports states, metadata serialization and brand recovery registration. Fixture services and substituted shared shell; no hosted acceptance. |
| CP6-L sitemap | Seven installed-framework/SQLite cases; sitemap/robots source matches Central. Included in later full verifier. No hosted crawler response acceptance. |
| CP6-K Hardy | 38/38 Chromium checks, actual Hardy/library/CSS with catalogue fixtures. Current library and current Hardy harness match K hashes; no real provider or physical-device acceptance. |
| CP6-N recovery | 26/26 component/CSS Chromium checks, keyboard retry and 200% root text at 1440/390px; separate framework route registration. No full HTTP error injection. |
| CP6-D/E/F player/contact | Historical real-component/MP4 evidence: D 11, E 21, F 14 controls plus 11 player regressions. Some library hashes predate I/K; do not relabel these runs as current-library browser verification. E contact calls were intercepted, not delivered. |
| CP6-I focus observation | Preserve the first run's focus-return failure and passing unchanged repeat. requestAnimationFrame timing was suspected, not proven. Hosted repeat/focus acceptance remains open. |

Central should run `node scripts/cloud-verify.mjs` on its integrated candidate, covering both the public tests and retained SO tests. Use Node >=22.13; preserve the lockfile and run `npm run install:ci` only for a fresh checkout. Rerun `public-player.mjs`, `public-controls.mjs`, `public-mobile.mjs`, `hardy-navigation.mjs` and `brand-recovery.mjs` under `scripts/acceptance/` against the integrated source, using an installed Playwright module. These scripts create isolated local harnesses; their results are not hosted smoke results. Retain any failure and investigated resolution, especially focus restoration. No need to rerun this documentation-only public branch now.

## Hosted smoke checklist for Central

Record the integrated commit, deployed version/deployment ID, date, browser/device, viewport and URL for every result. Fresh Sites metadata in this task says active/latest version 78; it does not independently tie `0b56c0b` to the live deployment. Central's release record must provide that association. Historical CLI 403/error 1010 probes are historical restrictions, not a fresh outage finding. Use an authorized normal browser if needed; do not change access policy to make a probe pass.

Production checks below are anonymous/read-only on existing published content. Fault, empty-catalogue and disabled-homepage scenarios belong in an isolated candidate/preview with controlled fixtures. Do not unpublish content, disable live homepage sections, break a production service or send real enquiries for a smoke test.

| ID | Surface and action | Expected result / evidence |
| --- | --- | --- |
| H01 | `/`, `/watch`, `/manufacturers`, `/creators`, `/shooting-sports`; normal desktop then phone navigation after normal age acknowledgement | Eligible public destinations load; current navigation is coherent; no uncaught client error, horizontal overflow or broken primary link. Browser Back and full reload remain usable. Check at 390px and desktop; include 200% text. |
| H02 | `/` default published edition and Watch hero CTA; preview fixture with Watch/Explore disabled | Published content/disclosures remain accurate. Enabled hero link reaches its section/player; disabled target has no hero action. Separately record shared header Events/logo and footer-top behavior under disabled sections; these are not fixed by the hero change. |
| H03 | `/watch`, then `?channel=hardy-rifles` or another currently eligible channel, then `?channel=cp6-smoke-missing` | Featured Carbon Hunter remains explicit; selected channel/library and official link agree. Unknown channel shows unavailable with `/watch` recovery. Preview catalogue outage shows only outage, with encoded channel preserved by Retry channels. |
| H04 | `/manufacturers` populated; controlled empty/error preview responses | Search finds eligible brands; Clear search restores results. Confirm empty inventory and failure use distinct states, not “No matches”; retry is visible for failure. No unverified/private channel is listed. |
| H05 | Currently eligible generic brand URL and `/manufacturers/hardy-rifles`; `/manufacturers/cp6-smoke-missing` | Current disclosure/artwork/source labels remain; unavailable brand has scoped recovery to Brands/Watch and no private details. Capture HTTP status and robots behavior: verify 404 for a non-streamed not-found; document any framework streamed-200/noindex behavior explicitly rather than claiming a 404. |
| H06 | Isolated candidate brand page/metadata service failure, then Retry page | Error boundary is reached through the full framework, not just direct component rendering; no error stack shown. Retry makes a new document request with current URL preserved; recovery succeeds once fixture service returns. Check parent-layout/root errors separately; they are outside this boundary. |
| H07 | Hardy `#official-films`, `#class-hardy`, and malformed `#%E0%A4%A`; search displayed film title and filter a section | Stable hero destination always exists. Journey links refer only to visible sections plus contact. Malformed fragment causes no crash. No-match search has Clear filters, which restores films/links. Keyboard jumps reach the section. |
| H08 | Library controlled loading → failure → retry → empty/image-only, plus pending-video fixture | Retry transitions coherently; no-video state says “No published films are available yet” without unusable filters. Photographs remain photographs; preparing videos remain “Coming soon”, not missing or playable. Use fixtures, not production catalogue mutations. |
| H09 | Home/Watch Carbon Hunter and one approved official-library film | Play/pause/seek/mute work; Fullscreen action changes on entry/exit. Keyboard Tab/Shift+Tab stay within visible modal/fullscreen controls; Escape closes and returns focus to original trigger. Repeat focus case and preserve failures. Watch-next behavior remains coherent. Verify real approved Stream separately from the repository MP4. |
| H10 | Homepage/featured Watch existing VTT and official library captions | Home VTT loads and cues can be shown; content owner reviews accuracy. Do not infer library caption support from that result. Real Stream embedded captions and a public library caption contract remain decisions below. |
| H11 | Public brand enquiry consent and form at phone width/200% text | Checked/unchecked consent visibly differs; label/keyboard/touch work; validation is legible. Use intercepted preview submission for success/error states. Actual inbox delivery is a separately authorized Operations test, not part of this read-only smoke. |
| H12 | Creators film artwork, eligible example links; Shooting Sports anchors/credits/planned programming | Creators film opens `/watch`, independent of homepage Watch visibility. Eligible examples resolve, Studio destinations remain under their owner authorization. Sports never implies unannounced broadcasts/dates; photo attribution and portrait/landscape labels preserved. Do not follow mailto links or contact anyone. |
| H13 | Server HTML for `/`, `/watch?channel=hardy-rifles&utm_source=smoke`, `/creators`, `/shooting-sports`, and existing brand canonicals | Exactly one intended absolute canonical; Watch canonical `/watch`, distinct Watch title/description. Preserve root/Worker review noindex; no accidental query canonical or indexing activation. Check rendered head and response headers. |
| H14 | `/sitemap.xml`, `/robots.txt` | Correct XML/text types and canonical `https://tngotv.com` URLs, no duplicates/private/draft routes, only eligible dynamic brands/courses. Robots advertises canonical sitemap and exclusions. Preserve review headers. Do not use robots as proof of authorization. Academy owns course eligibility decisions. |
| H15 | `/tv` public/private-test presentation and existing device flow with the assigned owner | Public shell stays coherent; do not claim learner/device authorization from public fixtures. Real TV remote focus, activation, playback, caption/resize behavior need named physical-device acceptance with Academy/Operations; do not create/approve devices merely for this package. |

## Remaining decisions and owners

| Decision / acceptance gap | Owner | Required disposition |
| --- | --- | --- |
| Integrated candidate, release identity, rollback and hosted smoke sign-off | Central | Integrate full chain while preserving SO work; pass combined verifier and record hosted results on the deployed candidate. This package is not release approval. |
| Optional homepage-section navigation | Central with Public/Operations | Decide behavior of shared Events/header home/logo/footer top links when events/hero sections are disabled; then implement/test the agreed rule. Current hero fix only handles Watch/Explore. |
| Official-library captions | Operations + Central contract; Public UI afterward | Agree approved caption assets/languages and publication/access gates in official-media/playback data; inspect real Stream tracks. Content owner approves transcript accuracy. Do not infer captions from filenames or attach Hardy VTT to other films. |
| Browser/physical-device and focus acceptance | Central acceptance lead + Public; Academy/Operations for device/delivery | Select actual Safari/iOS, Chrome/mobile and TV/remote tests; reproduce/review the CP6-I focus failure instead of dismissing it as a proven flake. |
| Help/policy/support content and contact delivery | Owner/editorial + Operations; Public presentation | Supply/approve policy and support material and confirm intended inbox/channel. Do not fabricate policy text. Real enquiry receipt requires separately authorized delivery evidence. |
| Indexing and launch | Central + owner | Keep root and Worker noindex until an explicit indexing/launch decision. Canonical/sitemap fixes do not activate indexing, real billing or provider features. |
| Academy/account/payment and private imports | Their assigned owners + Central | Retain test-only Stripe, normal user authorization and private import/publication gates. This public package neither accepts nor changes those workflows. |

## Reproduce this reconciliation

From the assigned public repository, these are read-only comparisons:

```sh
git merge-base 0b56c0b 09b8fab
git log --reverse --format='%H %s' 0b56c0b..09b8fab
git cherry 0b56c0b 09b8fab
git diff --name-only da22302 0b56c0b
git diff --name-only da22302 09b8fab
git merge-tree da22302 0b56c0b 09b8fab
```

SHA-256 records are over raw `git show <commit>:<path>` bytes, not Git blob IDs. The JSON includes the commit-specific expected/current hashes so later edits cannot silently inherit old acceptance. No candidate branch was created or modified and no new full test run was claimed.
