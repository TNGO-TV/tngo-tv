# Brands review corrections, 24 October

Latest follow-up: [brand detail CSS correction](DETAIL-CSS-20261024.md)
records the subsequent Hardy CI failure and its bounded source correction.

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

## Follow-up after fresh PR performance failure

The fresh PR audit at `15af0e8e` still failed: opening **89**, then
93 / 92 / 92 / 92. Its separate push audit passed 94 / 93 / 92 / 95 / 92.
Independent review confirmed identical tracked trees for the PR synthetic
merge and push head. The failed PR remains a failure; it was not rerun or
averaged away. The containment change alone did not resolve the performance
requirement.

The complete local network/LHR evidence identified a concrete resource cost:
all route styles were assigned to the same RSC output chunk. `/brands`
received a roughly 430 KB stylesheet, including unrelated Academy, Studio
and Social styles. Its measured transfer was about 76 KB; the local LHR
estimated 390 ms LCP savings from unused CSS. Tailwind utilities accounted
for only about 3.5 KB, so a scanning adjustment did not address this cost.

The correction uses the installed Vite/Rolldown RSC `codeSplitting.groups`
option to preserve three existing module boundaries: the root layout,
Brands layout and shared brand not-found component. No CSS selectors,
content, request authorization, provider settings or workflow rules change.
Vite continues to generate the resource manifest and normal style links.

The first two-boundary experiment reduced *applied* CSS but a network audit
found the large index stylesheet still preloaded through React's rendered
not-found fallback. That audit scored **92 / 93 / 91 / 92 / 92**. It was not
accepted as the cost reduction. The third boundary retains the fallback's
1,020-byte recovery stylesheet without the unrelated index preload. The
compiled-resource regression now explicitly includes that fallback.

Final source: `568019621e9c6efab9433750b582f1f2cec8e399`. Actual HTML and Flight
references for `/brands`, including both stylesheets and style preloads,
now total **95,721 raw bytes**, down from **431,355** in the original build.
The index stylesheet is absent from this page's HTML/Flight. Other route
styles remain emitted and referenced where required; detail pages still
load their existing larger style set.

Validation before the final audit:

- Fresh production build and targeted lint passed. Three compiled-resource
  tests pass: the gate/carousel/recovery styles remain, unrelated route CSS
  is excluded, other route CSS remains available, and every advertised
  client/server CSS asset resolves. The original build fails the unrelated
  CSS regression (one red, two green).
- Thirty actual browser cases (ten routes at 390/1440/1920) have identical
  before/after viewport PNG hashes and all measured computed styles and
  element geometry. This covers Brands opening/detail, Home, Watch, Academy,
  Social, Studio, sign-in and unknown Brands/manufacturer recovery routes.
  Normal responses remain 200 and both unknown routes remain 404; all cases
  have zero page JavaScript errors.
- Three actual policy-link navigation/back journeys pass. The age gate
  remains open/modal after return and was never accepted or bypassed.
- Independent inert-DOM review separately checked styles/geometry; the
  only visual-property difference was a rotating Watch spinner sampled at
  different times. Six unused inherited tokens disappeared on `/brands`
  without changing rendered properties or any Brands token consumers.
- These local comparisons use existing logo fallback and unavailable-provider
  states. They do not certify authenticated Studio, populated media or
  hosted provider journeys.

Evidence is retained privately in `brands-css-final-resources/`,
`brands-css-final-browser/`, `brands-css-final-comparison.json`,
`brands-css-final-navigation/`, `brands-css-static-review.json` and the
`brands-css-final-*` logs under `/workspace/command-evidence`.

Final unchanged-methodology quiet audit completed successfully: **93 / 92 /
92 / 92 / 93**, with CLS 0 and no warnings on all five pages. The network
report confirms **20,745 transferred CSS bytes / 95,721 raw bytes** on
`/brands`, with no index stylesheet request. This is roughly a 73% CSS
transfer reduction from the earlier quiet candidate. Opening FCP was
2,142 ms and TBT 8 ms; LCP was 2,907 ms. LCP did **not** improve relative to
the earlier quiet candidate, so this is a demonstrated resource reduction,
not a claim of guaranteed performance scores. No audit was repeated solely
to obtain a passing result; each follow-up evaluated a substantive change.

`COLD-CSS-20261024.json` records the network resources, metrics, five page
results and thirty browser comparisons. The final audit used the same Node,
Lighthouse, Chromium, page order, startup readiness request and visible age
gate as previous runs. A coordinated quiet window and pre-audit process
sample found no competing relevant process above 10% CPU. All agent work was
released afterward.

Status: source and bounded local checks are complete; independent review and
fresh exact-head GitHub full Verify/Lighthouse must pass before integration.
The interrupted earlier local full suite remains incomplete. No new local
full suite, remote push, merge, deployment or production action was performed
for this follow-up.
