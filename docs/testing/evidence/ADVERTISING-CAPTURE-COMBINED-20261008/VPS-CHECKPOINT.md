# Restore-verified VPS source checkpoint — 8 October 2026,13:32UTC

Receipt: /home/ammosync/.tngo-odoo/backups/next15-advertising-capture-online20-20261008T133217Z/CHECKPOINT-RECEIPT.json

SHA256: fc8a6a97f6999f4a1df2ee463586f5a1099c62f6a153d339fed6267f3044ffd3

Integrated source:6f0426888779a29919a535c96eab97f729d3c81a; application verification:267c6c5009f4b89f7fd6b2fb27ef1f214fbc85c1. Following commits contain independent review, actual20 acceptance harnesses/evidence and reconciliation records. All1963 integrated tracked files were restored and compared against their exact Git blob hashes; bundle verification and bare-clone fsck passed.

All existing lane snapshots also restore successfully and were stable across capture. Media:f3cdb2b985ebadf276f9b2b08821e592579390c4 (1767files); Templates:267c6c5009f4b89f7fd6b2fb27ef1f214fbc85c1 (1919files); Commerce:f1fe1c2aa91934be21a95596bace695e9216e6ad (1290files). Newer lane work and overlays are explicitly unfinished and not counted as integrated acceptance.

Canonical acceptance7/15; verified combined run2105passed,9skipped,0failed;63 migrations. Additional private-filesystem supplement passes are preserved separately. Previous copies, including12:17 and its Media supplement, remain intact.

VPS-only source/evidence backup. Credentials, real customer/media databases, provider state, runtime caches and off-host copies are excluded. No production mutation or activation. Existing lanes continue after this checkpoint.
