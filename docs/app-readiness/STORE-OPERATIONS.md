# Draft store and operations package

Prepared14 September2026 using current official sources below. Draft only: no store account/settings change, signing credential, store upload or submission. The fixture app is not suitable for store submission. This package supplies engineering inputs, not an eligibility or legal opinion.

## Identifiers and build custody

Preview bundle/package: `com.tngotv.viewer.preview`; scheme `tngo-preview`. Proposed production identifiers `com.tngotv.viewer` and `tngo`; owner must confirm legal publisher, domain control and identifier availability before reservation. Preview name `TNGO Preview`; draft release name `TNGO TV`; subtitle `Independent reporting and learning` (final length/localizations to be checked). Education/Entertainment category candidates, owner choice pending.

`mobile/eas.json` has development and internal-preview profiles only, no submit or production profile. iOS preview is simulator-only; a physical internal profile needs authorized team provisioning. CI plan: clean Linux/macOS checkout at commit → `npm ci` inside mobile using lock → typecheck, tests, `expo install --check` → Hermes exports → isolated prebuild → Android release assemble/bundle or macOS archive with authorized signing → record checksums, SDK/OS versions, lock hashes and sanitized logs. Keep symbols/source maps in restricted artifact storage; never bundle credentials. Freeze a compatible Expo/Xcode/Android image and record its exact resolved name at the first signed build. [Expo infrastructure](https://docs.expo.dev/build-reference/infrastructure/).

Signing owner holds Apple team access/distribution cert/profiles/App Store Connect API key and Play app-signing/upload-key custody. CI uses least-privilege encrypted secrets, protected manual release approval, rotation/recovery contacts, artifact retention and access logs. No keys in repo or `.env` public variables. Central owns promotion and rollback. Remove dev-client inspector/overlay capability from eventual store build; inspect final merged Android manifest and iOS privacy manifests after native compilation. Source project generation alone cannot certify a merged binary. Camera, microphone, storage and vibration permissions are explicitly blocked; no app need for contacts/location/notifications/tracking. Android development overlay can remain for dev-client only.

## Journey audit — source, not just description

| Journey inspected | Finding | Native disposition / exit evidence |
| --- | --- | --- |
| Brands → `/manufacturers/[slug]` → Contact brand; Hardy film library → Contact Hardy | `brand-contact-form.tsx` POSTs free-text enquiries and recipient route to `/api/v1/channels/{slug}/contact-enquiries`. Could facilitate sales despite no checkout. | Not in native routes. Before inclusion audit recipient purpose, form wording, fulfilment and downstream response, including firearm/ammunition/accessory enquiries. |
| Channel social links and brand links | `app/brand-studio/page.tsx` edits reviewed social profile URLs; published profiles can lead to dealers/off-platform commerce. | No generic external URL renderer in native. Central must supply exact allowlisted destinations and check redirects/linked pages. |
| Watch / official channel films / Academy | Rights and publication review exist; titles/descriptions alone cannot establish safe content. | Review each nominated film, captions, thumbnail and full lesson; record asset revision/hash, reviewer, date, rights, weapon use/manufacture/sales flags and disposition. Fixture clip is not that review. |
| Creators → pitch / Studio upload → review/publication | Contributor-generated material persists even if native has no upload UI. General reporting/appeals/blocking remain unfinished per Studios handoff. | Treat UGC applicability as an open gate. No real creator feed until moderation/report/block/contact coverage is resolved. |
| Academy paid access / web Stripe / external links | Existing test-only web purchase/entitlement system. | No native purchase/checkout/dealer link. Owner must select commerce policy and territorial implementation; fixture choice does not select business policy. |

Apple flags weapon purchase facilitation/reckless content, requires applicable UGC filtering/reporting/blocking/contact, adequate utility, and applicable equivalent private-login support. Reader eligibility and external purchase allowances depend on app behavior/storefront; Academy is not assumed eligible. [Apple guidelines §§1.1.3,1.2,3.1,4.2,4.8](https://developer.apple.com/app-store/review/guidelines/).

Google prohibits firearm/ammunition and specified accessory sales facilitation and weapons manufacture instructions; audit actual enquiry and link destinations. [Google inappropriate content](https://support.google.com/googleplay/android-developer/answer/9878810?hl=en). Consumption-only access and in-app digital sales need different implementation; external purchase routing must follow applicable current programs/territories, not a universal web-Stripe shortcut. [Google payments](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en).

## Commerce decision map

| Owner choice | Work before release |
| --- | --- |
| Consumption-only access to existing grants | Approved sign-in/access/library; no purchase prompts until region-specific rules reviewed; restore entitlement from server. Confirm Academy/reader classification separately. |
| Native digital purchase | Store products, receipts/server notifications, idempotent entitlement transitions, restore/refund/dispute/revocation and sandbox lifecycle; territory-specific allowed options. Do not reuse web return-page success as payment proof. |
| External purchase links/program | Record storefront, program enrollment/entitlement, disclosures, permitted link destinations and fees/reporting; require explicit owner policy and review. |

## Data inventory and deletion map

Inventory of direct resolved SDK versions is generated in `evidence/native-inventory.json`; complete transitive lock in `mobile/package-lock.json`. Recheck native linked SDKs/privacy manifests after actual compilation.

| Data / component | Current fixture | Integrated release requirement |
| --- | --- | --- |
| React Native, Expo, native navigation | On-device routes/display; no app analytics configured | Audit OS diagnostics/dev-client removal and dependency behavior in final build. |
| expo-video | Bundled system test, memory player, caching false | Approved provider URLs and requests expose IP/device/network metadata; signed URLs memory-only; review provider retention, captions and access revocation. |
| expo-network | Local connectivity status | No location permission or network inventory upload required. |
| Clerk + secure-store, auth-session, web-browser | Installed/prepared, provider not mounted | Identity/email/userID, auth sessions and provider security metadata; SDK token cache in device keychain/keystore. Disclose purpose, processor/regions/retention; test sign-out, revoke and reinstall semantics. |
| Library / progress | Synthetic, memory only; discarded on account change | User-linked enrollment/progress in D1, entitlement/order/audit relations and provider logs; deletion orchestration must cover these. |
| Billing / push / ads | No payment, push or advertising integration | Do not list as active collection. Any future SDK changes require new inventory. |

Draft deletion workflow: authenticated in-app Account → Delete account → identity verification and consequences/retention notice → idempotent request receipt/status. Outside-app accessible request page is also required for applicable Google account-creation apps. Worker orchestrates session/device/grant revocation, Clerk identity deletion, D1 personal-data erasure/anonymization, processor requests and retained audit exceptions; operator verifies completion and backup expiry. Account deletion is not implemented in the mobile fixture or implied by sign-out. Retention periods and legal holds must be supplied, not invented. Apple requires in-app initiation where accounts can be created; see [Apple deletion](https://developer.apple.com/support/offering-account-deletion-in-your-app/). Google distinguishes deletion from deactivation and includes outside-app request access; see [Google deletion](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en).

Store privacy declarations must reflect SDK and server collection, purpose, linkage, sharing and retention in the released binary. Do not answer “no collection” from the fixture alone. [Apple privacy details](https://developer.apple.com/app-store/app-privacy-details/), [Google Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en), [Google User Data](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en).

## Listing/review material and exact missing inputs

Draft description for later approved integrated app: “Independent reporting and educational viewing from TNGO TV. Browse approved films and access the courses available to your account.” Do not use this to conceal firearm-related material or imply fixtures are the live catalogue. Screenshots must come from actual reviewed native builds at required device sizes, with cleared names/images, working captions and no customer details.

- Publisher: legal entity, Apple/Google account IDs/type/creation date, team roles, authorized signing custodian, recovery contact and approved CI service/image/budget.
- Product: final identifiers/name, initial route/purchase model, targeted USA storefronts versus other explicitly selected territories, content licenses per territory, supported OS/device range. No worldwide default release.
- Ages: intended audience and final full catalogue review; source website18+ gate does not establish store rating. Owner completes Apple questionnaire and Google IARC/target-audience answers for weapon/violence, interaction, UGC and purchasing using actual content. Do not select Kids category by default.
- Content: nominated rights-cleared clip/course, embedded caption tracks/language rights, reviewed asset revisions, approved stills/icons and store screenshots.
- Privacy: public privacy/terms/support/deletion URLs and approved copy; identity/application/payment/provider retention periods, backup expiry, legal holds and deletion executor/SLA. Current proposed URLs are not asserted live.
- Operator: monitored support email/phone, report intake, moderation/blocking/appeal policy and on-call/escalation/incident owners; restore destination/key custodian/RPO/RTO/alert delivery carry forward from Studios.
- Review: two controlled learner accounts, scoped reviewer credentials via store-private channel, no owner privileges, stable nominated content/backend, reviewer notes describing access/deletion/captions, territorial behavior and any non-obvious restrictions. Never submit fixtures as a fully working service.

Release checklist: binary built/signed → physical matrix → auth/entitlements/deletion/UGC and content review → accurate SDK privacy and age/territory forms → owner commerce decision → support/review access → Central approval. Every step remains a gate until its own evidence exists.

## Dependency review disposition

The final npm audit report is retained in evidence. It reports29 moderate dependency findings, no high/critical findings; these are dependency paths, not29 separate root vulnerabilities. Root advisories concern malformed URI decoding, nested JSON filtering and UUID buffer bounds. Some paths offer compatible fixes; others have no automated fix. No force-upgrade or peer-check bypass was used. Before signed release, Central reviews actual native bundle/link reachability, upgrades compatible paths with a clean install and repeats security checks, or records a bounded accepted risk. A fixture export does not close this gate.
