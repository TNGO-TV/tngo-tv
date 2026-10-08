import { fail, safeFailure } from './errors.js';

const MAX_COURSES = 10000;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const positiveId = value => Number.isSafeInteger(value) && value > 0;
const validTime = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value));
const initialState = () => ({ schemaVersion: 1, companyId: 1, websiteId: 1, catalog: null, mappings: [], lastSync: null });

function argumentsOnly(value, allowed) {
  if (!isObject(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).some(key => !allowed.includes(key))) fail('INVALID_ARGUMENT');
}

function programmeId(value, code = 'INVALID_ARGUMENT') {
  if (typeof value !== 'string' || !value.length || value.length > 256 || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) fail(code);
  return value;
}

function courseDto(value, code = 'INVALID_RESPONSE') {
  if (!isObject(value) || !positiveId(value.odoo_course_id) || typeof value.title !== 'string' ||
      !value.title.length || value.title.length > 4096 ||
      !['training', 'documentation'].includes(value.course_type) ||
      !['public', 'connected', 'members', 'link'].includes(value.visibility) ||
      !['public', 'invite'].includes(value.enrollment_policy)) fail(code);
  return {
    odoo_course_id: value.odoo_course_id, title: value.title, course_type: value.course_type,
    visibility: value.visibility, enrollment_policy: value.enrollment_policy,
  };
}

function companyDto(value, code = 'INVALID_RESPONSE') {
  if (!isObject(value) || value.id !== 1 || typeof value.name !== 'string' || !value.name.length || value.name.length > 4096) fail(code);
  return { id: 1, name: value.name };
}

function validateState(value) {
  if (value === null) return initialState();
  if (!isObject(value) || value.schemaVersion !== 1 || value.companyId !== 1 || value.websiteId !== 1 || !Array.isArray(value.mappings)) fail('INVALID_STORED_STATE');
  let catalog = null;
  if (value.catalog !== null) {
    if (!isObject(value.catalog) || value.catalog.source !== 'odoo_native' || !validTime(value.catalog.updatedAt) || !Array.isArray(value.catalog.courses) || value.catalog.courses.length > MAX_COURSES) fail('INVALID_STORED_STATE');
    let previousId = 0;
    const courses = value.catalog.courses.map(raw => {
      const course = courseDto(raw, 'INVALID_STORED_STATE');
      if (course.odoo_course_id <= previousId) fail('INVALID_STORED_STATE');
      previousId = course.odoo_course_id;
      return course;
    });
    catalog = { source: 'odoo_native', updatedAt: value.catalog.updatedAt, company: companyDto(value.catalog.company, 'INVALID_STORED_STATE'), courses };
  }
  const programmes = new Set(), odooIds = new Set();
  if (value.mappings.length > MAX_COURSES) fail('INVALID_STORED_STATE');
  const mappings = value.mappings.map(mapping => {
    if (!isObject(mapping) || mapping.companyId !== 1 || mapping.websiteId !== 1 || !positiveId(mapping.odooCourseId)) fail('INVALID_STORED_STATE');
    const id = programmeId(mapping.programmeId, 'INVALID_STORED_STATE');
    if (programmes.has(id) || odooIds.has(mapping.odooCourseId)) fail('INVALID_STORED_STATE');
    programmes.add(id); odooIds.add(mapping.odooCourseId);
    return { programmeId: id, odooCourseId: mapping.odooCourseId, companyId: 1, websiteId: 1 };
  });
  let lastSync = null;
  if (value.lastSync !== null) {
    const attempt = value.lastSync;
    if (!isObject(attempt) || !validTime(attempt.at) || typeof attempt.ok !== 'boolean') fail('INVALID_STORED_STATE');
    if (attempt.ok) {
      if (attempt.code !== 'SYNCED' || !Number.isInteger(attempt.courseCount) || attempt.courseCount < 0 || attempt.courseCount > MAX_COURSES) fail('INVALID_STORED_STATE');
      lastSync = { at: attempt.at, ok: true, code: 'SYNCED', courseCount: attempt.courseCount };
    } else {
      const failure = safeFailure(attempt);
      if (failure.code !== attempt.code || (attempt.status !== undefined && failure.status !== attempt.status)) fail('INVALID_STORED_STATE');
      lastSync = { at: attempt.at, ...failure };
    }
  }
  return { schemaVersion: 1, companyId: 1, websiteId: 1, catalog, mappings, lastSync };
}

function mappingStatus(state) {
  const available = new Set(state.catalog?.courses.map(course => course.odoo_course_id) ?? []);
  return state.mappings.map(mapping => ({
    ...mapping, stale: !available.has(mapping.odooCourseId),
    ...(!available.has(mapping.odooCourseId) ? { reason: 'not_in_current_published_catalog' } : {}),
  }));
}

function statusOf(state) {
  const mappings = mappingStatus(state);
  return {
    companyId: 1, websiteId: 1,
    snapshot: state.catalog ? { updatedAt: state.catalog.updatedAt, courseCount: state.catalog.courses.length } : null,
    mappingCount: mappings.length, staleMappings: mappings.filter(mapping => mapping.stale), lastSync: state.lastSync,
  };
}

/** Fixed TNGo scope. Client, store, and clock are trusted server-side dependencies. */
export function createCatalogService({ store, client, now = () => new Date().toISOString() }) {
  if (!store || typeof store.read !== 'function' || typeof store.transaction !== 'function' || typeof now !== 'function') fail('CONFIGURATION_ERROR');
  const timestamp = () => { const value = now(); if (!validTime(value)) fail('CONFIGURATION_ERROR'); return value; };

  async function sync(input = {}) {
    argumentsOnly(input, ['maxPages']);
    const maxPages = input.maxPages === undefined ? 100 : input.maxPages;
    if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 1000) fail('INVALID_ARGUMENT');
    return store.transaction(async tx => {
      const state = validateState(await tx.read());
      let next;
      try {
        if (!client || typeof client.readCompanyIdentity !== 'function' || typeof client.getNativeCoursePage !== 'function') fail('CONFIGURATION_ERROR');
        const company = companyDto(await client.readCompanyIdentity());
        const courses = [];
        let afterId = 0, complete = false;
        for (let pageNumber = 0; pageNumber < maxPages; pageNumber++) {
          const page = await client.getNativeCoursePage({ limit: 100, afterId });
          if (!isObject(page) || page.schema_version !== 1 || page.source !== 'odoo_native' || page.company_id !== 1 || page.website_id !== 1 || !Array.isArray(page.courses) || page.courses.length > 100) fail('INVALID_RESPONSE');
          let previousId = afterId;
          for (const raw of page.courses) {
            const course = courseDto(raw);
            if (course.odoo_course_id <= previousId) fail('INVALID_RESPONSE');
            previousId = course.odoo_course_id;
            courses.push(course);
          }
          if (courses.length > MAX_COURSES) fail('SNAPSHOT_TOO_LARGE');
          if (page.next_after_id === false) { complete = true; break; }
          if (!page.courses.length || !positiveId(page.next_after_id) || page.next_after_id !== previousId || page.next_after_id <= afterId) fail('INVALID_RESPONSE');
          afterId = page.next_after_id;
        }
        if (!complete) fail('PAGINATION_LIMIT');
        const at = timestamp();
        next = { ...state, catalog: { source: 'odoo_native', updatedAt: at, company, courses }, lastSync: { at, ok: true, code: 'SYNCED', courseCount: courses.length } };
      } catch (error) {
        const failure = safeFailure(error);
        const failed = { ...state, lastSync: { at: timestamp(), ...failure } };
        await tx.write(failed);
        return { ...failure, ...statusOf(failed) };
      }
      try { await tx.write(next); } catch (error) {
        // File-store writes are staged then replaced; retain the old snapshot on staging failure.
        const failure = safeFailure(error);
        const failed = { ...state, lastSync: { at: timestamp(), ...failure } };
        await tx.write(failed);
        return { ...failure, ...statusOf(failed) };
      }
      return { ok: true, code: 'SYNCED', ...statusOf(next) };
    });
  }

  async function setMapping(input) {
    argumentsOnly(input, ['programmeId', 'odooCourseId']);
    const id = programmeId(input.programmeId);
    if (!positiveId(input.odooCourseId)) fail('INVALID_ARGUMENT');
    return store.transaction(async tx => {
      const state = validateState(await tx.read());
      if (!state.catalog) fail('SNAPSHOT_REQUIRED');
      if (!state.catalog.courses.some(course => course.odoo_course_id === input.odooCourseId)) fail('STALE_MAPPING');
      if (state.mappings.some(mapping => mapping.odooCourseId === input.odooCourseId && mapping.programmeId !== id)) fail('MAPPING_COLLISION');
      const mapping = { programmeId: id, odooCourseId: input.odooCourseId, companyId: 1, websiteId: 1 };
      const mappings = [...state.mappings.filter(value => value.programmeId !== id), mapping].sort((a, b) => a.programmeId.localeCompare(b.programmeId));
      if (mappings.length > MAX_COURSES) fail('SNAPSHOT_TOO_LARGE');
      await tx.write({ ...state, mappings });
      return { ok: true, code: 'MAPPING_SAVED', mapping };
    });
  }

  async function removeMapping(input) {
    argumentsOnly(input, ['programmeId']);
    const id = programmeId(input.programmeId);
    return store.transaction(async tx => {
      const state = validateState(await tx.read());
      if (!state.mappings.some(mapping => mapping.programmeId === id)) fail('MAPPING_NOT_FOUND');
      await tx.write({ ...state, mappings: state.mappings.filter(mapping => mapping.programmeId !== id) });
      return { ok: true, code: 'MAPPING_REMOVED' };
    });
  }

  async function status() { return { ok: true, ...statusOf(validateState(await store.read())) }; }
  async function getSnapshot() { return validateState(await store.read()).catalog; }
  async function getMappings() { return mappingStatus(validateState(await store.read())); }

  return Object.freeze({ sync, status, getSnapshot, getMappings, setMapping, removeMapping });
}
