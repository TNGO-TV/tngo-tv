const MAX_ROWS = 10000;
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const positiveId = value => Number.isSafeInteger(value) && value > 0;
const identity = value => typeof value === 'string' && value.length > 0 && value.length <= 256 &&
  value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
const timestamp = value => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

export class AcademyAdapterError extends Error {
  constructor(code) {
    super(code);
    this.name = 'AcademyAdapterError';
    this.code = code;
  }
}

function fail(code) { throw new AcademyAdapterError(code); }

function argumentsOnly(value, allowed, code = 'INVALID_ARGUMENT') {
  if (!object(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).some(key => !allowed.includes(key))) fail(code);
}

function nativeCourse(value) {
  // Publication, rights and access are checked by the trusted native readers,
  // never inferred from an Odoo row or reimplemented here.
  if (!object(value) || !identity(value.id) || !identity(value.slug)) fail('INVALID_NATIVE_RESPONSE');
  return value;
}

function readCatalogState(value, at, maxAge) {
  if (value === null) return { status: 'catalog_unavailable' };
  if (!object(value) || value.schemaVersion !== 1 || value.companyId !== 1 || value.websiteId !== 1 ||
      !Array.isArray(value.mappings) || value.mappings.length > MAX_ROWS) fail('INVALID_CATALOG_STATE');
  const mappings = new Map(), odooIds = new Set();
  for (const mapping of value.mappings) {
    if (!object(mapping) || mapping.companyId !== 1 || mapping.websiteId !== 1 ||
        !identity(mapping.programmeId) || !positiveId(mapping.odooCourseId) ||
        mappings.has(mapping.programmeId) || odooIds.has(mapping.odooCourseId)) fail('INVALID_CATALOG_STATE');
    mappings.set(mapping.programmeId, mapping.odooCourseId);
    odooIds.add(mapping.odooCourseId);
  }
  if (value.catalog === null) return { status: 'catalog_unavailable' };
  const catalog = value.catalog;
  if (!object(catalog) || catalog.source !== 'odoo_native' || !timestamp(catalog.updatedAt) ||
      !object(catalog.company) || catalog.company.id !== 1 ||
      !Array.isArray(catalog.courses) || catalog.courses.length > MAX_ROWS) fail('INVALID_CATALOG_STATE');
  const courses = new Map();
  let previousId = 0;
  for (const row of catalog.courses) {
    if (!object(row) || !positiveId(row.odoo_course_id) || row.odoo_course_id <= previousId ||
        typeof row.title !== 'string' || !row.title.trim() || row.title.length > 4096 ||
        !['training', 'documentation'].includes(row.course_type) ||
        !['public', 'connected', 'members', 'link'].includes(row.visibility) ||
        !['public', 'invite'].includes(row.enrollment_policy)) fail('INVALID_CATALOG_STATE');
    previousId = row.odoo_course_id;
    courses.set(row.odoo_course_id, row);
  }
  // Withhold enrichment after a failed refresh, even if the last good snapshot
  // is recent. It remains available to the catalogue service for operations.
  if (!object(value.lastSync) || typeof value.lastSync.ok !== 'boolean' || !timestamp(value.lastSync.at)) {
    fail('INVALID_CATALOG_STATE');
  }
  if (!value.lastSync.ok) return { status: 'catalog_refresh_failed' };
  if (value.lastSync.code !== 'SYNCED' || value.lastSync.at !== catalog.updatedAt ||
      value.lastSync.courseCount !== courses.size) fail('INVALID_CATALOG_STATE');
  const age = at - Date.parse(catalog.updatedAt);
  if (age < 0 || age > maxAge) return { status: 'catalog_stale' };
  return { status: 'ready', mappings, courses, updatedAt: catalog.updatedAt };
}

function join(course, catalog) {
  const envelope = (metadataStatus, odooMetadata = null) => ({ course, metadataStatus, odooMetadata });
  if (catalog.status !== 'ready') return envelope(catalog.status);
  const id = catalog.mappings.get(course.id);
  if (id === undefined) return envelope('unmapped');
  const metadata = catalog.courses.get(id);
  if (!metadata) return envelope('stale_mapping');
  // Native publication does not authorize disclosure of restricted Odoo text.
  if (metadata.visibility !== 'public') return envelope('restricted_metadata');
  return envelope('mapped', {
    source: 'odoo_native', companyId: 1, websiteId: 1, odooCourseId: id,
    title: metadata.title, courseType: metadata.course_type, visibility: 'public',
    enrollmentPolicy: metadata.enrollment_policy, snapshotUpdatedAt: catalog.updatedAt,
  });
}

/**
 * Trusted server composition only. Native readers must be the existing TNGo
 * publication-gated readers; catalogStore.read must return one atomic state.
 * This adapter never syncs, writes, grants access, or fetches protected media.
 */
export function createAcademyAdapter(options) {
  argumentsOnly(options, ['nativeCourses', 'catalogStore', 'now', 'maxSnapshotAgeMs'], 'CONFIGURATION_ERROR');
  if (typeof window !== 'undefined') fail('SERVER_ONLY');
  const { nativeCourses, catalogStore, now = Date.now, maxSnapshotAgeMs = DEFAULT_MAX_AGE_MS } = options;
  if (!nativeCourses || typeof nativeCourses.listPublishedAcademyCourses !== 'function' ||
      typeof nativeCourses.getPublishedAcademyCourse !== 'function' ||
      !catalogStore || typeof catalogStore.read !== 'function' || typeof now !== 'function' ||
      !Number.isSafeInteger(maxSnapshotAgeMs) || maxSnapshotAgeMs < 1 || maxSnapshotAgeMs > 30 * DEFAULT_MAX_AGE_MS) {
    fail('CONFIGURATION_ERROR');
  }

  async function catalog() {
    const at = now();
    if (!Number.isSafeInteger(at) || at < 0) fail('CONFIGURATION_ERROR');
    let state;
    try { state = await catalogStore.read(); }
    catch { return { status: 'catalog_unavailable' }; }
    try { return readCatalogState(state, at, maxSnapshotAgeMs); }
    catch { return { status: 'catalog_invalid' }; }
  }

  async function listPublishedCourses(input = {}) {
    argumentsOnly(input, ['channelSlug']);
    if (input.channelSlug !== undefined && !identity(input.channelSlug)) fail('INVALID_ARGUMENT');
    let courses;
    try { courses = await nativeCourses.listPublishedAcademyCourses(input.channelSlug); }
    catch { fail('NATIVE_COURSES_UNAVAILABLE'); }
    if (!Array.isArray(courses) || courses.length > MAX_ROWS) fail('INVALID_NATIVE_RESPONSE');
    const seen = new Set();
    for (const course of courses) {
      nativeCourse(course);
      if (seen.has(course.id)) fail('INVALID_NATIVE_RESPONSE');
      seen.add(course.id);
    }
    if (!courses.length) return [];
    const state = await catalog();
    return courses.map(course => join(course, state));
  }

  async function getPublishedCourse(input) {
    argumentsOnly(input, ['value', 'lookup']);
    const lookup = input.lookup ?? 'slug';
    if (!identity(input.value) || !['slug', 'id'].includes(lookup)) fail('INVALID_ARGUMENT');
    let course;
    try { course = await nativeCourses.getPublishedAcademyCourse(input.value, lookup); }
    catch { fail('NATIVE_COURSES_UNAVAILABLE'); }
    if (course === null) return null;
    nativeCourse(course);
    if (course[lookup] !== input.value) fail('INVALID_NATIVE_RESPONSE');
    return join(course, await catalog());
  }

  return Object.freeze({ listPublishedCourses, getPublishedCourse });
}
