# TNGo Odoo integration candidate

This source candidate extends the existing TNGo integration. It has not been
installed, scheduled or run against a provider. `UPSTREAM-SOURCE.json` records
SHA-256 identities for the copied upstream files. The upstream directory was not
a Git repository, so its commit is explicitly null. Original source, credentials,
settings and live journals were not edited or copied as runtime state.

## What is included

The catalogue service and its catalogue protocol remain compatible. Preserve the
whole relative layout: `src/`, `catalog-service/`, `crm-service/`,
`bridge-service/` and the new shared `routing.js`. The CRM and bridge candidates
support these explicit symbolic intents in company 1 only:

| Intent | Symbolic route | Native mapping reported in this task's coordinated evidence |
| --- | --- | --- |
| Creator | `tngo.creator` | Team 4, initial stage 5 |
| Teaching | `tngo.teaching` | Team 5, initial stage 10 |
| Advertising | `tngo.advertising` | Team 6, initial stage 15 |
| Brand | `tngo.brand` | Team 6, initial stage 15 |

This table is evidence context, not an installed configuration or code default.
Production routing must come from a separately installed verification receipt.
The application and bridge must use the same approved receipt. The browser sends
only an intent; it cannot select native company/team/stage IDs. Manufacturer
contact permission is not TNGo CRM-routing consent.

## Reviewable installation requirements

1. Validate this complete candidate and the matching application API release.
   Preserve existing provider, publication and consent controls. Installation is
   not authorization to schedule exports or perform provider writes.
2. Follow the existing deployment backup procedure and preserve the current VPS
   CRM journal before replacing code. Keep one writer using the same journal;
   do not create a clean journal as an upgrade or recovery shortcut.
3. Verify native company/team/stage IDs through the existing readonly API. Teams
   must be active and belong to company 1; each initial stage must have exactly
   that team's singleton `team_ids` association and `is_won:false`. Names alone
   are insufficient. Record the actual UTC verification time and evidence digest.
4. Install the nonsecret receipt in a trusted absolute file outside public assets
   and source. Its file and ancestors must be owned by root/the process user,
   must not be writable by group/others, and must not be symlinks. The reader
   accepts only a regular single-link file of at most 8192 bytes. It changes no
   permissions, secrets or environment settings.
5. Install the same receipt in the application's hosted
   `TNGO_ODOO_CRM_ROUTES_JSON` setting through the applicable release workflow.
   Preserve the independent existing tokens and Odoo key. See the bridge README
   for their protected readers; there is no token-value command argument.
6. After the matching application endpoints and source are validated and released,
   explicitly run only the authorized bounded command. Record release identity,
   installed configuration evidence, actual private-filesystem acceptance and
   live acceptance separately from synthetic tests.

The exact receipt shape is below. Placeholders deliberately make this example
invalid; it is not a ready-to-install receipt. Include only verified routes.

```json
{
  "schemaVersion": 1,
  "companyId": 1,
  "bridgeContract": "tngo-symbolic-routes-v1",
  "verifiedAt": "<actual ISO UTC timestamp with milliseconds>",
  "evidenceSha256": "<actual 64-character lowercase evidence digest>",
  "routes": [
    { "routeId": "tngo.creator", "teamId": 4, "stageId": 5 },
    { "routeId": "tngo.teaching", "teamId": 5, "stageId": 10 },
    { "routeId": "tngo.advertising", "teamId": 6, "stageId": 15 },
    { "routeId": "tngo.brand", "teamId": 6, "stageId": 15 }
  ]
}
```

Absent or invalid receipts and unconfigured routes fail `ROUTING_UNAVAILABLE`.
Receipt parsing does not assert live verification. Each pass revalidates native
company/team/stage ownership; each create revalidates the selected route before
sending. Existing lead lookups also check the configured team, company and stable
reference/hash, without requiring the lead to remain at its initial stage.

## Commands and recovery

```sh
node bridge-service/cli.js push-catalog --origin https://tngotv.com
node bridge-service/cli.js export-enquiries --origin https://tngotv.com --routing-config /absolute/path/to/verified-routes.json
node bridge-service/cli.js reconcile-enquiries --origin https://tngotv.com --routing-config /absolute/path/to/verified-routes.json
```

These are operator examples, not commands executed during this source task. The
latter two require routing validation before reading any key/token. Reconciliation
processes only existing owner-authorized requests, records exact historical and
current fingerprints/digests, and acknowledges a durable outcome. It never edits
or replaces an existing Odoo lead. A proved `not_created` outcome allows a later
normal export; an uncertain create remains held. No automatic retry, journal
reset, lock removal, provider activation, marketing or email send is added.

The new journal reader accepts the prior schema and the new version with durable
`prepared` checkpoints and reconciliation transitions. After such a write, rolling
back only the old binary is unsafe because it cannot read the new schema. Retain
the upgraded compatible reader and complete the documented recovery, or prepare
an explicitly reviewed rollback that preserves all receipts and lead identities.
Never delete transitions or restore a stale journal to make an old writer run.

## Verification limits

Run the application verifier and candidate tests from the repository's Linux
Node 22.13+ environment. The actual-app tests default to this repository and use
synthetic DB, bucket and provider responses. They do not access a live Odoo system.
Real private-filesystem checks remain explicit deployment acceptance: restricted
workspace ancestors failed the existing safety policy, so filesystem behavior is
covered by injected fixtures and incompatible real checks are reported as skipped.
No real credentials, live journal files or configured production routes were read.
