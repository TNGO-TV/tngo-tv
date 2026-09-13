# CP6-M-PUBLIC — Public page canonical metadata

Started clean at `ac3484e` on `codex/tngo-public-experience`. Second of three checkpoints explicitly authorized in this task. This handoff belongs to its local checkpoint commit. No deployment or production writes.

## Completed

PUB-11: homepage, Watch, Creators and Shooting Sports had no canonical links. Added page-owned canonical metadata; Watch now has its own title and description. Watch filter/tracking variants canonicalize to `/watch`. Existing Creators/Sports copy and root homepage title remain. No changes to global layout, review noindex, Academy metadata or social images.

Four new regression cases exercise actual metadata exports through the installed framework resolver, merge and head renderer. Corrected harness null-export handling before recording baseline. Baseline: 15 pass/4 fail; after: 19 pass/0 fail. Each route emits one canonical URL, its intended title/description and inherited review robots restrictions.

## Validation and handoff

Full `node scripts/cloud-verify.mjs` passed Site identity, type-check, lint, production build and 286 tests (includes CP6-L additions). Evidence/hashes: `evidence/CP6-M-PUBLIC-validation.json`. This is local React/framework serialization, not hosted HTML, crawler or provider acceptance.

Changed files: four public pages, public-page-state tests, route CSV, checkpoint register, evidence JSON and this handoff. No shared API/schema/global layout/navigation/auth, migration, hosting or dependency changes. Central Command owns integration and publication; review restrictions remain deliberately active.

## Next checkpoint

CP6-N-PUBLIC: public brand-page failure/not-found recovery. The installed route scanner currently reports no custom error/not-found boundaries for brand routes. Add narrowly scoped public recovery for unavailable and unknown channels, without changing eligibility/API contracts. Verify route registration, rendered destinations, keyboard retry and responsive presentation; retain existing outage-versus-not-found service evidence. Run focused/full verification, save evidence and a separate commit/handoff, then stop after the three authorized checkpoints.

Existing caption, Stream/physical device, hosted, enquiry-delivery, optional shared navigation and approved policy-content boundaries remain open.
