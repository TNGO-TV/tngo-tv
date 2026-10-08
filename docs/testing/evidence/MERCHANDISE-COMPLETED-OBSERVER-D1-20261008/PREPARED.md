# Completed-observer actual D1 runner — prepared only

The runner `scripts/acceptance/merchandise-completed-observer-d1.mjs` is prepared but has not been executed. No D1 result receipt exists from this preparation. Command owns its sequential execution after the parent's QA slot is released. No shared runtime was edited.

Dependencies: integrated completed observer from c2fb3edb with current retryAvailable follow-up; completed history with aggregated held projection; completed-history fixture and atomic writer. The Commerce lane intentionally does not duplicate or modify those shared implementations. The runner loads them from the checkout where Command runs it.

It seeds ten separate ephemeral Miniflare D1 bindings from the existing synthetic partial/partial/full lifecycle fixture. The observer and history factories execute unchanged against actual D1. A tracked prepared-statement wrapper retains exact native D1 statements while injecting narrowly identified acknowledgement loss or omitted receipt insertion. Synthetic provider facts include exact bundle hashes; no Stripe/Odoo requests or native mutation occur.

Planned cases: lost lease acknowledgement; lost result acknowledgement; dropped dispute order event; dropped provider audit; dropped provider outbox; mapping revoked during observation; earlier completed refund failing after later partial/full refunds; unknown read followed by blocked active retry and explicit expired recovery; sticky dispute with exact order receipt; missing original accounting completion pair. Failure cases must preserve the precommitted lease while rolling back every result/financial-status write.

Every successful case checks retained accounting bundle/receipt and credit identity where applicable. The report records source HEAD and SHA-256 hashes of observer, history, local source, accounting receipt and runner. On failure it writes partial case results and bounded error metadata rather than claiming acceptance. The script disposes its local Miniflare instance. It does not deploy, enable jobs, create credentials or access a production database.

When Command releases the slot, from the intended VPS checkout run:

```sh
TMPDIR=$PWD/.sites-runtime/settlement-test-tmp node scripts/acceptance/merchandise-completed-observer-d1.mjs
```

Expected output location: `docs/testing/evidence/MERCHANDISE-COMPLETED-OBSERVER-D1-20261008/result.json`. A prepared runner is not execution evidence.
