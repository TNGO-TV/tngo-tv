# Figma page map

Route inventory from current source and connected Figma reads. Frame presence does not assert approval or visual acceptance. Dynamic routes also need concrete authorized record URLs.

Figma page names come from `frame-inventory.json` and `remaining-page-inventory.json`. “Unmapped” records a missing association, not permission to substitute an older or unapproved frame. Sections describe inspected source; they are not a visual acceptance claim. Redirects and the intentional private-profile 404 are recorded explicitly so cleanup preserves access boundaries.

| Route | Source | Figma page | Frames 390 / 1440 / 1920 | Approval reference | Sections in order |
|---|---|---|---|---|---|
| `/` | `app/page.tsx` | 01 Homepage | 78:560 / 77:457 / 75:4246 | docs/handoff/owner-orders-2026-10-27.md: Homepage frame IDs | Hero → Who TNGO is → Channels → How it works → Flares + app → News → Sporting calendar → Opportunities → Academy → Join → Footer |
| `/academy` | `app/academy/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/academy/advanced-skills` | `app/academy/advanced-skills/page.tsx` | Unmapped | 155:22563 / 155:6625 / 155:27731 | Unverified | Pending inspection |
| `/academy/certificates/[certificateId]` | `app/academy/certificates/[certificateId]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/academy/courses/[slug]` | `app/academy/courses/[slug]/page.tsx` | Unmapped | 184:13592 / 132:3930 / 153:14378 | Owner-approved listed frame(s): 132:3930; conforming new Academy frames approved as drawn; visual acceptance OPEN | Pending inspection |
| `/academy/courses/[slug]/preview/[lessonId]` | `app/academy/courses/[slug]/preview/[lessonId]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/academy/firearms-101` | `app/academy/firearms-101/page.tsx` | Unmapped | 155:21427 / 155:5405 / 155:26187 | Unverified | Pending inspection |
| `/academy/gunsmith` | `app/academy/gunsmith/page.tsx` | Unmapped | 155:21995 / 155:6015 / 155:26959 | Unverified | Pending inspection |
| `/academy/learn/[courseId]` | `app/academy/learn/[courseId]/page.tsx` | Unmapped | 134:4337 / 134:4179 / 156:10277 | Owner-approved listed frame(s): 134:4337, 134:4179; conforming new Academy frames approved as drawn; visual acceptance OPEN | Pending inspection |
| `/academy/library` | `app/academy/library/page.tsx` | Unmapped | 182:13083 / 182:12831 / 182:13350 | Unverified | Pending inspection |
| `/academy/purchase/[courseId]` | `app/academy/purchase/[courseId]/page.tsx` | Unmapped | 183:13073 / 183:12799 / 183:13377 | Owner-approved listed frame(s): 183:12799; conforming new Academy frames approved as drawn; visual acceptance OPEN | Pending inspection |
| `/academy/skills-and-training` | `app/academy/skills-and-training/page.tsx` | Unmapped | 155:21711 / 155:5710 / 155:26573 | Unverified | Pending inspection |
| `/academy/sport-shooting` | `app/academy/sport-shooting/page.tsx` | Unmapped | 155:22279 / 155:6320 / 155:27345 | Unverified | Pending inspection |
| `/academy/teach` | `app/academy/teach/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/academy/teach/onboarding` | `app/academy/teach/onboarding/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/academy/teach/onboarding/[step]` | `app/academy/teach/onboarding/[step]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/academy/upcoming/[slug]` | `app/academy/upcoming/[slug]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/account` | `app/account/page.tsx` | 07 Shop & Account | 193:650 / 82:13878 / 82:14020 | Unverified | AccountScreen: account mode |
| `/account/advertising` | `app/account/advertising/page.tsx` | 07 Shop & Account | 229:1753 / 229:1823 / 229:1877 | Unverified | Pending inspection |
| `/account/billing` | `app/account/billing/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Authentication → Site header → Account back link → Billing history heading → Course orders (or empty/error status) → Creator subscription panel |
| `/account/bookings` | `app/account/bookings/page.tsx` | 07 Shop & Account | 229:1575 / 229:1645 / 229:1699 | Unverified | Pending inspection |
| `/account/community` | `app/account/community/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Site header → Account back link → Community heading → Community profile form → Community verification panel |
| `/account/invoices` | `app/account/invoices/page.tsx` | 07 Shop & Account | 229:1931 / 229:2001 / 229:2055 | Unverified | Pending inspection |
| `/account/orders` | `app/account/orders/page.tsx` | 07 Shop & Account | 229:2916 / 229:2917 / 229:2918 | FOR OWNER APPROVAL; no owner approval evidence recorded | Foundations header → Orders heading → Shop / Cart / Orders tabs → Order rows (three placeholders when empty) → Shop → More when paginated → Phone primary navigation |
| `/account/settings` | `app/account/settings/page.tsx` | 07 Shop & Account | 193:873 / 193:769 / 193:977 | Unverified | Invitation shell → Settings heading → Settings panel or account-unavailable status |
| `/account/templates` | `app/account/templates/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Authentication → Site header → Account back link → Workspace heading → Template navigation → Template workspace cards → Private profile footer link |
| `/activate` | `app/activate/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/advertise` | `app/advertise/page.tsx` | FOR OWNER APPROVAL | 228:339 / 228:352 / 228:368 | FOR OWNER APPROVAL; no owner approval evidence recorded | Age boundary → Site header → Advertising enquiry heading → Enquiry guidance → Advertising enquiry form → Home / enquiry / creator links |
| `/brand-access` | `app/brand-access/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/brand-channel-guide` | `app/brand-channel-guide/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/brand-studio` | `app/brand-studio/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/brands` | `app/brands/page.tsx` | 02 Brand pages | 54:53 / 54:2 / 54:99 | Owner lists 54:53; device sibling approval not inferred | Site header → Curved carousel · 4 signed brands → Brands list → Brand list logo · LOGO · 3:1 · 1800×600 → Brand list logo · LOGO · 3:1 · 1800×600 → Brand list logo · LOGO · 3:1 · 1800×600 → Brand list logo · LOGO · 3:1 · 1800×600 |
| `/brands/[slug]` | `app/brands/[slug]/page.tsx` | 02 Brand pages | 55:306 / 55:14 / 55:554 | Owner lists 55:306; device sibling approval not inferred | Site header → Channel banner → Channel identity → Channel content → Footer |
| `/brands/[slug]/library` | `app/brands/[slug]/library/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/business-studio` | `app/business-studio/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Authenticate → Authorize business channel → Redirect to /brand-studio?channel=<authorized slug>#content; otherwise 404 |
| `/businesses/[slug]` | `app/businesses/[slug]/page.tsx` | 02 Brand pages | 55:492 / 55:233 / 55:773 | Unverified; shared template instance is not approval | Site header → Channel banner → Channel content → Footer |
| `/calendar` | `app/calendar/page.tsx` | 05 News | 100:19060 / 100:18788 / 100:19239 | Unverified | Editorial header → Sporting calendar (month selector and full list) → Editorial footer → TV navigation |
| `/calendar/[id]` | `app/calendar/[id]/page.tsx` | 05 News | 100:19156 / 100:18952 / 100:19403 | Unverified | Header / Desktop → Event detail → Related events → Footer |
| `/channel-access` | `app/channel-access/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/channel-studio` | `app/channel-studio/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/channel-studio/settlements` | `app/channel-studio/settlements/page.tsx` | 09 Studios | 242:1629 / 242:1701 / 242:1757 | Unverified | Header / Desktop → Content |
| `/course-studio` | `app/course-studio/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/course-studio/bookings` | `app/course-studio/bookings/page.tsx` | Unmapped | 229:2110 / 229:2195 / 229:2264 | Unverified | Header / Desktop → Content |
| `/creator-studio` | `app/creator-studio/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Authenticate → Authorize creator channel → Redirect to /brand-studio?channel=<authorized slug>#content; otherwise 404 |
| `/creators` | `app/creators/page.tsx` | 04 Creator | 191:587 / 191:159 / 191:1038 | Unverified | Age boundary → Site header → Placeholder hero → Create heading / Get started → Your channel / Creator Studio / Payouts → Films / Stories / Flares → Phone bottom navigation |
| `/creators/[slug]` | `app/creators/[slug]/page.tsx` | 02 Brand pages | 55:430 / 55:160 / 55:700 | Owner lists 55:160; device sibling approval not inferred | Site header → Channel banner → Channel content → Footer |
| `/creators/example` | `app/creators/example/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Redirect to /creators (legacy placeholder alias) |
| `/creators/onboarding` | `app/creators/onboarding/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/creators/sign-up` | `app/creators/sign-up/page.tsx` | 04 Creator | 191:684 / 191:242 / 191:1121 | Unverified | Pending inspection |
| `/enquire` | `app/enquire/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/install` | `app/install/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Home link → Install heading → Install controls → iPhone and iPad instructions → Android instructions → Desktop instructions → Offline and updates |
| `/instructors/[slug]` | `app/instructors/[slug]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/instructors/book` | `app/instructors/book/page.tsx` | 07 Shop & Account | 229:1397 / 229:1467 / 229:1521 | Unverified | Pending inspection |
| `/invite` | `app/invite/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/invite/accept` | `app/invite/accept/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/legal` | `app/legal/page.tsx` | FOR OWNER APPROVAL | 228:159 / 228:175 / 228:191 | FOR OWNER APPROVAL; no owner approval evidence recorded | Policies heading → Policy links |
| `/legal/[policy]` | `app/legal/[policy]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/manufacturers` | `app/manufacturers/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Redirect to /brands (compatibility alias) |
| `/manufacturers/[slug]` | `app/manufacturers/[slug]/page.tsx` | 02 Brand pages | 55:306 / 55:14 / 55:554 | Owner lists 55:306; device sibling approval not inferred | Site header → Channel banner → Channel identity → Channel content → Footer |
| `/manufacturers/[slug]/library` | `app/manufacturers/[slug]/library/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/manufacturers/hardy-rifles` | `app/manufacturers/hardy-rifles/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/news` | `app/news/page.tsx` | 05 News | 50:146 / 50:97 / 75:4779 | Unverified; reference presence is not owner approval | News section tabs → News index sections → Sporting calendar → Editorial footer |
| `/news/[slug]` | `app/news/[slug]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/search` | `app/search/page.tsx` | FOR OWNER APPROVAL | 228:225 / 228:233 / 228:241 | FOR OWNER APPROVAL; no owner approval evidence recorded | Foundations site header → Age boundary → Search application → TV focus navigation |
| `/shooting-sports` | `app/shooting-sports/page.tsx` | FOR OWNER APPROVAL | 228:384 / 228:397 / 228:413 | FOR OWNER APPROVAL; no owner approval evidence recorded | Age boundary → Site header → Sports photo hero → Section navigation → Programming → Competitors / clubs / organisers → Brand partners → Watch / Academy links |
| `/shop` | `app/shop/page.tsx` | 07 Shop & Account | 229:2901 / 229:2902 / 229:2903 | FOR OWNER APPROVAL; no owner approval evidence recorded | Foundations header → Shop heading → Shop / Cart / Orders tabs → Product grid (minimum four slots) → More when paginated → Phone primary navigation |
| `/shop/[product]` | `app/shop/[product]/page.tsx` | 07 Shop & Account | 229:2904 / 229:2905 / 229:2906 | FOR OWNER APPROVAL; no owner approval evidence recorded | Foundations header → Product title → Shop / Cart / Orders tabs → Product media / title / price → Add to cart → Phone primary navigation |
| `/shop/cart` | `app/shop/cart/page.tsx` | 07 Shop & Account | 229:2907 / 229:2908 / 229:2909 | FOR OWNER APPROVAL; no owner approval evidence recorded | Foundations header → Cart heading → Shop / Cart / Orders tabs → Cart rows (three placeholders when empty) → Total → Checkout → Phone primary navigation |
| `/shop/orders` | `app/shop/orders/page.tsx` | 07 Shop & Account | 229:2910 / 229:2911 / 229:2912 | FOR OWNER APPROVAL; no owner approval evidence recorded | Foundations header → Orders heading → Shop / Cart / Orders tabs → Order rows (three placeholders when empty) → Shop → More when paginated → Phone primary navigation |
| `/shop/orders/[orderId]` | `app/shop/orders/[orderId]/page.tsx` | 07 Shop & Account | 229:2913 / 229:2914 / 229:2915 | FOR OWNER APPROVAL; no owner approval evidence recorded | Foundations header → Order heading → Shop / Cart / Orders tabs → Order item rows (three placeholders when empty) → Status / Total / Refunded → Checkout or Shop → Phone primary navigation |
| `/sign-in` | `app/sign-in/page.tsx` | 08 Sign in & Onboarding | 193:273 / 82:14072 / 82:14188 | Unverified | AccountScreen: sign-in with validated return destination |
| `/sign-up` | `app/sign-up/page.tsx` | 08 Sign in & Onboarding | 193:463 / 193:411 / 193:530 | Unverified | AccountScreen: sign-up with validated return destination |
| `/social/[[...path]]` | `app/social/[[...path]]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio` | `app/studio/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/academy` | `app/studio/academy/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/academy-layout` | `app/studio/academy-layout/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/accounts` | `app/studio/accounts/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/advertising` | `app/studio/advertising/page.tsx` | 09 Studios | 229:2333 / 229:2418 / 229:2487 | Unverified | Header / Desktop → Content |
| `/studio/brand-access` | `app/studio/brand-access/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/brands` | `app/studio/brands/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/brands/capacity` | `app/studio/brands/capacity/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/broadcasts` | `app/studio/broadcasts/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/calendar` | `app/studio/calendar/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/channel-access` | `app/studio/channel-access/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/commerce` | `app/studio/commerce/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/community-verification` | `app/studio/community-verification/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/enquiries` | `app/studio/enquiries/page.tsx` | 09 Studios | 229:2734 / 229:2800 / 229:2850 | Unverified | Header / Desktop → Content |
| `/studio/feedback` | `app/studio/feedback/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/hardy` | `app/studio/hardy/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/homepage` | `app/studio/homepage/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/intake` | `app/studio/intake/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/invitations` | `app/studio/invitations/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/leads` | `app/studio/leads/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/media-review` | `app/studio/media-review/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/merchandise` | `app/studio/merchandise/page.tsx` | 09 Studios | 230:1502 / 230:1596 / 230:1675 | Unverified | Header / Desktop → Content |
| `/studio/migration` | `app/studio/migration/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/news` | `app/studio/news/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/partners` | `app/studio/partners/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/processing` | `app/studio/processing/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/schema/direct-stream` | `app/studio/schema/direct-stream/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/settlements` | `app/studio/settlements/page.tsx` | 09 Studios | 229:2556 / 229:2626 / 229:2680 | Unverified | Header / Desktop → Content |
| `/studio/social-moderation` | `app/studio/social-moderation/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/studio/templates` | `app/studio/templates/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/tv` | `app/tv/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
| `/viewers/[slug]` | `app/viewers/[slug]/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Intentional 404: personal profiles are private; retain security boundary |
| `/watch` | `app/watch/page.tsx` | 06 Watch & Player | 288:524 / 82:13101 / 82:13426 | Phone candidate FOR OWNER APPROVAL; visual acceptance OPEN | Watch shell → Age boundary → Watch heading → Films / Stories / Flares tabs → Continue watching → Films → Stories → Flares |
| `/watch/films/[itemId]` | `app/watch/films/[itemId]/page.tsx` | 06 Watch & Player | Unmapped / 82:13581 / 82:13791 | Unverified; reference presence is not owner approval | Pending inspection |
| `/watch/short-form` | `app/watch/short-form/page.tsx` | Unmapped | Unmapped / Unmapped / Unmapped | Unverified | Pending inspection |
