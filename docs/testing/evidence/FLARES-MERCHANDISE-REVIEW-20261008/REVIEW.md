# Independent Flares and merchandise review — 8 October 2026

Reviewed combined source 8af4023 without editing integration or Templates-owned files. source.json records exact Git blob identities; reproduction scripts import the integration fixtures by absolute VPS path and write only to this review checkout. All native transport is synthetic. No production/provider changes.

## Reproduced merchandise defects — corrected candidate independently verified

1. **P2 — Recover the durable preparing claim after a lost local acknowledgement.** lib/server/merchandise-commerce.ts:90–115 sets allowCreate only when the initial INSERT batch returns successfully. If the batch commits but acknowledgement is lost, its catch finds the row yet leaves allowCreate false. The persisted preparing state then takes the lookup-only path forever even though no native create was called. Reproduction: two calls both return preparing with zero native creates. A retry may atomically claim a still-preparing row; only that winner may create. Already outcome_unknown must remain lookup-only.

2. **P2 — Reject non-finite checkout expiry before storing a usable checkout.** lib/server/odoo-merchandise-native.ts:111 checks Date.parse(expiresAt) <= now without checking finiteness. expiresAt='not-a-date' passes, transitions to payment_pending, and the public projection hides the URL because the same NaN never compares greater than now. Reject malformed/noncanonical expiry while retaining checkout_pending/unknown-outcome safety; do not reset to quoted and recreate the provider operation.

3. **P2 — Detect incomplete refund search results before accounting verification.** lib/server/odoo-merchandise-native.ts:31,131 uses search_read limit100 without pagination or a sentinel. With 101 one-cent native refunds and only the first100 currently posted as a $1 native credit, the adapter verifies $1 refunded and misses the final cent. The existing test fixture ignored args.limit, concealing the truncation. Reproduction applies the actual native limit. Fetch complete bounded evidence or hold at the boundary; never mark a truncated subset verified.

The initial diagnostic log contains three expected failing assertions showing actual behavior. The saved reproduction source refines cases2/3 to assert the correct fail-closed behavior (not recreation or invented refund reconciliation). Templates confirmed all three. The subsequent correction was independently verified as described below; the original failing evidence is retained.

## Flares and custody results

The existing public-flares suite passed14/14. Three additional review tests passed against actual migrated Creator release code:

- SQLite UTC, ISO UTC and explicit-offset publication times normalize consistently, and the SQL cursor excludes the exact last row without repetition.
- accepted→unconfirmed original delivery removes the release from the shared feed and signed Creator playback.
- Changing the original upload actor invalidates the pinned custody mapping and removes discovery/playback.

The combined merge uses each source's current reviewed authority, normalizes both timestamp sources, retains null candidates for cursor advancement, bounds scans and fails if either backend source fails. No additional Flares defect was found in these checks. This is not live browser/provider acceptance or a claim about all historical Brand archive policies.

## Correction verification

Independent rerun against the Templates checkout based on 4e9e45b54d014c1aba6cd75568abce7882e8b1d3 passed 3/3 regressions. fixed-source.json records the exact candidate file hashes at verification; these changes were uncommitted when inspected. The author subsequently committed 6507aa88ee31f7c39466c4e7ab6c27bf0079e89a; each of the four reviewed file blobs was then checked against that commit and matched exactly.

- A lost initial INSERT acknowledgement now yields quoted and exactly one native create across repeated preparation. CAS and an exact audited claim token limit recovery to the request that owns the native execution claim; later outcome_unknown retries stay lookup-only.
- A malformed checkout expiry rejects. The native operation remains checkout_pending instead of being retried as a fresh create.
- The 101st native refund is detected by the ordered search sentinel and reconciliation is held. The corrected reproduction excludes sale_order_ids from refund rows so it specifically exercises the refund search rather than overflowing the parent payment search.

The author also added resilience regressions covering concurrent retries, lost claim acknowledgements, rollback when the claim audit is absent, unknown native outcomes, six malformed/noncanonical expiry variants, complete 100-refund histories, overflow at 101/102/200, and duplicate financial identities. This review inspected those cases; it does not count the author's run as a separate independent run.

The three findings are resolved in this corrected candidate, pending integration and combined validation. No production deployment or live native payment acceptance is claimed.

## Baseline checkpoint context

Root reported its baseline 4e9 full suite as 1516 passed, 10 skipped, 0 failed. Its restore-verified receipt is /home/ammosync/.tngo-odoo/backups/next15-commerce-flares-checkpoint-20261008T091613Z/CHECKPOINT-RECEIPT.json with SHA-256 db67b5694a9b98bc4e11df5dcd642378aca06ab517cf45822577627f5a990121. That receipt explicitly withholds release acceptance because of the three merchandise defects. This review preserves that status and supplies separate corrected-candidate evidence; it does not retroactively change the baseline receipt.
