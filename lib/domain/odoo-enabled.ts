/** Odoo integrations require an explicit opt-in. Undefined and malformed values are off. */
export function isOdooEnabled(value:unknown):boolean {return value==='true';}
