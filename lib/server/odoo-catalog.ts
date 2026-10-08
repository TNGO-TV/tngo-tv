import { env } from 'cloudflare:workers';
import { listPublishedAcademyCourses, getPublishedAcademyCourse, type PublishedAcademyCourse } from './academy-public';
import { createAcademyAdapter, type AcademyCourseEnvelope } from './odoo-academy-adapter/index.js';
import { ODOO_CATALOG_MAX_AGE_MS, OdooCatalogError } from './odoo-catalog-schema.js';
import { readOdooCatalogSnapshot } from './odoo-catalog-store';
import { reconcileAcademyOdooLinks } from './academy-odoo-links';

export async function getOdooCatalogDashboard() {
  let snapshot: Awaited<ReturnType<typeof readOdooCatalogSnapshot>> = null;
  let storageStatus: 'missing' | 'available' | 'invalid' | 'unavailable' = 'missing';
  try {
    snapshot = await readOdooCatalogSnapshot(env.BUCKET);
    storageStatus = snapshot ? 'available' : 'missing';
  } catch (error) {
    storageStatus = error instanceof OdooCatalogError && error.code === 'INVALID_STORED_SNAPSHOT' ? 'invalid' : 'unavailable';
  }
  const sourceState = snapshot?.envelope.state ?? null;
  const catalogue = sourceState?.catalog ?? null;
  const age = catalogue ? Date.now() - Date.parse(catalogue.updatedAt) : null;
  const freshness = storageStatus !== 'available' ? storageStatus :
    sourceState?.lastSync?.ok === false ? 'refresh_failed' : !catalogue ? 'missing' :
      age !== null && (age < 0 || age > ODOO_CATALOG_MAX_AGE_MS) ? 'stale' : 'fresh';
  let attachmentStoreAvailable = true;
  let reconciled: Awaited<ReturnType<typeof reconcileAcademyOdooLinks>> = { state: null, links: [], conflicts: [] };
  try { reconciled = await reconcileAcademyOdooLinks(sourceState); }
  catch { attachmentStoreAvailable = false; }
  // If attachment storage cannot be checked, do not enrich from a potentially
  // conflicting machine mapping. Native course authority stays available.
  const state = reconciled.state;
  const odooCourses = new Map(catalogue?.courses.map(course => [course.odoo_course_id, course]) ?? []);
  const mappings = (state?.mappings ?? []).map(mapping => ({
    programmeId: mapping.programmeId, odooCourseId: mapping.odooCourseId,
    status: !odooCourses.has(mapping.odooCourseId) ? 'missing_in_odoo' :
      odooCourses.get(mapping.odooCourseId)?.visibility !== 'public' ? 'restricted' : 'current',
  }));
  let courses: AcademyCourseEnvelope<PublishedAcademyCourse>[] = [];
  let nativeCoursesAvailable = true;
  try {
    const academy = createAcademyAdapter({
      nativeCourses: { listPublishedAcademyCourses, getPublishedAcademyCourse },
      catalogStore: { read: async () => state },
    });
    courses = await academy.listPublishedCourses();
  } catch { nativeCoursesAvailable = false; }
  return {
    transferConfigured: /^[a-f0-9]{64}$/.test(env.TNGO_ODOO_CATALOG_TOKEN ?? ''),
    freshness, receivedAt: snapshot?.receivedAt ?? null, sourceUpdatedAt: catalogue?.updatedAt ?? null,
    sequence: snapshot?.envelope.sequence ?? null,
    sourceCourseCount: catalogue?.courses.length ?? null,
    mappingCount: state ? mappings.length : null,
    staleMappingCount: state ? mappings.filter(mapping => mapping.status === 'missing_in_odoo').length : null,
    restrictedMappingCount: state ? mappings.filter(mapping => mapping.status === 'restricted').length : null,
    lastSync: sourceState?.lastSync ? { at: sourceState.lastSync.at, ok: sourceState.lastSync.ok, code: sourceState.lastSync.code } : null,
    mappingIssues: mappings.filter(mapping => mapping.status !== 'current').slice(0, 100),
    attachmentStoreAvailable, ownerAttachmentCount: attachmentStoreAvailable ? reconciled.links.length : null,
    attachmentConflictCount: reconciled.conflicts.length, attachmentIssues: reconciled.conflicts.slice(0, 100),
    moduleReadiness: 'unknown' as const,
    nativeCoursesAvailable, nativeListLimit: 60, courses,
  };
}

export type OdooCatalogDashboard = Awaited<ReturnType<typeof getOdooCatalogDashboard>>;
