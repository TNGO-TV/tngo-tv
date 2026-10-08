# Native appointment availability — 8 October 2026

The existing booking observation, pending cancellation and measured-data work is preserved. This increment implements the native availability half of the journey using the response structure in the JavaScript currently served by tngo-tv.odoo.com, its installed templates and actual model metadata.

## Implemented and tested

- A closed transport calls only the observed public get_availability_data route. It sends the exact type/assignment filters, UTC, month and capacity; no bearer key, browser session, invite token or native mutation is used. Redirects, RPC errors, unexpected response identities, oversized bodies and timeouts fail safely.
- A trusted server mapping binds the exact Clerk account/customer and instructor channel to one native appointment type/staff/resource. The adapter checks website 1/company 1, published active type, current assignment membership/company, active customer and current resource capacity before retrieval, then rechecks all authority and the mapping afterward.
- Requests have a canonical UTC future window of at most 31 days, at most three month reads, a validated display timezone and bounded capacity. UTC retrieval preserves both instants during a daylight-saving fall back. Out-of-window results are excluded, repeated calendar padding is deduplicated, and malformed payloads are rejected.
- The result is observed availability with source hash and timestamp. It is not a reservation or a guarantee that capacity remains available afterward. Native names, URLs and access tokens are not returned. Payment remains not_required/unverified; currency, gross and data tariff remain null.
- createTngoNativeCommerceInterface now accepts an optional availability adapter. No public route, mapping store, customer eligibility change or live runtime composition is activated.

72 focused and affected tests passed, with no failures or skips. Type-check, focused lint and the VPS production build passed. Logs and exact commands are preserved beside this file. No browser acceptance is claimed for this server-only increment.

## Evidence and remaining contract

native-client-contract.json records the observed asset URL/hash, installed template IDs/hashes, route fields and payload structure. native-method-audit.json is a fresh read-only audit of all nine installed appointment models and relevant callable scheduling/cancellation methods. Website 1 still has zero appointment types; no populated native response was invented. The tests use synthetic payloads derived from the deployed client contract.

Reservation and cancellation execution remain separate. The native form uses a CSRF-backed transaction-owning controller, but this audit does not prove capacity locking, account binding or request idempotency inside that controller. A generic availability/read followed by calendar.event.create is not substituted for it. The practical integration plan is in docs/architecture/ODOO-NATIVE-BOOKING-CONTRACT-20261008.md.

No native booking, cancellation, message, invoice, payment, credential, provider or fiscal setting changed.
