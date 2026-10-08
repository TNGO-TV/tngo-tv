// Server-only: do not bundle this module or its configuration into a browser app.
import { Buffer } from 'node:buffer';

const MODEL = 'tngo.learning.course.mapping';
const METHOD = 'export_catalog';
const WEBSITE_FIELDS = ['id', 'name', 'company_id'];
const NATIVE_COURSE_FIELDS = ['id', 'name', 'channel_type', 'visibility', 'enroll', 'website_id'];
const CONFIG_KEYS = new Set([
  'origin', 'apiKey', 'database', 'companyId', 'websiteId',
  'fetch', 'timeoutMs', 'maxResponseBytes',
]);

export class OdooIntegrationError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'OdooIntegrationError';
    this.code = code;
    if (Number.isInteger(status)) this.status = status;
  }
}

function fail(code, message, status) {
  throw new OdooIntegrationError(code, message, status);
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function options(value, allowed, code = 'INVALID_ARGUMENT') {
  if (!object(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
      Reflect.ownKeys(value).some(key => !allowed.has(key))) {
    fail(code, 'Unsupported or invalid configuration/options.');
  }
}

function integer(value, minimum, maximum = Number.MAX_SAFE_INTEGER) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

function text(value, maximum = 4096) {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum;
}

function originFrom(value) {
  if (typeof value !== 'string' || !/^https:\/\/[^\s\\/?#@]+\/?$/.test(value)) {
    fail('CONFIGURATION_ERROR', 'Odoo origin must be an HTTPS origin without credentials, path, query, or fragment.');
  }
  let url;
  try { url = new URL(value); } catch {
    fail('CONFIGURATION_ERROR', 'Invalid Odoo HTTPS origin.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname ||
      url.pathname !== '/' || url.search || url.hash) {
    fail('CONFIGURATION_ERROR', 'Invalid Odoo HTTPS origin.');
  }
  return url.origin;
}

function invalidResponse() {
  fail('INVALID_RESPONSE', 'Odoo returned an unexpected response; no catalog data was accepted.');
}

function cancelBody(response) {
  // Cancellation is best effort and must not replace the sanitized error.
  try { Promise.resolve(response.body?.cancel()).catch(() => {}); } catch { /* ignored */ }
}

async function readBoundedJson(response, maximum, controller) {
  const length = response.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > maximum)) {
    cancelBody(response);
    controller.abort();
    fail('RESPONSE_TOO_LARGE', 'Odoo response exceeds the configured size limit.');
  }
  if (!response.body || typeof response.body.getReader !== 'function') invalidResponse();
  const reader = response.body.getReader();
  const cancelReader = () => {
    try { Promise.resolve(reader.cancel()).catch(() => {}); } catch { /* ignored */ }
  };
  controller.signal.addEventListener('abort', cancelReader, { once: true });
  if (controller.signal.aborted) cancelReader();
  let total = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) invalidResponse();
      total += value.byteLength;
      if (total > maximum) {
        cancelReader();
        controller.abort();
        fail('RESPONSE_TOO_LARGE', 'Odoo response exceeds the configured size limit.');
      }
      chunks.push(value);
    }
  } finally {
    controller.signal.removeEventListener('abort', cancelReader);
    reader.releaseLock();
  }
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total));
    return JSON.parse(json);
  } catch {
    invalidResponse();
  }
}

function httpError(response, body, catalog) {
  const status = response.status;
  const name = object(body) && typeof body.name === 'string' ? body.name : '';
  if (status === 401 || name === 'odoo.exceptions.AccessDenied' || name === 'werkzeug.exceptions.Unauthorized') {
    fail('AUTHENTICATION_FAILED', 'Odoo rejected the integration credentials.', status);
  }
  if (status === 403 || name === 'odoo.exceptions.AccessError') {
    fail('ACCESS_DENIED', 'The integration user cannot read the requested company or catalog.', status);
  }
  if (status === 404 && catalog) {
    fail('CATALOG_UNAVAILABLE', 'The course catalog endpoint is unavailable. Verify the learning bridge addon is installed and JSON-2 is available.', status);
  }
  if (status === 404) {
    fail('ENDPOINT_UNAVAILABLE', 'The Odoo JSON-2 endpoint or selected database is unavailable.', status);
  }
  if (status === 429) fail('RATE_LIMITED', 'Odoo rate limited this request. No retry was attempted.', status);
  fail('ODOO_REQUEST_FAILED', 'Odoo could not complete the read request. No retry was attempted.', status);
}

function validateCompany(value, companyId) {
  if (!Array.isArray(value) || value.length !== 1 || !object(value[0]) ||
      value[0].id !== companyId || !text(value[0].name)) invalidResponse();
  return { id: value[0].id, name: value[0].name };
}

function relationId(value) {
  if (!Array.isArray(value) || value.length !== 2 || !integer(value[0], 1) || !text(value[1])) invalidResponse();
  return value[0];
}

function validateWebsite(value, companyId, expectedId) {
  if (!object(value) || !integer(value.id, 1) || !text(value.name) ||
      (expectedId !== undefined && value.id !== expectedId) || relationId(value.company_id) !== companyId) invalidResponse();
  return { id: value.id, name: value.name, company_id: companyId };
}

function validateNativeCourses(value, companyId, websiteId, limit, afterId) {
  if (!Array.isArray(value) || value.length > limit + 1) invalidResponse();
  let previousId = afterId;
  const courses = value.map(course => {
    if (!object(course) || !integer(course.id, previousId + 1) || !text(course.name) ||
        !['training', 'documentation'].includes(course.channel_type) ||
        !['public', 'connected', 'members', 'link'].includes(course.visibility) ||
        !['public', 'invite'].includes(course.enroll) ||
        relationId(course.website_id) !== websiteId) invalidResponse();
    previousId = course.id;
    return {
      odoo_course_id: course.id, title: course.name, course_type: course.channel_type,
      visibility: course.visibility, enrollment_policy: course.enroll,
    };
  });
  const hasMore = courses.length > limit;
  return {
    schema_version: 1, source: 'odoo_native', company_id: companyId, website_id: websiteId,
    courses: courses.slice(0, limit), next_after_id: hasMore ? courses[limit - 1].odoo_course_id : false,
  };
}

function validateCatalog(value, companyId, websiteId, limit, afterId) {
  if (!object(value) || value.schema_version !== 1 || value.company_id !== companyId ||
      value.website_id !== websiteId || !Array.isArray(value.courses) || value.courses.length > limit ||
      !(value.next_after_id === false || integer(value.next_after_id, afterId + 1))) invalidResponse();
  let lastId = afterId;
  const externalKeys = new Set();
  const courseIds = new Set();
  const courses = value.courses.map(course => {
    if (!object(course) || !integer(course.mapping_id, lastId + 1) ||
        !integer(course.odoo_course_id, 1) || !text(course.external_key, 128) ||
        course.external_key.trim() !== course.external_key ||
        externalKeys.has(course.external_key) || courseIds.has(course.odoo_course_id) ||
        !text(course.title) || !['training', 'documentation'].includes(course.course_type) ||
        !text(course.visibility, 64) || !text(course.enrollment_policy, 64) ||
        (value.next_after_id !== false && course.mapping_id > value.next_after_id)) invalidResponse();
    lastId = course.mapping_id;
    externalKeys.add(course.external_key);
    courseIds.add(course.odoo_course_id);
    return {
      mapping_id: course.mapping_id,
      external_key: course.external_key,
      odoo_course_id: course.odoo_course_id,
      title: course.title,
      course_type: course.course_type,
      visibility: course.visibility,
      enrollment_policy: course.enrollment_policy,
    };
  });
  return {
    schema_version: 1, company_id: companyId, website_id: websiteId,
    courses, next_after_id: value.next_after_id,
  };
}

/** Create one client per server-owned company/website, never from request input. */
export function createOdooLearningClient(config) {
  if (typeof window !== 'undefined') fail('SERVER_ONLY', 'The Odoo client must run on the server.');
  options(config, CONFIG_KEYS, 'CONFIGURATION_ERROR');
  const origin = originFrom(config.origin);
  const { apiKey, database, companyId, websiteId } = config;
  const fetchImpl = config.fetch === undefined ? globalThis.fetch : config.fetch;
  const timeoutMs = config.timeoutMs === undefined ? 15000 : config.timeoutMs;
  const maxResponseBytes = config.maxResponseBytes === undefined ? 1024 * 1024 : config.maxResponseBytes;
  if (typeof apiKey !== 'string' || !/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(apiKey) ||
      (database !== undefined && (typeof database !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(database))) ||
      !integer(companyId, 1) || (websiteId !== undefined && !integer(websiteId, 1)) ||
      typeof fetchImpl !== 'function' || !integer(timeoutMs, 1, 120000) ||
      !integer(maxResponseBytes, 1, 10 * 1024 * 1024)) {
    fail('CONFIGURATION_ERROR', 'Invalid Odoo server configuration. Check credentials, IDs, database, and request limits.');
  }

  async function request(model, method, params, { catalog = false, websiteContext = false } = {}) {
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new OdooIntegrationError('TIMEOUT', 'Odoo request exceeded the configured timeout.'));
        controller.abort();
      }, timeoutMs);
    });
    try {
      return await Promise.race([timeout, (async () => {
        const url = `${origin}/json/2/${model}/${method}`;
        const headers = {
          'Content-Type': 'application/json; charset=utf-8',
          Accept: 'application/json',
          Authorization: `bearer ${apiKey}`,
          'User-Agent': 'TNGo-Odoo-Learning-Bridge/0.1',
        };
        if (database !== undefined) headers['X-Odoo-Database'] = database;
        const context = { allowed_company_ids: [companyId] };
        if (websiteContext && websiteId !== undefined) context.website_id = websiteId;
        const response = await fetchImpl(url, {
          method: 'POST', headers,
          body: JSON.stringify({ ...params, context }),
          redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: controller.signal,
        });
        if (controller.signal.aborted) {
          if (response) cancelBody(response);
          fail('TIMEOUT', 'Odoo request exceeded the configured timeout.');
        }
        if (!response || !integer(response.status, 100, 599) || typeof response.headers?.get !== 'function') invalidResponse();
        if (response.redirected || (response.status >= 300 && response.status < 400) ||
            (response.url && response.url !== url)) {
          cancelBody(response);
          fail('REDIRECT_BLOCKED', 'Odoo redirects are blocked to keep credentials on the configured endpoint.');
        }
        const isJson = /^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type') ?? '');
        const success = response.status >= 200 && response.status < 300;
        if (!isJson) {
          cancelBody(response);
          if (!success) httpError(response, null, catalog);
          invalidResponse();
        }
        const body = await readBoundedJson(response, maxResponseBytes, controller);
        if (!success) httpError(response, body, catalog);
        return body;
      })()]);
    } catch (error) {
      if (error instanceof OdooIntegrationError) throw error;
      // Neither raw transport errors nor Odoo debug/message bodies cross this boundary.
      fail('NETWORK_ERROR', 'The Odoo read request failed before a valid response was received.');
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }

  async function readCompanyIdentity(...args) {
    if (args.length) fail('INVALID_ARGUMENT', 'Company identity uses server configuration and accepts no arguments.');
    const body = await request('res.company', 'read', { ids: [companyId], fields: ['name'] });
    return validateCompany(body, companyId);
  }

  async function listCompanyWebsites(...args) {
    if (args.length) fail('INVALID_ARGUMENT', 'Website discovery uses server configuration and accepts no arguments.');
    const body = await request('website', 'search_read', {
      domain: [['company_id', '=', companyId]], fields: WEBSITE_FIELDS, order: 'id asc', limit: 101,
    }, { websiteContext: true });
    if (!Array.isArray(body)) invalidResponse();
    if (body.length > 100) fail('PAGINATION_LIMIT', 'Website discovery exceeded its 100-record limit. No partial list was accepted.');
    let previousId = 0;
    return body.map(value => {
      const website = validateWebsite(value, companyId);
      if (website.id <= previousId) invalidResponse();
      previousId = website.id;
      return website;
    });
  }

  async function getNativeCoursePage(input = {}) {
    options(input, new Set(['limit', 'afterId']));
    if (websiteId === undefined) fail('CONFIGURATION_ERROR', 'Configure the server-owned Odoo website ID before reading native courses.');
    const limit = input.limit === undefined ? 100 : input.limit;
    const afterId = input.afterId === undefined ? 0 : input.afterId;
    if (!integer(limit, 1, 100) || !integer(afterId, 0, Number.MAX_SAFE_INTEGER - 1)) {
      fail('INVALID_ARGUMENT', 'Course limit must be 1–100 and afterId must be a nonnegative safe integer.');
    }
    const websites = await request('website', 'read', {
      ids: [websiteId], fields: WEBSITE_FIELDS,
    }, { websiteContext: true });
    if (!Array.isArray(websites) || websites.length !== 1) invalidResponse();
    validateWebsite(websites[0], companyId, websiteId);
    // Ownership is checked again in this query because calls use separate transactions.
    const body = await request('slide.channel', 'search_read', {
      domain: [
        ['website_id', '=', websiteId], ['website_id.company_id', '=', companyId],
        ['active', '=', true], ['is_published', '=', true], ['id', '>', afterId],
      ],
      fields: NATIVE_COURSE_FIELDS, order: 'id asc', limit: limit + 1,
    }, { websiteContext: true });
    return validateNativeCourses(body, companyId, websiteId, limit, afterId);
  }

  async function getCatalogPage(input = {}) {
    options(input, new Set(['limit', 'afterId']));
    if (websiteId === undefined) fail('CONFIGURATION_ERROR', 'Configure the server-owned Odoo website ID before reading the catalog.');
    const limit = input.limit === undefined ? 100 : input.limit;
    const afterId = input.afterId === undefined ? 0 : input.afterId;
    if (!integer(limit, 1, 100) || !integer(afterId, 0, Number.MAX_SAFE_INTEGER - 1)) {
      fail('INVALID_ARGUMENT', 'Catalog limit must be 1–100 and afterId must be a nonnegative safe integer.');
    }
    const body = await request(MODEL, METHOD, {
      company_id: companyId, website_id: websiteId, limit, after_id: afterId,
    }, { catalog: true });
    return validateCatalog(body, companyId, websiteId, limit, afterId);
  }

  async function* iterateCatalogPages(input = {}) {
    options(input, new Set(['pageSize', 'maxPages']));
    const pageSize = input.pageSize === undefined ? 100 : input.pageSize;
    const maxPages = input.maxPages === undefined ? 1000 : input.maxPages;
    if (!integer(pageSize, 1, 100) || !integer(maxPages, 1, 10000)) {
      fail('INVALID_ARGUMENT', 'pageSize must be 1–100 and maxPages must be 1–10000.');
    }
    let afterId = 0;
    const externalKeys = new Set();
    const courseIds = new Set();
    for (let pageNumber = 0; pageNumber < maxPages; pageNumber++) {
      const page = await getCatalogPage({ limit: pageSize, afterId });
      for (const course of page.courses) {
        if (externalKeys.has(course.external_key) || courseIds.has(course.odoo_course_id)) invalidResponse();
        externalKeys.add(course.external_key);
        courseIds.add(course.odoo_course_id);
      }
      yield page;
      if (page.next_after_id === false) return;
      afterId = page.next_after_id;
    }
    fail('PAGINATION_LIMIT', 'Catalog page limit reached before completion. The partial result is not a complete catalog.');
  }

  // No generic RPC escape hatch and no writable methods are exposed.
  return Object.freeze({ readCompanyIdentity, listCompanyWebsites, getNativeCoursePage, getCatalogPage, iterateCatalogPages });
}
