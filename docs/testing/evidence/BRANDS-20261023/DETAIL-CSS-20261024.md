# Brand detail CSS correction — 24 October

## Problem and source correction

At source `1600af6b30d120d38c1edc461f37a3b41aaa8713`, the fresh push
Lighthouse job `120957467910` failed on Hardy with score **89**, LCP
3,124 ms and CLS 0. Its five scores were 96 / 92 / 89 / 93 / 91. The
separate PR job scored 95 / 93 / 92 / 93 / 90; it does not cancel the
failed push gate. Both audited the independently confirmed same source tree.
The opening-page CSS correction remained effective; the failure moved to a
detail page that still loaded the shared index stylesheet.

The existing full local Hardy report shows that index CSS costs 335,682 raw
bytes / 58,450 transferred bytes and is 99.29% unused on the audited first
viewport. The local modeled LCP saving was 310 ms. This is local diagnostic
evidence, not an invented detailed report for the remote failed job.

The detail path is Brands route alias → BrandPage → shared ChannelPage.
ChannelPage's CSS resource was still assigned to the universal RSC chunk.
Source `258de3c26fda14eb5f0d1b961ff6997febf33750` adds one supported RSC
chunk group for that existing component and one compiled-resource regression.
The emitted channel stylesheet (6,677 bytes) is byte-for-byte an intact
substring of the previous index stylesheet, excluding the final newline.
No component, selector, media layout, age-gate, authorization, provider,
workflow or audit code changed.

All four `/brands/[slug]` HTML/Flight resource sets, including style preloads,
now total **102,398 raw bytes** instead of **431,403**. The unrelated index
stylesheet is absent. Opening resources remain at 95,721 bytes. Legacy
manufacturer and other portfolio routes retain all their required styles.

## Validation

- Fresh production build and targeted lint passed.
- Four compiled-resource regressions pass. The new detail regression first
  failed on the previous build because unrelated Social styles were loaded.
  Required channel, banner, identity, lazy-player and recovery styles remain;
  all advertised client/server CSS resources resolve.
- Forty-two actual browser cases across fourteen routes at 390, 1440 and
  1920 have identical before/after viewport PNG hashes, computed styles,
  element geometry and age-gate states. This includes all four brand detail
  pages, legacy Hardy, Home, Watch, Academy, Social, Studio, sign-in and both
  Brands/manufacturer 404 recovery paths. Normal 200 and recovery 404 statuses
  are unchanged; no JavaScript page errors occurred.
- Three actual Hardy → legal policy → Back journeys pass. The gate remains
  modal on return; no age confirmation was accepted or state bypass used.
- Independent review confirms the resource graph and intact stylesheet.
  Final network audit and exact source binding are recorded below.

Private raw evidence is retained under `/workspace/command-evidence/` in
`brands-detail-before-css/`, `brands-detail-before-browser/`,
`brands-detail-final-resources/`, `brands-detail-final-browser/`,
`brands-detail-final-comparison.json`, `brands-detail-navigation/` and the
`brands-detail-*` build, regression, lint and audit logs.

## Final audit and status

The unchanged repository five-page cold audit completed once for the final
correction with **94 / 95 / 95 / 95 / 95**, CLS 0 and no warnings. The
actual Hardy network report confirms **102,398 raw / 22,829 transferred CSS
bytes**, versus **431,403 / 79,196** in the previous local report. No index
stylesheet request remains, including preloads. Hardy FCP was 2,142 ms,
LCP 2,606 ms and TBT 17 ms. The raw resource reduction is established; these
local scores do not guarantee scores on a different runner. The under-two-second
LCP target remains **unmet**: Hardy measured 2,606 ms. The visible age-gate
heading is the measured LCP here; populated banner performance is also still
unverified. A score above 90 does not satisfy those separate targets.

Node 22.23.4, Lighthouse 12.8.2, the existing browser/tooling, page order,
startup readiness request and visible age gate were unchanged. The audit
used a fresh disposable local Worker/D1 with repository logos, no published
media and no provider configuration. Other local heavy work was paused, and
a pre-audit process sample found no relevant process above 10% CPU. The
measurement window was released immediately afterward.

`DETAIL-CSS-20261024.json` contains the before/after resources, five-page
results and 42-case browser comparison summary. This is source/local
validation only. Independent exact-source review and fresh exact-head
GitHub full Verify and Lighthouse remain required before integration. No
local full-suite rerun was performed merely for status. No remote push,
merge, deployment, real payment, age acceptance or production action occurred
in this correction. Populated Figma/provider/device acceptance remains
separate from these logo-fallback checks.
