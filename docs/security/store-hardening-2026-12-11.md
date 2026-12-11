# Store defensive hardening — 11 December 2026

Review branch: `codex/store-security-hardening`, based on the freshly fetched integration
commit `0bda8c1891841c831b5e96da5ae8fc4fd26fe6e2`. The local remote-tracking ref was stale;
`FETCH_HEAD` and `git ls-remote` agreed on this baseline. No open PRs were returned at start.
Recent merged store work reviewed: #446, #450, #452 and #453. One draft PR targets
`claude/integrate-lanes-20261009`; this proposal is not a release.

## Defensive changes

- Both public store pages serialize structured data through `safeJsonLd`, escaping HTML
  significant characters and Unicode line/paragraph separators. Tests use ordinary retail
  copy and individual characters, without an executable payload.
- Public guest capture is paused unconditionally. Same-origin validation remains; accepted
  origins receive a private/no-store 503 before body parsing, database binding access or
  provider access. The public component collects no contact/address/identity fields and
  offers no replacement purchase path.
- Existing `shop_guest_checkouts` rows remain unchanged. No retention deletion, migration,
  production query or purge is part of this work. Retention policy, deletion operations,
  legal basis and any future collection design remain separate owner/release decisions.
  A stored acknowledgement must not be represented as verified identity.
- Public listing/detail and Studio product reads select explicit columns. Nested imported
  JSON is reconstructed into allowlisted tags, specs, gallery, dimensions and variants;
  unknown keys and nested objects are omitted. Variant option display names are explicitly
  allowlisted (size, color/colour, finish, material, style, caliber). Other option names
  require a reviewed DTO extension. Authorized Studio product economics remain available.
- Studio defaults to Products and requests only its active tab. Bulk order responses omit
  shipping/contact data and payment-provider identifiers. No new order-address or
  fulfilment endpoint is introduced. Credits retain their existing identifier only in the
  owner-authorized Credits tab. Every tab retains owner authorization and no-store.
- Catalogue requests filter before paging. Stable keyset ordering uses featured/ID, or
  price/featured/ID for price sorts; cursors bind to the selected search, collection and
  sort. The existing collab categories/keywords remain. Search and sorting use a GET form
  with Apply, and First/Next links preserve selection; no new anonymous API is opened.
  Unicode search preserves JavaScript case folding with bounded lightweight row batches; sparse matches can require scanning multiple batches. Page size remains 24; Studio page size remains 100. Metadata and product rendering share
  a React request-scoped lookup; no account or Studio response caching is introduced.
- No schema/index migration is included. A catalogue ordering index and measured query
  plans at production-like scale remain a separately coordinated optimization. Concurrent
  catalogue edits can move rows between pages; this is stable ordering, not a snapshot.

## Dependency paths and exposure

`npm explain` and the lockfile establish the following exact paths:

| Path                                                                      | Version after change | Disposition                                      |
| ------------------------------------------------------------------------- | -------------------- | ------------------------------------------------ |
| app analytics → posthog-js 1.438.9 → dompurify                            | 3.5.0 (was 3.4.17)   | Scoped override and integrity-pinned lock update |
| @lumieducation/h5p-server → image-size                                    | 2.2.0                | Existing runtime override, unchanged             |
| vinext → nested image-size                                                | 2.0.2                | Dev/build dependency, separate follow-up         |
| minimatch → brace-expansion                                               | 1.1.14               | Dev dependency, separate follow-up               |
| @typescript-eslint/typescript-estree → nested minimatch → brace-expansion | 5.0.6                | Dev dependency, separate follow-up               |
| webpack / @babel/helper-compilation-targets → browserslist                | 4.28.2               | Dev/build dependency, separate follow-up         |
| @eslint/eslintrc → js-yaml                                                | 4.1.1                | Dev dependency, separate follow-up               |
| @cloudflare/vite-plugin → ws                                              | 8.22.0               | Dev dependency, separate follow-up               |
| miniflare → nested ws                                                     | 8.21.0               | Dev dependency, separate follow-up               |

[GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j)
identifies 3.5.0 as fixed. That version is compatible with PostHog's declared `^3.4.13`.
The installed PostHog product-tour utility calls DOMPurify with additional iframe
attributes, not `SAFE_FOR_TEMPLATES`. The application conditionally imports PostHog;
it does not directly configure that sanitizer option. This establishes a runtime
package path, not demonstrated reachability of the advisory's exact preconditions.
No exploit was constructed or exercised. The lock diff changes only DOMPurify.
The dev advisory paths are inventory for a separately scoped update, not proof of a
publicly reachable store vulnerability.

## Verification and limits

New regressions use disposable SQLite/D1 with actual migrations and ordinary cotton
caps/totes. They cover character-safe JSON-LD, zero body reads/binding accesses/D1 writes
under the pause, nested-field non-disclosure, owner/member/anonymous authorization,
and mixed featured/ordinary catalogue traversal with price ties and filters.
The built-entry-point regression opens the local Worker at 390/1440/1920, follows
catalogue navigation, applies filters, checks product HTML/RSC and JSON-LD, validates
API/XML non-disclosure and verifies Products-only initial Studio fetching.

No external feed is changed or submitted. No provider requests, live vulnerability
probes, production data changes, regulated-goods purchase/ID/transfer/fulfilment tests,
release workflows, Cloudflare configuration or secrets changes are part of this slice.
Live cross-subdomain SSO, production signed-in acceptance, retention execution and
production query timing remain unverified. Release coordination stays with Dot/Claude.

## Final local verification receipt

Node **22.23.4**, using the repository entry point `node scripts/cloud-verify.mjs`:

| Check                                                                       | Result                                |
| --------------------------------------------------------------------------- | ------------------------------------- |
| `TNGO_VERIFY_PART=checks` (type-check, lint, production build)              | Passed                                |
| `TNGO_VERIFY_PART=tests TNGO_TEST_SHARD=1/4`                                | 458 passed                            |
| `TNGO_VERIFY_PART=tests TNGO_TEST_SHARD=2/4`                                | 617 passed                            |
| `TNGO_VERIFY_PART=tests TNGO_TEST_SHARD=3/4`                                | 473 passed                            |
| `TNGO_VERIFY_PART=tests TNGO_TEST_SHARD=4/4`                                | 318 passed                            |
| Total                                                                       | **1,866 passed; 0 failed; 0 skipped** |
| `rendered-pages-check.mjs --only=/shop,/shop/[product],/studio/merchandise` | 6/6 at 390 and 1440                   |
| Same rendered entry point with `--width=1920`                               | 3/3                                   |
| Changed-file formatting and `git diff --check`                              | Passed                                |

The populated-store browser regression also passed all three widths, complete 61-item
traversal, filtered navigation, product HTML/RSC/JSON-LD, owner tab loading, API/XML
non-disclosure and a benign DOMPurify 3.5.0 runtime smoke check. Browser outbound traffic
in this regression is restricted to its disposable local Worker.

The final test runs retain all assertions and timeouts. The visitor Worker uses the
supported `WRANGLER_REGISTRY_PATH` under `.sites-runtime`; the unchanged GPG custody
fixture needed filesystem permission for its hardcoded `/var/tmp` directory. Test
concurrency used the repository's supported one/two-worker settings. No product-code
exception was added for these environment requirements. Production acceptance and
GitHub's subsequent exact-commit CI are separate from this local receipt.
