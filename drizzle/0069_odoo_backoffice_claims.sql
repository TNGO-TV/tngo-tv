-- Short claims that serialize writes to the Odoo back office per subject
-- (customer, shop order, Creator invoice) across Worker isolates.
CREATE TABLE odoo_backoffice_claims (
 claim_key TEXT PRIMARY KEY NOT NULL CHECK(length(claim_key) BETWEEN 8 AND 200),
 token TEXT NOT NULL CHECK(length(token) BETWEEN 16 AND 80),
 expires_at INTEGER NOT NULL CHECK(expires_at > 0)
);
