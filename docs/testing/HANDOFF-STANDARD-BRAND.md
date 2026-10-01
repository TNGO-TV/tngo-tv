# Standard brand channel and setup guide

Owner explicitly requires one brand-channel product with no customised layout option, anticipating 30 incoming brands. This checkpoint replaces the public Hardy design with the same renderer, styles, metadata and verified-data gate used by every other brand.

## Delivered

- A single page structure: banner/identity, shared section navigation, searchable film/photo library, official profiles, contact and disclosures. Logo sizing is shared. Brand identity/content/contact fields vary; layout does not.
- Hardy's established URL delegates to the shared page. Its old film/contact fragment anchors remain compatible, and its material-relationship disclosure is now carried through the common data projection. The custom hero, metadata layout and collection-navigation option are no longer rendered.
- The brand selector accommodates 30 entries without a horizontal strip of 30 tabs. The directory remains searchable.
- Verified-channel SQL binds the configured number of brands rather than four hard-coded placeholders. Verification, active publishing and exact disclosure checks remain intact.
- `/brand-channel-guide`, linked from the public directory and Studio artwork panel: fixed channel structure, seven setup stages, all nine artwork specifications, canvas/safe-area dimensions, formats/limits, template links and launch checklist.
- Guide values come directly from CHANNEL_ARTWORK_SPECS, also used by upload validation. Screen preview targets are 320×800, 390×844, 768×1024 and 1440×900 CSS pixels; fixed asset dimensions are distinguished from responsive screen sizes.

## Verification

Full cloud-verify passed identity, types, lint, production build and 73 test files. Existing 65 lint warnings remain; zero errors. New tests run the actual shared renderer against 30 fixture brands, check recipient-email exclusion, relationship disclosures, unknown-brand denial, dynamic SQL bindings and guide/spec consistency.

Actual page/browser harness passed 20 observations at widths 320, 390, 768 and 1440. All four existing brand identities use the same template; real declared artwork is used. Section links resolve, selected brand is correct, fixture brand 30 is reachable, nine specification rows render and document overflow is absent. Identity/media endpoints are isolated fixtures; no production brand records or private content were created. Screenshots and results: evidence/STANDARD-BRAND/.

Historical Hardy-specific acceptance harnesses describe the retired bespoke layout; use scripts/acceptance/standard-brand-channel.mjs for the current page. Asset/import/security tests remain active. Existing template-specific source assertions were migrated to test delegation to the shared renderer rather than to require the removed design.

## Onboarding boundary

Thirty brands were tested as fixtures, not onboarded. Current public delivery still uses an operator-maintained approved channel registry alongside the existing database verification, Studio invitations, artwork review, media rights and publication workflows. Adding a registered brand no longer needs a page or CSS design, but operator registration/configuration is still required. This is not a new self-service public-profile publisher, and approved Studio artwork is not automatically substituted into the registered public hero. That final approved-profile projection and real invited-account acceptance remain the next onboarding checkpoint. Do not bypass these gates or make private uploads public to demonstrate scale.

Standardising presentation does not establish that differently named media are duplicate bytes. Retain originals and exact review/rights identities; the prior known Archon export groups remain content organisation, not a selectable layout.
