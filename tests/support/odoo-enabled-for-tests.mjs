// Production keeps Odoo off unless ODOO_ENABLED is exactly "true" (T3-F). The existing
// Odoo-dependent suites exercise those integrations as if the opt-in were set, so the
// test process supplies an enabled gate. Tests that load lib/server/odoo-enabled.ts or
// inject their own gate (e.g. academy-odoo-disabled) still use theirs: a local or injected
// binding always shadows these globals.
globalThis.odooEnabled ??= () => true;
globalThis.requireOdooEnabled ??= () => {};
globalThis.odooDisabledResponse ??= () => Response.json({ message: "Unavailable." }, { status: 404, headers: { "cache-control": "private, no-store" } });
