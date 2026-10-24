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
audit was therefore scheduled. Fresh exact-head GitHub Verify/Lighthouse
results remain required.

The local full verification attempt was stopped for the coordinated quiet
performance window. Type-check/lint/build completed, but the test suite was
interrupted and is **not** a full verification pass. No other agent's process
was stopped. Final exact-head full verification remains required.

Detailed local logs and full Lighthouse reports are preserved privately under
`/workspace/command-evidence/brands-cold-*`, with the component geometry proof
in `brands-carousel-containment-proof.json` and delayed-response regressions
in `brands-follow-ordering-red.log` / `brands-follow-ordering-green.log`.

## Controlled comparison after other checks stopped

One baseline/candidate pair used fresh locked installs/builds, Node 22.23.4,
Lighthouse 12.8.2, the same Chromium and unchanged acceptance scripts. All
other agents paused compilation, tests and browsers for the measurements.
One-second process samples immediately before each audit found no relevant
process above 10% CPU. This reduces measured contention; it is not proof of
identical operating-system scheduling.

Baseline source was `cde759e3adcdcb7414d50e4382304868ea064490`; candidate source
was `a2e5b863c1d40c4a37431290c089326f9025aa3f`. Audit fetches ran from 17:53:03
through 17:54:58 UTC. Each run used a fresh disposable local Worker/D1, the
existing POF startup readiness request, the original page order and fresh
browser per page. The existing age gate remained visible throughout.

| Page | Baseline score | Candidate score | Baseline LCP (ms) | Candidate LCP (ms) |
| --- | ---: | ---: | ---: | ---: |
| /brands | 93 | 93 | 2749 | 2740 |
| /brands/pof-usa | 92 | 93 | 3037 | 2807 |
| /brands/hardy-rifles | 93 | 93 | 2826 | 2807 |
| /brands/archon-firearms | 93 | 93 | 2749 | 2740 |
| /brands/grayboe-rifle-stocks | 93 | 93 | 2808 | 2811 |

All ten measurements had CLS 0 and no Lighthouse warnings. Both complete
local score gates passed. The opening score was unchanged at 93; this pair
**does not establish that containment caused the previous CI failure or
that the failure cannot recur**. Earlier failures remain recorded above.
The source change is a bounded rendering isolation improvement with verified
visual equivalence, not a claim of solving the integration-wide CSS cost.

Independent raster comparison additionally found identical before/after PNG
hashes at 390, 1440 and 1920, with matching bounding boxes and 3D matrices.
The reviewer checked the centre tile, angled side tiles, arrows and progress
line. The final source leaves `app/age-gate.tsx` unchanged from the base.

Full LHRs and audit logs remain in `/workspace/command-evidence/brands-quiet-`
`baseline/` and `brands-quiet-candidate/`, with CPU samples beside them.
Fresh final-candidate GitHub full Verify and Lighthouse are still required.
Hosted populated Figma checks, real-media/provider journeys and release
acceptance are not established by these local logo-fallback measurements.
No remote push, merge, deployment or production action was performed here.
