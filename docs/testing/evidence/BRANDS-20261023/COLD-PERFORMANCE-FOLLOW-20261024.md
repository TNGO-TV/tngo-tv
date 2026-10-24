# Brands review corrections, 24 October

Base: `cde759e3adcdcb7414d50e4382304868ea064490` (PR #35). No workflow,
threshold, backend/auth contract, provider setting or hosted data changes.

## Follow response ordering (BRANDS-06)

The initial GET could overwrite a completed PUT. Responses from a previous
slug could also overwrite state or redirect to that old slug's sign-in return
path. The component now tags displayed state with its endpoint and tracks the
active request scope, committed endpoint, read revision and synchronous write
lock. It aborts obsolete reads and ignores obsolete writes; existing PUT,
DELETE, same-origin credentials, sign-in and Retry behavior remain intact.

Five actual-component hook regressions cover delayed GET/write ordering,
duplicate clicks before rerender, failure/Retry, normal anonymous sign-in,
and old unauthorized responses between a new slug's layout commit and
passive-effect cleanup. Three regressions failed on the original component;
all five pass after correction. Independent review checked these boundaries.

## Cold mobile rendering

The failed exact-head PR Lighthouse job reported opening score 87; the
separate push audit scored 93 on the same source. Neither cancels the failed
PR gate. A local fresh five-page run using the existing audit script and
Lighthouse 12.8.2 reproduced a failed gate: **89 / 87 / 93 / 93 / 94**
(opening / POF / Hardy / Archon / Grayboe).

The opening page's local LHR identifies the existing age-gate heading as LCP,
with 85% of modeled LCP in render delay. Shared CSS is 430,335 uncompressed
bytes / 75,897 transferred; opening TBT was 108.5 ms. This does not establish
that carousel JavaScript alone caused the failure.

The bounded source change isolates layout/paint inside the already
fixed-height, clipped carousel. Policy links, age confirmation, carousel content and behavior,
approved fonts, public media selection and all score thresholds are retained.
An isolated actual-component/stylesheet browser comparison found all 13
measured carousel elements identical before/after at widths 360, 390, 430,
768, 1024, 1440 and 1920. It used repository logos/fonts and made no hosted
request or age-gate interaction; it is geometry evidence, not hosted Figma
acceptance.

An initial candidate also disabled policy-link prefetch inside the age gate.
Its network report still contained the same legal/install prefetches from
other shared links, so that unproven shared-component change was removed.
The age-gate source is unchanged from the base in the final candidate.

That first candidate cold run scored **92 / 86 / 89 / 89 / 81**. Opening
improved, but **the complete performance gate still failed**. Concurrent App
full verification was active on the same five-CPU cloud workspace during that
run. No score is discarded or averaged into a pass; an uncontended final
audit and fresh exact-head GitHub Verify/Lighthouse results remain required.

The local full verification attempt was stopped for the coordinated quiet
performance window. Type-check/lint/build completed, but the test suite was
interrupted and is **not** a full verification pass. No other agent's process
was stopped. Final exact-head full verification remains required.

Detailed local logs and full Lighthouse reports are preserved privately under
`/workspace/command-evidence/brands-cold-*`, with the component geometry proof
in `brands-carousel-containment-proof.json` and delayed-response regressions
in `brands-follow-ordering-red.log` / `brands-follow-ordering-green.log`.
