# VPS catalogue snapshots and explicit course mappings

A small Node.js 22+ library/CLI for the verified TNGo Odoo connection. It has no dependencies, HTTP listener, scheduler, publication action, or enrollment action. All code and tests live in this folder.

## Usage on the VPS

Run from `integrations/odoo` (or the deployed package root):

```sh
node catalog-service/cli.js sync
node catalog-service/cli.js status
node catalog-service/cli.js mappings
node catalog-service/cli.js mapping-set --programme-id existing-tngo-programme-id --odoo-course-id 42
node catalog-service/cli.js mapping-remove --programme-id existing-tngo-programme-id
```

`42` is an example, not an established mapping. A mapping can be added only after a successful snapshot and only for an Odoo course present in that snapshot. The TNGo programme ID must be supplied from the existing application; this service does not invent it, verify its existence in TNGo, coerce it to a number, or match by title.

Only `sync` reads the fixed protected credential `~/.tngo-odoo/api-key`, using the operating-system account home. The CLI never accepts a key or credential path argument, and it does not use environment variables to override credentials, company, website, or endpoint. It constructs the read client for `https://tngo-tv.odoo.com`, company `1`, website `1`. Never include the key in source, task messages, command arguments, or logs.

State defaults to `~/.tngo-odoo/catalog/catalog-state.json`. A trusted deployment can override the private storage directory with `--storage-dir /absolute/private/directory`; it must be outside the public application's content tree. The default is outside source/application directories. The service does not expose its snapshot over HTTP.

Each command writes one JSON result line, with exit code `0` for success or `1` for failure. Failed operations expose only static codes and optional HTTP status. Sync/status output reports counts, snapshot time, stale mapping identities, and the last sync result; it does not dump course content or credentials. `mappings` lists the explicit mapping metadata. `status` may succeed while reporting that `lastSync.ok` is false.

## Snapshot and mapping behavior

The injected client must support `readCompanyIdentity()` and `getNativeCoursePage({limit,afterId})`. A sync verifies company identity, requires native DTO scope company `1`/website `1`, follows advancing native cursors, validates every metadata row, and stages the complete traversal in memory. Only a complete snapshot replaces the prior catalogue. Empty published catalogues are valid. Native reads already restrict courses to active/published records on the owned website; this service never requests drafts or media.

The default traversal cap is 100 pages, configurable from 1–1,000 with `sync --max-pages N`. The independent course cap is 10,000 and the persisted state byte cap is 16 MiB. A cap, malformed page, wrong company/site, or API failure preserves the last good snapshot and records a sanitized failure status. If the disk itself cannot accept a status write, the CLI reports that storage failure; persistence cannot be promised after an I/O error. Odoo pages run in separate transactions, so a completed traversal is not a database snapshot and concurrent source edits can still require later reconciliation.

One atomic JSON document holds the catalogue, mappings and last sync result. An explicit mapping is `{programmeId: string, odooCourseId: number, companyId: 1, websiteId: 1}`. Duplicate programme IDs or duplicate Odoo IDs in stored state are rejected. `mapping-set` explicitly updates an existing programme's mapping but refuses an Odoo ID already assigned to another programme. It never changes the Odoo database or the TNGo application.

When an existing mapped course disappears from a newer published catalogue, the mapping is retained and reported stale with `reason: "not_in_current_published_catalog"`. Absence can mean inactive, unpublished, deleted, or no longer visible; the service does not guess which. Adding a mapping to an absent course is rejected. There is no automatic deletion, title matching, replacement mapping, learner enrollment, entitlement grant, public listing, or playback authorization.

Native metadata can include published courses whose Odoo visibility is members-only or link-only. A snapshot or valid mapping grants no learner access and is not permission to republish. TNGo's existing programme identity, publication, rights, verified-instructor, checkout and signed-media rules remain authoritative. Application integration must validate the supplied TNGo programme ID and apply those rules separately.

## Storage and concurrency

The file adapter is Linux-only. The final directory must be owned by the deployment user with exact `0700`; files must be regular, singly linked, owned by that user with exact `0600`. Symlinks are refused. Each ancestor must be owned by root/current user and not writable by group/others. The existing shared group-writable `~/.config` path is deliberately not used or modified.

Writers claim `.writer.lock` using exclusive creation. Concurrent writers fail `WRITER_BUSY` instead of waiting or overwriting. The lock contains only PID/time metadata. It is not automatically reclaimed after a crash: an operator must first establish that no writer remains before removing a stale lock. Read-only status/snapshot access sees an atomic old or new state file and does not acquire the writer lock.

Writes use a private exclusive temporary file, file fsync, same-directory atomic rename, and directory fsync. Failed staging leaves the previous state file intact. The deployment user and root remain trusted; Node's path-based filesystem checks do not defend against malicious concurrent changes by that same user. The state and API key are protected plaintext local files, so host administrators and backups with file access are trusted.

## Library and tests

```js
import { createCatalogService } from './catalog-service/index.js';
import { createFileStore } from './catalog-service/file-store.js';

const service = createCatalogService({ store: createFileStore(), client: trustedReadOnlyClient });
await service.sync();
const snapshot = await service.getSnapshot();
const mappings = await service.getMappings();
```

The store/client/clock are trusted dependencies, not request input. Public operations are `sync`, `status`, `getSnapshot`, `getMappings`, `setMapping`, and `removeMapping`. Unknown caller scope/options are rejected. The library returns only metadata and never retains the API key in state.

Run `node --test catalog-service/*.test.js`. Networking is mocked. Linux-only filesystem cases use disposable synthetic files under the test user's home and never read the real key or catalogue.
