# Independent Creator posting scope review — before correction

Frozen target: 2ae26f2ca3cef669ea86c8be6f9f9755770c75dd. Exact source snapshots and hashes are preserved.

The actual service and transport fixture accepts posted replay after native account.move journal_id changes to a foreign configured value, and after reversed_entry_id becomes nonempty. Neither field is requested by lookup, although the native invoice_scope action rejects both. The unchanged probe and before result are preserved; Commerce owns the correction including complete receivable-line scope. No live native data or application source was changed by this review.

Existing native evidence was inspected: actual isolated Odoo20 imported data action, PostgreSQL stale-snapshot conflict and fresh-transaction replay, JSON2 service roundtrip and cleanup. Those are prior producer evidence, not independently repeated native runtime runs here.
