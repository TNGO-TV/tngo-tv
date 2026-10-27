# Academy ↔ Odoo (test copy)

TNGO Academy uses the **Odoo test copy** as system of record for courses (`slide.channel`), enrolment (`slide.channel.partner`), CRM (Instructors / Academy teams), and paid checkout (`sale.order` + Stripe test).

> Visitor-facing pages never say “Odoo”. Backend staff use the Odoo UI.

## Safety

| Guard | Behaviour |
| --- | --- |
| Default target | `ACADEMY_ODOO_TARGET=test` → `tngo-tv-test-12102026.odoo.com` |
| Live | Refused unless `ACADEMY_ODOO_ALLOW_LIVE=true` **and** target=`live` (owner approval required) |
| Transport | `lib/server/odoo-test-copy.ts` — HTTPS, pinned host, `redirect: "manual"`, UUID check |
| Secrets | `ODOO_TEST_COPY_API_KEY` in Worker / `.dev.vars` only — never committed |

## Layout

```
lib/server/odoo-test-copy.ts   # JSON-2 Bearer transport (only)
lib/server/odoo/
  config.ts                    # company, CRM teams/stages, channel tags, target
  schema.ts                    # models + fields map (+ Studio x_mux_*)
  cache.ts                     # TTL cache + invalidation
  mappers.ts                   # Odoo rows → Academy DTOs
  company.ts                   # stamp company_id on creates
  catalogue.ts / partners.ts / crm.ts / sales.ts
  index.ts                     # public service surface
lib/server/academy-odoo.ts     # thin re-export for existing imports
```

Call sites import services (`listOdooPublishedCourses`, `findOrCreatePartner`, …), never raw model strings outside `lib/server/odoo/*`.

## Configurable (no hard-coded record ids)

| Env | Default | Purpose |
| --- | --- | --- |
| `ACADEMY_ODOO_COMPANY_ID` | `1` (TNGo Media) | Every partner / lead / order create |
| `ACADEMY_ODOO_COMPANY_NAME` | `TNGo Media` | Docs / logs |
| `ACADEMY_ODOO_WEBSITE_ID` | `1` | Website context |
| `ACADEMY_ODOO_CHANNEL_TAG_GROUP` | `Channel` | slide.channel.tag group name |
| `ACADEMY_ODOO_INSTRUCTORS_TEAM` | `Instructors` | CRM team (resolved by name) |
| `ACADEMY_ODOO_ACADEMY_TEAM` | `Academy` | CRM team (resolved by name) |
| `ACADEMY_ODOO_CACHE_TTL_MS` | `60000` | Catalogue cache |
| `ACADEMY_ODOO_WEBHOOK_TOKEN` | — | Bearer for cache invalidation |
| `ACADEMY_ODOO_TARGET` | `test` | `test` \| `live` |
| `ACADEMY_ODOO_ALLOW_LIVE` | unset | Must be `true` for live |

Channel tag → site slug map and CRM stage **names** live in `lib/server/odoo/config.ts`. Runtime resolves team/stage/tag **ids by name**.

## CRM stages (team-scoped)

Odoo shows stages with empty `team_ids` on **every** team pipeline. Academy stages are therefore always scoped:

| Team | Stages (sequence) |
| --- | --- |
| Instructors | New Enquiry → Instructor Fit Review → Course Proposal → Agreement Review → Won |
| Academy | New → Qualified → Enrolled → Lost |
| Sales | Classic New / Qualified / Proposition / Won (shared stages re-scoped here so they do not appear on Instructors/Academy) |

Do **not** delete stages other teams use — re-scope (`team_ids`) or archive/fold instead. Stage names are part of the config map; ids are never hard-coded in app code.

## Multi-company

Companies on the test copy: TNGo Media (`1`), Custom Nation (`2`), Shot Bonus (`3`), LOKD (`4`).

- All Academy creates stamp `company_id` from config (default **1 TNGo Media**).
- Transport context sets `allowed_company_ids: [companyId]`.
- Courses (`slide.channel`) have **no** `company_id`; avoid setting `user_id` to a Custom Nation user (partner with `company_id=false`) — that caused Attendees / `message_partner_ids` Access Errors. Test courses leave `user_id` empty.
- Backend UI users should work in **TNGo Media** when opening Academy courses, attendees, leads, and orders.

## Teach on TNGO (Instructors CRM only)

Instructor sign-up and onboarding **do not** write to D1 or any local application table.

| Step | Storage |
| --- | --- |
| Sign-up | Creates `res.partner` (company = config) + `crm.lead` on the **Instructors** team at **New Enquiry**. Returns opaque `leadToken` (HMAC, lead id + expiry, no PII). |
| Onboarding | Updates that lead (appends onboarding block; stage → **Instructor Fit Review**). Resolves lead via `leadToken` and/or signed-in email. |
| Cert files | Filenames noted on the lead; files are **not** stored in TNGO D1/R2. Prefer certification links. |
| Odoo down | API returns 503 — **no local fallback**. |

Client may keep `leadToken` in `sessionStorage` only (opaque). Never store name/email/phone in our database for this flow.

## Extension points

1. **New field / Studio `x_`** — add to `OdooFields` / `AcademyCustomFields` in `schema.ts`, map in `mappers.ts`, extend the fields_get contract test.
2. **New Channel tag** — add name→slug in `config.channelTags`; create the tag under the Channel group in Odoo.
3. **New CRM stage** — add to `config.crm.instructorStages` or `academyStages`; create the stage in Odoo with `team_ids` = that team only.
4. **Cache invalidation** — `POST /api/academy/odoo/invalidate-cache` with `Authorization: Bearer $ACADEMY_ODOO_WEBHOOK_TOKEN`.

## Proof checklist

1. Catalogue lists published test courses (Channel tags).
2. Free enrol → `slide.channel.partner` under company 1.
3. Paid Stripe test → `sale.order` confirm + enrol.
4. Teach-on-TNGO → Instructors lead on **New Enquiry** only (Odoo CRM; no D1 `academy_instructor_applications`).
5. Open Attendees on a test course while company = TNGo Media — no multi-company Access Error.

## Related

- Stripe test checkout: `STRIPE_TEST_*` only.
- Mux lesson fields: `x_mux_playback_id`, `x_mux_asset_id` on `slide.slide` (Studio).

## Currency (launch USD)

Owner (24 Oct 2026): visitor commerce launches in **USD only**. Geo → local presentment comes later via Stripe Adaptive Pricing.

| Layer | Behaviour |
| --- | --- |
| Visitor catalogue / Course Studio Pricing label | Always **USD** (`lib/domain/commerce-currency.ts` + catalogue `productCurrency`) |
| Stripe Payment Element / Checkout | Settlement currency **USD**; `adaptive_pricing[enabled]` is explicit (default **false** at launch) |
| Odoo `sale.order` | Stamped with USD `currency_id` (+ USD pricelist when resolvable). **Does not** change TNGo Media company fiscal country / books |
| Company books | TNGo Media may remain ZA/ZAR in Odoo; Academy visitor prices and Stripe charges are USD |

### Env

| Env | Default | Purpose |
| --- | --- | --- |
| `TNGO_GEO_CURRENCY_ENABLED` | unset/false | When true, visitor currency follows `GEO_CURRENCY_BY_COUNTRY` and Adaptive Pricing turns on |
| `TNGO_STRIPE_ADAPTIVE_PRICING_ENABLED` | follows geo | Explicit override for Checkout Sessions `adaptive_pricing[enabled]` |
| `ACADEMY_ODOO_USD_PRICELIST_ID` | optional | Prefer this USD pricelist on Academy orders (else shop pricelist / first USD pricelist) |

Instructors set Course Studio prices in **USD**. Prefer a USD pricelist on the test copy for paid courses so Odoo order totals match Stripe.

See also `docs/specs/commerce-currency.md`.
