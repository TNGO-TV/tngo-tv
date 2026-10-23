# Command corrections: BRANDS-03 and BRANDS-04

Scope: the existing draft PR #35 on `codex/brands-channels`. Node 22.23.4; no deployment, live records, credentials, services or workflow changes in this correction.

## BRANDS-03 — phone banner fallback

The shared ChannelPage selects media with device-specific `<picture>` sources. Below 768px, only a supplied portrait is eligible; otherwise the authentic logo appears on the existing dark fallback. Desktop/tablet/TV select landscape, or the logo when landscape is absent. A landscape is never requested or preloaded on phones, and a portrait is never requested or preloaded on larger screens. Missing logos leave the neutral surface without invented artwork. Matching device preloads preserve the first-image priority. Unmatched source elements do not participate in the centering layout.

`tests/brand-page.test.mjs` covers all eight combinations of landscape, portrait and logo. `scripts/acceptance/brands-banner-browser.mjs` checks those combinations at 360, 390, 430, 768, 1024, 1440 and 1920 (56 cases): selected URL, actual media requests, geometry, centered fallback and overflow. `banner-regression/viewport-results.json` records every case.

The six screenshots in `banner-regression/` show only the authentic existing POF logo. The other cases use neutral geometry probes in an isolated loopback harness, never published, seeded or presented as brand media, and never captured as public screenshots. These establish responsive behavior, not populated Figma or provider acceptance.

## BRANDS-04 — arbitrary published logos

Every published manufacturer logo URL now carries its approved artwork identity/version. `optimizedBrandLogo` recognizes the supported `/api/v1/brand-artwork/{slug}/{slot}` path for `logo_on_dark`, `logo_on_light` and `compact_mark` without a brand-name allowlist. It emits 96/160/240/480/720px candidates. Existing repository logos retain their prebuilt lossless WebP files.

The same artwork route rechecks current approval, requested version, ownership and retained-byte integrity before transforming. It uses the application's existing Cloudflare Images binding, width-only `scale-down` (no crop), WebP output and browser revalidation. Versions change on replacement; withdrawn/stale requests cannot retrieve derivative bytes through this route. No public proxy or external image URL is accepted.

Provider contract tests cover arbitrary new brands, replacements, all supported logo slots, bounded widths, original-byte integrity, withdrawal, version mismatch and provider failure. The transform provider is mocked in these tests; they do not prove hosted conversion. If the Images binding is absent, the route preserves the already-approved original with its actual MIME type and `no-store`, rather than breaking published logos or falsely labelling original bytes WebP. This original fallback is not counted as responsive optimization. A configured transform error returns 503/no-store.

This reuses the [existing Images binding API](https://developers.cloudflare.com/images/optimization/binding/); it does not add a binding, service, secret or subscription.

## Acceptance still held

Hosted withdrawal, populated Figma comparison, real-media performance and provider acceptance remain held. The prior hosted read failure was not retried or routed around. The local preview has no qualifying published brand media or Mux signing configuration, and no Cloudflare Images/Clerk/PostHog configuration. Native brand marks, landscape/banner stills and portrait Story stills remain unavailable for local verification. Public screenshots demonstrate the authentic-logo/empty-row state only; age-gate Lighthouse results do not demonstrate banner <2s or playback <1s.
