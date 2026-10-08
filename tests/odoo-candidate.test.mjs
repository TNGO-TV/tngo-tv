// Keep the isolated integration candidate inside the application's required verifier.
// Child suites use synthetic transports/stores; real private-filesystem cases
// explicitly report their acceptance prerequisite instead of changing permissions.
import { readdir } from 'node:fs/promises';
import '../integrations/odoo-candidate/routing.test.js';

for (const directory of ['catalog-service', 'crm-service', 'bridge-service']) {
  const root = new URL(`../integrations/odoo-candidate/${directory}/`, import.meta.url);
  for (const name of (await readdir(root)).filter(name => name.endsWith('.test.js')).sort()) {
    await import(new URL(name, root));
  }
}
