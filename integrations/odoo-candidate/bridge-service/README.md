# TNGo VPS Odoo bridge candidate

This is an uninstalled review candidate. Read `../README.md` for source identity,
verified-routing installation requirements and journal compatibility before use.

Small Node 22+ manual bridge for the existing catalogue and committed-enquiry
services. No listener, scheduler, provider setup or deployment is included. The
runtime has no third-party dependencies. Deploy this directory alongside the
existing `catalog-service/` and `crm-service/` directories; preserve their shared
layout and existing private state. Tests use synthetic data and mocked requests.

## Explicit commands

From `integrations/odoo` on the trusted Linux VPS:

```sh
node bridge-service/cli.js push-catalog --origin https://tngo.tv
node bridge-service/cli.js export-enquiries --origin https://tngotv.com --routing-config /absolute/path/to/verified-routes.json
node bridge-service/cli.js reconcile-enquiries --origin https://tngotv.com --routing-config /absolute/path/to/verified-routes.json
```

These commands perform writes when run against configured live systems. This
implementation task did not execute either command, provision credentials or
activate synchronization. Root/operator verification and the corresponding app
endpoint release are separate prerequisites.

`--origin` is required. The only accepted values are exactly `https://tngo.tv`
and `https://tngotv.com`. Paths, ports, credentials, redirects, other hosts and
HTTP are refused. Choose the actual serving origin; a redirect between these
domains is also refused. No model, RPC method or arbitrary endpoint is exposed.

Trusted deployment overrides, all absolute directories:

| Command | Optional flags |
| --- | --- |
| All | `--token-dir` |
| `push-catalog` | `--catalog-dir`, `--journal-dir` |
| `export-enquiries`, `reconcile-enquiries` | `--crm-dir`; required `--routing-config` file |

The nonsecret `--routing-config` receipt must be valid before either enquiry
command reads any credential. Missing, malformed or unconfigured mappings fail
`ROUTING_UNAVAILABLE`; there is no implicit advertising/team/stage fallback.
There is no key/token-value CLI flag or environment-variable credential override.
No automatic retry occurs within a pass. Each invocation prints one JSON result
line containing counts/static codes and catalogue sequence only. An enquiry
success result can include a nonzero `held` count for definite fresh-read
rejections; those items were not exported or acknowledged and need operator
visibility. Personal fields,
course titles, Odoo IDs, source envelopes, response bodies and credentials are
not printed. Exit 0 is success; exit 1 requires checking the static error code.
If a CRM pass fails after earlier items succeeded, those earlier acknowledgements
remain committed; a failing pass does not imply all work was rolled back.

## Credentials and private storage

Provision independent random **64-character lowercase hexadecimal** credentials
through the deployment's protected secret-entry mechanism, never chat, source,
command arguments or public application files:

| Fixed VPS file | Matching application secret |
| --- | --- |
| `~/.tngo-odoo/bridge/catalog-token` | `TNGO_ODOO_CATALOG_TOKEN` |
| `~/.tngo-odoo/bridge/enquiries-token` | `TNGO_ODOO_CRM_TOKEN` |

Files may contain exactly one trailing LF. The final credential directory must
be owned by the process user with exact mode 0700; credential files must be
regular, singly linked, same-user-owned mode 0600. Symlinks and unsafe ancestors
are refused; ancestors must belong to root/current user and not be writable by
group/others. Reads use `O_NOFOLLOW` and descriptor metadata checks. The reader
creates no file and does not change permissions. Windows is rejected.

These tokens are separate from the Odoo API key at `~/.tngo-odoo/api-key`.
Catalogue pushes never read the Odoo key. Enquiry exports read it only through
the existing protected reader and reject reuse of that value as the CRM bridge
token. Provision distinct catalogue and CRM bridge tokens too; the client rejects
equal values when both are configured. A command that loads only one token does
not inspect the other credential. Host administrators, same-user processes and
backups remain trusted; these are protected plaintext files, not an encrypted
vault or protection from a malicious process running under the same account.

The catalogue source defaults to `~/.tngo-odoo/catalog/`. Its push journal defaults
to `~/.tngo-odoo/bridge/catalog-journal/`. CRM exports reuse the existing
`~/.tngo-odoo/crm/` journal. All inherit the existing private atomic file store,
including the physical filename `catalog-state.json`, fsync, atomic replacement
and exclusive `.writer.lock`. The push journal is a separate document and must
never use the source catalogue or CRM directory. The CLI rejects source/journal
equality and the default CRM directory as the push journal. Custom deployments
must also keep any overridden CRM directory separate.

## Catalogue protocol and recovery

`POST /api/internal/odoo/catalog` receives:

```js
{ schemaVersion: 1, sequence: positiveInteger, state: canonicalAtomicCatalogState }
```

The pusher reads the source store **once**. It validates/canonicalizes that
captured document with the existing catalogue service, preserving company 1,
website 1, courses, explicit mappings and last-sync status. Missing source files
fail `SNAPSHOT_UNAVAILABLE`; an existing valid initial state with `catalog:null`
can be sent. Failed last-sync status is retained rather than disguised as a
fresh successful sync. Stale mappings remain metadata and grant no learner access
or publication authority.

Before sending, the pusher durably records the entire pending envelope and
sequence while holding its journal lock. It releases pending state and advances
the sequence only after a matching `STORED` or `REPLAYED` receipt. On a timeout,
invalid response, remote conflict or post-response disk failure, retry uses the
exact saved envelope; it does not reread a newer source or invent a new sequence.
Push size is capped at 4 MiB UTF-8 bytes, including envelope metadata.

The server's `STALE_SEQUENCE`, `SEQUENCE_CONFLICT`, `STALE_SNAPSHOT` or
`WRITE_CONFLICT` stops the pass without guessing how to repair state. An operator
may repeat an uncertain request exactly; inspect persistent conflicts or lost
journals before making a recovery plan. Do not delete a pending envelope, reset
its sequence or automatically clear a stale writer lock. A crash may leave a lock;
establish that no writer remains before the existing manual recovery procedure.
The journal is bound to its configured origin; changing origin requires explicit
state reconciliation, even when the other host is allowlisted.

## Enquiry protocol and order

Before an enquiry pass, the real CRM client verifies company 1, the configured
active company-owned teams and exact non-won initial stage associations through
fixed readonly native API requests. The exporter also verifies before taking its
journal lock. A create revalidates its selected route immediately before sending.
An existing lead must match the configured company and team as well as its stable
reference/hash; its stage may have progressed through the legitimate workflow.

All app operations use `POST /api/internal/odoo/enquiries`:

1. `{operation:'next'}` returns at most ten metadata records
   `{id:outboxId,enquiryId,version}`. Extra fields and duplicates are rejected.
2. For each record, the existing CRM exporter takes its existing journal lock.
   Its `source.get(id)` then calls
   `{operation:'read',eventId,expectedVersion}`. The response contains exact event
   metadata, the committed-source enquiry envelope and `sourceSha256` over
   `JSON.stringify(enquiry)`. The bridge checks identity/version/digest and the
   configured symbolic route (`tngo.creator`, `tngo.teaching`,
   `tngo.advertising` or `tngo.brand`). The application endpoint must run
   the existing committed D1/audit/consent validation on every read.
3. The existing exporter validates the envelope, searches the fixed Odoo company
   and reference/team, persists `prepared` before lookup and `creating` before
   create, verifies the result and durably
   records `complete`. Existing ambiguous-create recovery behavior is unchanged.
4. Only `created`/`reconciled` success can trigger
   `{operation:'ack',eventId,expectedVersion,sourceSha256,leadId}`. The application
   must revalidate current source/version/hash and persist its acknowledgement
   and audit atomically. The bridge requires `{acknowledged:true,replayed:boolean}`.

Items run serially. A definite `SOURCE_UNAVAILABLE` or `EVENT_UNAVAILABLE` from
the fresh read, before any Odoo call, holds that item without acknowledgement
and lets the bounded pass examine the next item. Network/auth failures, malformed
successful source data, ambiguous export/storage failures and every ack failure
stop the pass. The existing exporter wraps read errors, so the worker remembers
only the specific definite rejection from that read phase; it never infers safety
from a generic `SOURCE_FAILED`. All exporters must share the
same CRM journal; an Odoo char reference is not a uniqueness constraint. The
exporter's journal lock covers source read through verified export. Ack occurs
after that lock releases and remains protected by the endpoint's fresh-source
check and deterministic idempotent acknowledgement. If ack was uncertain, a later
explicit pass reconciles the existing Odoo lead before attempting ack again. It
never deletes a `creating` checkpoint or automatically creates a replacement.

Only routed committed enquiries are eligible. No raw browser request body,
manufacturer recipient label, marketing-consent assumption or source mutation
is used. The bridge does not subscribe contacts, send mail, grant learner access,
publish media or activate a placement. Installed Odoo automation remains a
separate deployment review; the existing exporter/client controls are retained.

## Explicit cross-version reconciliation

`reconcile-enquiries` is a separate bounded operation. It never creates, updates,
deletes or reroutes a lead. An owner must first request reconciliation through
the application's authorized workflow; the bridge cannot manufacture that request.

- `next-reconciliations` returns at most ten `{requestId,previousEvent,event}`
  records. Request IDs are the application's deterministic
  `reconcile_tngo_enquiry_<64 lowercase hex>` identities.
- `read-reconciliation` sends `{requestId,expectedVersion}` while holding the
  existing journal lock. It receives exact historical and current source envelopes
  plus both SHA-256 digests. Both versions, consented route, identities and digests
  are checked. The exporter verifies unchanged personal content and route.
- `ack-reconciliation` sends the same request/version plus previous/current source
  digests, previous/current canonical fingerprints, `outcome` and `leadId` after
  the journal transition is durable. It requires a matching
  `{acknowledged:true,replayed:boolean,outcome}` response.

`existing_lead` records the verified existing company/team/reference/hash match
and keeps its ID. `not_created` is permitted only when a durable `prepared`
checkpoint and authoritative lookup prove this writer never attempted creation;
its lead ID is null. The app can then enqueue the current version for a later
normal export. Missing journals, ambiguous `creating` outcomes, duplicates and
mismatched leads remain held for investigation. No failed check clears state or
creates a replacement lead. Repeating a durable reconciliation retries the same
receipt; normal delivery acknowledgement is never substituted for this protocol.

## Transport and validation

Each request has a 15-second total deadline by default, including response-body
reading. Trusted configuration may set 1–120,000 ms. Responses are limited to
64 KiB maximum (or a smaller configured cap); the CRM request cap is 8 KiB.
Redirects and mismatched response URLs are rejected. Transport timeout aborts and
cancels a reader, including a response that arrives after its deadline. Only JSON
responses with validated shapes are returned. Known remote error codes in either
`code` or the application's `error` envelope are allowlisted. Conflicting values
in both fields fail `HTTP_FAILED`; upstream messages/payloads/exceptions are never
propagated or logged.

Run from `integrations/odoo`:

```sh
node --test bridge-service/*.test.js
```

Tests use synthetic network and storage bindings. The unchanged private token
reader is exercised with an injected virtual filesystem. Real private-filesystem
acceptance is explicitly skipped in this restricted candidate workspace after
its ancestor policy returned `UNSAFE_STORAGE`; no alternate storage destination
or permission change was used. Run the separate real filesystem acceptance on a
properly provisioned deployment before activation.

`app-contract.integration.test.js` uses the actual application in this repository
by default. It runs the committed intake/source, internal handlers, snapshot
validator/store, bridge/exporter and actual CRM transport with synthetic native
company/team/stage/lead responses. Missing files or imports fail instead of
silently skipping. Node 22.13+ is required. An optional `TNGO_TEST_APP_DIR` may name
another explicit checkout for CI; this candidate requires no laptop path.

These checks do not establish endpoint deployment, real secret wiring, installed
routing configuration, real private journal durability or live synchronization.
