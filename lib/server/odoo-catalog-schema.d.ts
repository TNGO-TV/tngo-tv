export const ODOO_CATALOG_MAX_BYTES: number;
export const ODOO_CATALOG_MAX_AGE_MS: number;
export class OdooCatalogError extends Error { readonly code: string; constructor(code: string) }
export interface OdooCatalogState {
  schemaVersion: 1; companyId: 1; websiteId: 1;
  catalog: null | {
    source: 'odoo_native'; updatedAt: string; company: { id: 1; name: string };
    courses: Array<{ odoo_course_id: number; title: string; course_type: 'training' | 'documentation'; visibility: 'public' | 'connected' | 'members' | 'link'; enrollment_policy: 'public' | 'invite' }>;
  };
  mappings: Array<{ programmeId: string; odooCourseId: number; companyId: 1; websiteId: 1 }>;
  lastSync: null | { at: string; ok: true; code: 'SYNCED'; courseCount: number } | { at: string; ok: false; code: string; status?: number };
}
export interface OdooCatalogEnvelope { schemaVersion: 1; sequence: number; state: OdooCatalogState }
export function validateOdooCatalogState(value: unknown): OdooCatalogState;
export function validateOdooCatalogEnvelope(value: unknown): OdooCatalogEnvelope;
