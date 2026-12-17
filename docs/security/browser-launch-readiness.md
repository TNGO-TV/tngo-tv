# Browser and launch review

Verify explicitly runs the existing offline T4–T9 journeys, with disposable D1 and local provider substitutes. The rendered-page matrix adds 1920 pixels. A separate Chromium/Firefox/WebKit matrix checks phone, desktop and TV widths, keyboard skip navigation, browser errors, horizontal overflow and axe WCAG 2.1 AA on Home, Watch, Brands, Academy, News, Shop and Enquire. Automated checks do not replace manual screen-reader testing or assert conformance for every interactive state.

The first phone axe pass found six low-contrast homepage labels. Their existing component styles were corrected; no axe rule was disabled. New loading components share their own prefixed stylesheet and disable animation with reduced-motion preference. Enquiry fields use the shared field-validation helper to connect native validation messages and error IDs.

Anonymous Web Vitals start only when the analytics config exposes a valid project key. Public browsing sends Web Vitals rather than replay/autocapture events, uses in-memory identity, never creates person profiles, disables IP collection, removes URL query/fragment data and drops DOM target/attribution properties. Existing capture redaction still applies. No analytics key or live configuration was changed.

`TNGO_PUBLIC_INDEXING_ENABLED=false` is the default. Only exact `true` enables canonical public destinations. The Worker still marks account, Studio, private Academy, checkout and API paths noindex. The layout uses the same switch for runtime robots metadata. Review crawlability and legal approval before the owner flips it; this code change does not flip it. Existing caches must expire or be invalidated as part of the separately authorized release so earlier robots metadata is not retained.

The manual k6 entry point and its limits are documented in `scripts/load/README.md`. It accepts loopback only, disables redirects and does not claim an authenticated paid-order capacity test. No load ran against production.

PR #483 owns the release-trigger migration; this slice does not change that trigger or deploy. Merge the new browser dependencies into the Verify final success gate alongside the security slice, and retain all existing test shards.
