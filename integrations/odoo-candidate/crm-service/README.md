# Committed TNGo enquiry exporter candidate

This server library exports a committed, consented TNGo enquiry to one opportunity at the fixed `https://tngo-tv.odoo.com` origin. It is a reviewable candidate inside the application checkout; these sources and synthetic tests are not evidence of deployment or a successful live delivery.

The constructor requires a trusted server routing receipt accepted by [../routing.js](../routing.js). Company is exactly **1**; configured symbolic intents are `tngo.creator`, `tngo.teaching`, `tngo.advertising` and `tngo.brand`. A receipt may enable a subset. There are no team or stage defaults. Browser input cannot supply the receipt or native IDs. The coordinator's current company/team/stage evidence is an installation input, not a fallback built into this library.

The dedicated client verifies the configured native company, active teams and initial non-won stages through read-only calls before each exporter operation. Stages must have the exact configured singleton `team_ids`. Creation verifies the selected mapping again immediately before sending. Existing leads must match the configured company and team; their current stage may have progressed. The installed `crm.lead` char fields `x_tngo_enquiry_ref` and `x_tngo_enquiry_hash` remain required. No operation configures native teams, stages, automation, fields or users.

## Committed source contract

`exportEnquiry(id)` calls the injected trusted server `source.get(id)` while holding the single-writer journal lock. The source must return the committed, authorized envelope:

```js
{
  persisted: true,
  id, organizationId: 'org_tngo', publicReference, channelId, recipientLabel,
  senderName, replyEmail, country, subject, message,
  consentConfirmed: true, createdAt, status, version,
  routing: { destination: 'tngo', routeId, recordedAt },
}
```

Identity fields are at most 128 safe identifier characters. Timestamps are UTC ISO strings. Status must be `new`, `reviewed` or `forwarded`; closed/spam records and withdrawn consent are blocked. Version is a positive safe integer. Routing and consent must be persisted evidence for this exact enquiry/version, not a public payload or an inference from a manufacturer's recipient label. Routing consent does not grant marketing subscription consent.

Subject becomes the opportunity name, sender/email become the contact-name/email fields, and message/provenance become escaped HTML. Country stays plain text; no partner or country lookup occurs. `user_id: false` leaves the opportunity unassigned. This exporter does not create contacts, send messages, authenticate learners, grant access, publish content, activate placements, invoice or subscribe recipients. Source records and existing native leads are never rewritten.

## Server wiring

```js
import { createCrmExporter } from './index.js';
import { createCrmClient } from './client.js';
import { createCrmFileStore } from './file-store.js';

const exporter = createCrmExporter({
  routing: trustedRoutingReceipt,
  source: authenticatedCommittedSource,
  store: createCrmFileStore(privateCrmJournalDirectory),
  client: createCrmClient({ apiKey: privateApiKey, routing: trustedRoutingReceipt }),
});
const result = await exporter.exportEnquiry(committedEnquiryId);
// { status: 'created' | 'reconciled', leadId: positive integer }
```

Credentials and optional database configuration stay in trusted server configuration. Do not log headers, source envelopes or upstream bodies. The transport exposes bounded `verifyRouting`, `findByReference(reference, routeId)` and `createLead(values, routeId)` operations, with no generic RPC. It blocks redirects, limits response sizes/time, and does not retry requests. Disabled mail tracking/subscription/logging context does not prove that custom installed automation is harmless; automation acceptance remains separate.

## Identity, hashes and journal checkpoints

Stable identity is `org_tngo:enquiry:<native-id>`, never email or subject. The journal key is its SHA-256. The **exporter fingerprint** hashes the original ordered, allowlisted snapshot from [enquiry-snapshot.js](enquiry-snapshot.js), including routing but **omitting `persisted`**. Its field ordering is preserved for existing native markers and journals. The application's **source SHA-256** hashes its complete serialized committed envelope, **including `persisted: true`**. These two hashes are deliberately distinct and cannot substitute for one another.

The store provides `withLock(async tx => ...)`, with `tx.read(hashedKey)` returning an entry or `null` and `tx.write(hashedKey, entry)` durably committed before resolving. The lock covers fresh source read, lookup, checkpoints, creation and read-back. Every exporter of these enquiries must share this single writer/journal; a native char reference is not a uniqueness constraint.

An initial durable `prepared` checkpoint is written before lookup. A durable `creating` checkpoint is written before the create request. A verified native result advances to `complete` with its lead ID. Lookup includes archived leads and requires a unique stable reference, the original exporter fingerprint, company, configured team and any previously recorded lead ID. Duplicates or mismatches stop processing.

An absent lead with `creating` or `complete` evidence remains `RECONCILIATION_REQUIRED`; it never causes automatic recreation. A lost create reply can be recovered only by finding the original matching native lead. Do not delete checkpoints or stale locks to retry.

## Explicit audited version reconciliation

Ordinary export rejects a changed fingerprint. `reconcileEnquiry(id, requestId)` additionally requires the authenticated source method `getReconciliation(id, requestId)` to return exactly:

```js
{
  requestId,
  previousEvent: { id, enquiryId, version },
  event: { id, enquiryId, version },
  previous: { enquiry: previousCommittedEnvelope, sourceSha256 },
  current: { enquiry: currentCommittedEnvelope, sourceSha256 },
}
```

Both source digests are checked, both envelopes must be eligible and exact, and current version must increase. Only status, version and routing-evidence time may change; enquiry content, recipient, organisation and symbolic intent must stay identical. Routing time must not go backwards. Request IDs use the `reconcile_tngo_enquiry_` prefix; event IDs use `outbox_tngo_enquiry_`. The application owns authorization, current routing proof, historical source reconstruction and exact receipt acknowledgement. The exporter never creates that authority itself.

While a reconciliation job is pending, the application rejects further reviewed/forwarded status changes with `ENQUIRY_RECONCILIATION_PENDING` (409). Both the primary read and atomic moderation transaction enforce this hold. It keeps the authorized version stable across a lost exporter/app acknowledgement. Closing or marking spam remains immediately available and blocks delivery; consent withdrawal also remains effective. A successful acknowledgement releases the hold: an existing-lead outcome permits further moderation without another export, while a no-create outcome supplies the separate current-version ordinary event for any subsequent reconciliation.

There are two outcomes:

- `existing_lead`: a unique native lead matches the stable reference, original exporter fingerprint, current configured company/team and any journal lead ID. Append a durable transition, retaining the original marker and lead. No native create or update occurs.
- `not_created`: the lead is absent **and** the durable prior checkpoint is `prepared`. Append a transition to the current fingerprint while preserving history. The application may acknowledge this receipt and release a separate ordinary current-version event. Reconciliation itself never creates a lead. An absent journal or `creating`/`complete` state is insufficient evidence and stays held.

The immutable public receipt is:

```js
{
  outcome: 'existing_lead' | 'not_created', leadId: positiveIntegerOrNull,
  previousFingerprint, currentFingerprint,
  previousSourceSha256, sourceSha256, requestId,
}
```

The journal transition also stores previous/current event IDs, with no sender, email, message or source body. Replaying the same authorized request after a lost acknowledgement returns the recorded receipt. Reuse with different metadata fails. Historical `not_created` receipts remain replayable even after the separate current-version export succeeds. Successive transitions form a strict hash chain; prior history cannot be dropped or altered.

## Private durable storage and compatibility

The file adapter preserves the catalogue adapter's Linux private atomic-write/fsync and single-writer lock checks. Its separate default directory is `~/.tngo-odoo/crm/`; the inherited filename is `catalog-state.json`. Directories must be mode 0700 and owned by the current non-switched user, with safe ancestors; files are mode 0600. Symlinks and hardlinks are rejected. A crash may leave `.writer.lock`; an operator must investigate the previous process/outcome before removing it.

Legacy schema-1 `creating`/`complete` entries remain readable with their original fingerprints. Writing `prepared` or a transition upgrades the document to schema 2. Existing entries are preserved. Old writers cannot read schema 2, so switch every writer sharing this journal together; do not run the old exporter against the upgraded journal or downgrade by deleting transition history.

Failures expose fixed error codes only. Missing or invalid trusted routing is `ROUTING_UNAVAILABLE`; source, storage and transport details do not cross the public error boundary. Changed input, duplicates, mismatches and uncertain outcomes require review. There is no autonomous repair scheduler.

## Verification

From the repository root, run `node --test integrations/odoo-candidate/crm-service/*.test.js`, or the repository's candidate test importer. Network fixtures are synthetic; they use no credentials and create no live leads. Injected storage tests cover pre/post-write failures, legacy migration, append-only history and no-create certainty.

The real Linux adapter tests preflight the checkout's ancestor ownership/modes. They explicitly skip when that location fails the production storage policy, without weakening the adapter or writing to a live home journal. A future authorized run can set `TNGO_CRM_TEST_ROOT` to a safe, private test directory; an explicitly invalid directory fails. This managed sandbox currently cannot supply acceptable ancestry, so **real filesystem permissions, locking and fsync acceptance remain unverified here**. Pure injected-storage tests do not establish those properties. Unsupported-platform rejection is checked separately off Linux.
