# Private Odoo catalogue transport

The dedicated machine endpoint is `POST /api/internal/odoo/catalog`. It accepts
`Authorization: Bearer <64 lowercase hex characters>` using only the hosted
`TNGO_ODOO_CATALOG_TOKEN` secret, and `Content-Type: application/json`. Missing or
invalid configured credentials disable the endpoint with 503; an incorrect
request credential returns 401. Do not reuse the Odoo API key or an owner cookie.

Body: `{schemaVersion:1, sequence:positiveSafeInteger, state:catalogServiceState}`.
`state` is one atomic `catalog-service` schemaVersion 1 document containing fixed
company/website 1/1, catalogue, explicit mappings and last-sync result. Unknown
fields, conflicting identities and non-metadata fields are rejected. The UTF-8
request and stored document limit is **4 MiB**; row and mapping caps are 10,000.

The sender persists a monotonically increasing sequence and the complete pending
body before sending, then retries that exact body after an uncertain response.
Mapping-only changes use a new sequence. A newer sequence cannot regress source
catalogue or sync timestamps, nor remove a previously received catalogue.

- 200: `{ok:true,code:"STORED"|"REPLAYED",sequence}`.
- 409: `{ok:false,code:"STALE_SEQUENCE"|"SEQUENCE_CONFLICT"|"STALE_SNAPSHOT",currentSequence}`.
- Concurrent conditional-write failure: 409 `{ok:false,code:"WRITE_CONFLICT"}`;
  retry the same envelope. Do not automatically advance a conflicting sequence.
- 400 `INVALID_REQUEST`, `INVALID_JSON` or `INVALID_SNAPSHOT`; 413
  `PAYLOAD_TOO_LARGE`; 401 `UNAUTHORIZED`; 503 `NOT_CONFIGURED` or
  `STORAGE_UNAVAILABLE`. Error responses contain only `{ok:false,code}` unless
  the documented current sequence is present. All responses are private/no-store.

Storage is the single fixed R2 key `integrations/odoo/catalog-state.json`. The
receiver uses the read object's ETag for conditional replacement; initial writes
use `If-None-Match: *`. A failed comparison does not overwrite the object. These
semantics follow the [R2 Workers API reference](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/).
The object is never registered in `media_assets`. Existing storage-serving
routes resolve authorized database asset IDs, not caller-supplied raw keys;
there is no new public storage or snapshot GET endpoint. The deployed bucket
must retain its private configuration; this local change does not alter bucket
settings or verify any external public bucket hostname.

The owner-only `/api/studio/odoo-catalog` and `/studio/odoo` show copy freshness,
mapping counts, at most 100 mapping issues and the native Academy reader's first
60 published courses. Restricted Odoo titles are withheld. The server adapter
uses existing native publication/rights/instructor readers and preserves every
native DTO field. Public Academy, account access, payments, progress and playback
routes are unchanged. No public course or inferred mapping can be created here.

Owner-controlled attachments now use the separate `academy_odoo_links` D1 table
and `GET`/`PUT /api/academy-studio/courses/{courseId}/odoo`. PUT accepts only
`{odooCourseId,expectedSequence}` for an existing native course and a current
public source record in company/site 1/1. A repeated immutable pair is idempotent;
different existing mappings produce a conflict. Attachments retain source-sequence
and owner provenance, do not edit this machine snapshot, and cannot grant access.
Drafts can be linked without publication. Course Studio accepts an explicit safe
`?course=` stable ID and shows an unavailable target without substituting another
course. Owner controls are mounted only for the current authorized owner.

The dashboard composes machine mappings with owner attachments. Conflicts on
either native or Odoo identity are withheld on both sides; missing attachment
storage withholds optional enrichment while retaining native courses. Private
source titles remain unavailable. A failed first synchronization is shown as a
failure even if there is no last-good catalogue. Catalogue and enquiry requests
have bounded timeouts, cleanup, response validation and retry.

The attachment table is an unnumbered candidate in
`drizzle/0049_academy_odoo_links.sql` (promoted from the preserved Academy4 candidate). R2 and D1 do not share
an atomic transaction: the stored sequence records the observed source, and every
response/reconciliation rechecks conflicts. Installed-app readiness is absent from
schema v1; the API reports it as unknown and supplies no invented remote record
URL. The parent observed installation of eLearning and Marketing Automation, but
no real course records were created. See the setup receipt and
`docs/testing/evidence/BETA-ACADEMY-4/BACKEND-ODOO-LINKS.md`.

Freshness is 24 hours. Failed syncs, stale or invalid copies withhold optional
Odoo metadata while preserving the native catalogue. No live sync, secret setup,
database migration, Odoo write or deployment is performed by this implementation.

Verify with `node --test tests/odoo-catalog.integration.test.mjs`; fixtures run the
actual schema, store, auth/body helpers, routes and catalogue composition against
a synthetic conditional R2 store. Complete the application verifier before use.
