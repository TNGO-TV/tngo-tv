# Atomic predecessor receipt guard

Reproduced on refund journal5e1104f7: removing the prior outbox receipt immediately before the lease batch still let the unchanged row advance to native_claimed and dispatch one native claim. Earlier read verification did not protect the paired receipt at the transactional boundary.

The journal now prepends both the exact prior row and its matching audit/outbox payload/hash guard to every successor write. Replay, get and pre-dispatch assertion batches also check the exact current pair. A missing predecessor rolls back the successor and prevents dispatch; loss before a native result save preserves uncertain leased state rather than manufacturing valid history.

53 focused checks (34 journal plus19 owner/local source) passed; nine actual local Miniflare/workerd D1 checks passed, including the predecessor-removal race. Types/lint passed. No schema or native behavior changed. Native/provider effects remain synthetic, no production access or deployment. Local D1 acceptance restores the exact removed synthetic fixture receipt only so later independent checks can proceed. Full verification and restored VPS checkpoint follow separately.
