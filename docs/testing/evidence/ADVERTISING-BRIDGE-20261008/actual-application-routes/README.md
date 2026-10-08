# Actual advertising application composition — 8 October 2026

Owner GET/POST entrypoints now compose the durable native reconciliation queue when the dedicated commerce capability is configured. The fixed internal endpoint validates that distinct capability, request shape, transport restrictions and body bounds before the real service uses the primary database session.

The actual owner screen prepares the reviewed order reference and queues link/reconcile work. It displays bounded queued/completed request receipts and tells the user to Refresh for the confirmed result. It does not label a queued request as saved accounting. Sponsor views contain neither owner controls nor owner request history.

The integration fixture now runs the real owner, sponsor and internal HTTP routes with the real request queue, VPS client, native reader, Worker independent payment proof, guarded financial service and audit/outbox receipts. Only external native/provider responses, storage and authenticated identity ingress are isolated test fixtures.

Validation:47 focused checks pass with zero skips, including private-file checks and actual route configuration/same-email foreign-account probes. Twelve actual-component browser journeys pass at390/1440px, including pending→completed, partial refunds, dispute holds, failed/malformed-response recovery, sponsor isolation and owner revocation. Mobile queued screenshot visually reviewed. Nonincremental type-check and focused lint pass. Full combined verification follows separately.

No live capability was provisioned, no native or financial operation was activated, and no placement was externally sent or automatically published.
