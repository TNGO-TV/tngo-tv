# TNGo application workflow build — 25 September 2026

This extends the existing TNGo application in a separate VPS Git worktree. The
live Odoo configuration is already installed; the application changes described
here are source candidates, not a production release.

## Source and ownership

- VPS worktree: `/srv/ammosync/workspaces/tngo-odoo-app`.
- Branch: `codex/odoo-workflow-integration-20260925`.
- Base: Central's `62671374f05bc57900dcdb216d401c9c3dcd46af`.
- Local editing mirror: `tngo-odoo-app/` in this workspace.
- Existing Academy and Central owner checkouts were not edited. Site identity,
  DB/BUCKET bindings, package lock and existing publication history are retained.

## Features connected in the application

`/studio/templates` is an owner-protected Operations workspace using the existing
Studio layout. Nine creator, brand and learning cards provide expandable writing
guidance. Creator/brand actions open the installed Odoo forms. Learning cards can
open Odoo or start the existing TNGo Course Studio. Six links lead to the scoped
Odoo production workboards. Odoo may require its own login; this is not SSO or
automatic cross-system synchronization.

Course Studio supports programme, workshop and resource-guide structures.
Choosing a structure previews four section headings without overwriting typed
course details. A successful explicit create saves the private course and four
empty draft modules in one database transaction. There are no supplied lessons,
media, enrollments, rights grants or automatic publication. The existing channel,
instructor, role, price and access checks still run. Invalid template identifiers
are rejected. Retry hashes include the chosen structure; the same retry cannot
create duplicate modules or silently switch templates.

The subsequent [catalogue and CRM bridge build](HANDOFF-CP-TNGO-ODOO-BRIDGE-20260925.md) completes the application transport/intake wiring described as outstanding below. This document records the earlier workflow checkpoint.

## Integration packages

| Package | Delivered | Remaining production work |
| --- | --- | --- |
| `studio-templates` | Nine shared, browser-safe descriptors and blank drafts; copied into the candidate app and used by the actual hub and course-create route | Release the validated application candidate through Central |
| `academy-adapter` | Native-course-preserving catalogue enrichment; explicit one-to-one mappings; freshness and visibility checks | Approved course mappings, private snapshot transport, app import and deployment |
| `enquiry-source` | Trusted committed SQL source with exact routing, consent, version, content hashes and linked audit checks | Integrate proposed evidence schema, explicit TNGo intake transaction and delivery worker |
| `crm-service` | Fixed-company Odoo export with durable creation checkpoint and reconciliation; optional blank country preserved | Connect eligible committed intake and review installed automations before activation |

No real enquiry was exported and no source migration was applied. Existing
manufacturer enquiries are not TNGo submissions and do not qualify automatically.
No Odoo API credential is present in browser code, local source or this receipt.

## Recorded-video interface

`lib/server/recorded-video-playback.ts` provides a typed, Stream-only playback
interface used by Academy. It inspects the exact provider asset and TNGo asset
metadata, requires ready and signed-only media, then uses the existing token
issuer and HLS URL builder. Unknown providers and unsigned references fail closed;
provider errors expose fixed codes only. Academy authorization SQL, manual review
identity, attached lesson checks, response shape and privacy headers are retained.

This is the first playback-specific part of the video queue, not a complete
multi-provider implementation. Intake, encoding, callbacks and recovery still
use their existing Stream paths. No Mux or FFmpeg adapter is enabled.

## Verification

- New application coverage: 26 tests passed for the actual course-create handler,
  migrated SQLite rollback/retry behavior, template registry and rendered hub.
- The existing form-preservation source check was updated to accept a braced
  success block; its four-test file passes. Browser verification separately checks
  the form behavior rather than relying on that source matcher alone.
- Full Odoo JavaScript suite on the VPS: 170 passed, zero failed, one Windows-only
  test skipped. Includes SQLite adapter/exporter integration and Linux storage.
- Final `node scripts/cloud-verify.mjs` on the VPS passed Site identity,
  TypeScript, lint, production build and **507/507 application tests**. Existing
  non-failing warnings concern the dependency's deprecated punycode module and
  large bundled chunks. Full log:
  `/srv/ammosync/workspaces/tngo-odoo-app/.sites-runtime/odoo-workflow-cloud-verify.log`.
- Provider coverage executes the real wrapper and Stream client with synthetic
  transport, plus actual Academy SQL against SQLite: wrong identity, stale
  review, unattached media, unknown provider, unsigned policy, encoding failure
  and denied learner access cannot issue playback. This does not prove hosted
  provider operation.
- Browser verification used actual hub and Course Studio components on a
  loopback-only VPS harness, through an SSH tunnel, with synthetic owner/session
  and in-memory create responses. The actual create handler was verified
  separately by the migrated-SQL tests. Confirmed nine cards, expandable
  programme guidance, template deep link, selected programme outline, switching
  to workshop without losing title/summary, retained data after an injected 503,
  successful retry, reset after success, one draft course and four empty modules
  with zero lessons. At 390px both hub and course outline had no horizontal
  overflow. No live application records were saved by these browser checks.
- Reproduce the synthetic preview with
  `node scripts/acceptance/workflow-template-preview.mjs` from the VPS checkout;
  it binds only `127.0.0.1:5197`. It is a verification tool, not the hosted app.

## Video continuation

The [video build queue](../transition/VIDEO-INFRASTRUCTURE-BUILD-QUEUE-20260925.md) maps existing
private uploads, verified originals, processing, manual review and protected
playback. It distinguishes implemented source from unverified hosted operation.
The first playback interface is now implemented as described above. The next
source work is provider-independent derivative identity and protected originals
for Academy, followed by one optional recorded-video pilot. Mux, FFmpeg and
live-event capacity remain separate infrastructure work;
no provider account or paid capacity is activated by this candidate.
