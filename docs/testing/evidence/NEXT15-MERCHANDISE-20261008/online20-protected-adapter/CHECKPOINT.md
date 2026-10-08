# Online20 protected merchandise composition checkpoint

Source builds on the frozen Online action20aa382 and current-tenant metadata7c9a964. No production request handler or native configuration is activated.

Implemented:
- lib/server/odoo-merchandise-json2.ts pins the existing tenant and protected key callback, native models/fields/domains, exact company/site context, bounded responses and no automatic mutation retry. Only a server-owned Online action descriptor enables its fixed run identity and two x_ marker/receipt aliases. The unavailable Python-addon method is rejected. Invoice attachment reads remain independent of shipping configuration.
- lib/server/odoo-online-merchandise-delivery.ts verifies the fixed external action/group identities, native model, reviewed source SHA256, absence of public/UI binding and exact current configuration. It repeats that proof around native snapshot reads, checks account/company/site/order/test marker and canonical order/address hashes, then makes one exact run call.
- Complete native receipt request and history hashes are verified before the existing gateway receives its small canonical receipt DTO. Order/partner/reference/revision identities and the previous-receipt chain must match. Private address/order snapshots are removed from that DTO.
- The existing gateway callback description now covers an accepted Online action as well as a separately installed addon; its runtime behavior is unchanged.

Validation:
- 215 tests passed across every merchandise test file, zero skipped/failed, concurrency2.
- The new adapter/transport set accounts for57 passing tests, including bridge-to-JSON2 HTTP composition with synthetic authenticated transport, source/group/model/public-binding drift, native account/order/address/line changes, caller mutation during awaits, one-attempt unknown outcomes, exact aliases, receipt corruption/retargeting/history and private-data removal.
- The existing action wrapper executes12 isolated XML behavior/rollback cases.
- Nonincremental TypeScript, focused ESLint and git diff --check passed.
- No full production build or current Online native execution is claimed by this checkpoint.

Exact remaining integration contract:
1. Import/full safe_eval/native locking and concurrency acceptance for the source-only XML/data module in a suitable isolated Odoo20 environment. The earlier real Odoo19 addon receipt remains separate.
2. Verify the actual installed reviewed action/model/admin-group numeric identities against the fixed external IDs and source hash. The current tenant does not have this action or its fields; no IDs are invented or configured.
3. Compose the existing protected VPS key reader with this closed transport in the accepted private bridge, preserving account mapping and no key transfer to the browser. No new key loader or generic RPC endpoint was added.
4. Exercise authenticated native JSON2 requests, reply-loss receipt reconciliation, explicit rate re-selection, rollback and a checkout writer using the same native order lock/current delivery evidence. Existing test-only Stripe and independently verified payment/refund evidence remain required.
5. Wire the already-built application only after that accepted native composition. Until then the request handler remains explicitly unconfigured.

The pinned source hash is of the reviewed action body, not a claim that it is currently installed. The backend compares full native receipt/request content and hashes; it does not claim that privileged native administrators cannot alter database records. There are no live orders, charges, refunds, carrier calls, dispatches, messages, credentials, hosting changes or deployment actions in this checkpoint.
