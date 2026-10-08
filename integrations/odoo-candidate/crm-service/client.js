// Dedicated server transport: no caller-selected origin, model, method or company.
import { fail, guarded, CrmExportError } from './errors.js';
import { parseRoutingConfiguration, resolveRoutingRoute } from '../routing.js';

const ORIGIN = 'https://tngo-tv.odoo.com';
const FIELDS = ['id', 'company_id', 'team_id', 'x_tngo_enquiry_ref', 'x_tngo_enquiry_hash'];
const CREATE_FIELDS = ['name', 'type', 'contact_name', 'email_from', 'description', 'company_id', 'team_id', 'stage_id', 'user_id', 'x_tngo_enquiry_ref', 'x_tngo_enquiry_hash'];
const cancel = response => { try { Promise.resolve(response?.body?.cancel()).catch(() => {}); } catch {} };
const positive = v => Number.isSafeInteger(v) && v > 0;

export function createCrmClient(config) {
  if (typeof window !== 'undefined') fail('SERVER_ONLY');
  if (!config || typeof config !== 'object' || Array.isArray(config) || Object.keys(config).some(k => !['apiKey', 'database', 'fetch', 'timeoutMs', 'maxResponseBytes', 'routing'].includes(k))) fail('CONFIGURATION_ERROR');
  const routing = parseRoutingConfiguration(config.routing);
  if (!routing) fail('ROUTING_UNAVAILABLE');
  const { apiKey, database, fetch: fetchImpl = globalThis.fetch, timeoutMs = 15000, maxResponseBytes = 65536 } = config;
  if (typeof apiKey !== 'string' || !/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(apiKey) ||
      (database !== undefined && (typeof database !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(database))) ||
      typeof fetchImpl !== 'function' || !positive(timeoutMs) || timeoutMs > 120000 || !positive(maxResponseBytes) || maxResponseBytes > 1048576) fail('CONFIGURATION_ERROR');

  async function request(model, method, params) {
    if (!(['res.company', 'crm.team', 'crm.stage'].includes(model) && method === 'search_read')
        && !(model === 'crm.lead' && ['search_read', 'create'].includes(method))) fail('INVALID_ARGUMENT');
    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { reject(new CrmExportError('TIMEOUT')); controller.abort(); }, timeoutMs); });
    try {
      return await guarded('ODOO_FAILED', () => Promise.race([timeout, (async () => {
        const url = `${ORIGIN}/json/2/${model}/${method}`;
        const headers = { Authorization: `bearer ${apiKey}`, 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' };
        if (database !== undefined) headers['X-Odoo-Database'] = database;
        const response = await fetchImpl(url, {
          method: 'POST', headers, redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: controller.signal,
          body: JSON.stringify({ ...params, context: { allowed_company_ids: [1], active_test: false, tracking_disable: true, mail_create_nosubscribe: true, mail_create_nolog: true, mail_notify_force_send: false } }),
        });
        if (controller.signal.aborted) { cancel(response); fail('TIMEOUT'); }
        if (!response || !Number.isInteger(response.status) || typeof response.headers?.get !== 'function') fail('INVALID_RESPONSE');
        if (response.redirected || (response.status >= 300 && response.status < 400) || (response.url && response.url !== url)) { cancel(response); fail('REDIRECT_BLOCKED'); }
        if (response.status < 200 || response.status >= 300) { cancel(response); fail('ODOO_FAILED'); }
        if (!/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('content-type') ?? '') || typeof response.body?.getReader !== 'function') { cancel(response); fail('INVALID_RESPONSE'); }
        const length = response.headers.get('content-length');
        if (length !== null && (!/^\d+$/.test(length) || Number(length) > maxResponseBytes)) { cancel(response); fail('RESPONSE_TOO_LARGE'); }
        const reader = response.body.getReader(), chunks = [];
        const stop = () => { try { Promise.resolve(reader.cancel()).catch(() => {}); } catch {} };
        controller.signal.addEventListener('abort', stop, { once: true });
        let size = 0;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!(value instanceof Uint8Array)) fail('INVALID_RESPONSE');
            size += value.byteLength;
            if (size > maxResponseBytes) { stop(); fail('RESPONSE_TOO_LARGE'); }
            chunks.push(value);
          }
        } finally { controller.signal.removeEventListener('abort', stop); reader.releaseLock(); }
        try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size))); } catch { fail('INVALID_RESPONSE'); }
      })()]));
    } finally { clearTimeout(timer); controller.abort(); }
  }
  async function verifyRoutes(routes) {
    const company = await request('res.company', 'search_read', { domain: [['id', '=', 1]], fields: ['id'], limit: 2 });
    if (!Array.isArray(company) || company.length !== 1 || company[0]?.id !== 1) fail('ROUTING_UNAVAILABLE');
    const teamIds = [...new Set(routes.map(route => route.teamId))];
    const stageIds = [...new Set(routes.map(route => route.stageId))];
    const teams = await request('crm.team', 'search_read', { domain: [['id', 'in', teamIds], ['company_id', '=', 1]],
      fields: ['id', 'company_id', 'active'], limit: teamIds.length + 1 });
    if (!Array.isArray(teams) || teams.length !== teamIds.length || new Set(teams.map(team => team?.id)).size !== teams.length
        || teams.some(team => !teamIds.includes(team?.id) || !Array.isArray(team.company_id) || team.company_id[0] !== 1 || team.active !== true)) fail('ROUTING_UNAVAILABLE');
    const stages = await request('crm.stage', 'search_read', { domain: [['id', 'in', stageIds]],
      fields: ['id', 'team_ids', 'is_won'], limit: stageIds.length + 1 });
    if (!Array.isArray(stages) || stages.length !== stageIds.length || new Set(stages.map(stage => stage?.id)).size !== stages.length
        || stages.some(stage => !stageIds.includes(stage?.id) || stage.is_won !== false || !Array.isArray(stage.team_ids) || stage.team_ids.length !== 1)
        || routes.some(route => stages.find(stage => stage.id === route.stageId)?.team_ids[0] !== route.teamId)) fail('ROUTING_UNAVAILABLE');
    return { verified: true, companyId: 1, routeCount: routes.length };
  }
  async function verifyRouting(...args) {
    if (args.length) fail('INVALID_ARGUMENT');
    return verifyRoutes(routing.routes);
  }
  async function findByReference(...args) {
    const [reference, routeId] = args;
    if (args.length !== 2 || typeof routeId !== 'string' || typeof reference !== 'string' || !/^org_tngo:enquiry:[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(reference)) fail('INVALID_ARGUMENT');
    const route = resolveRoutingRoute(routing, routeId);
    if (!route) fail('ROUTING_UNAVAILABLE');
    const rows = await request('crm.lead', 'search_read', { domain: [['company_id', '=', 1], ['x_tngo_enquiry_ref', '=', reference]], fields: FIELDS, limit: 2, order: 'id asc' });
    if (!Array.isArray(rows) || rows.length > 2) fail('INVALID_RESPONSE');
    return rows.map(row => {
      if (!row || typeof row !== 'object' || !positive(row.id) || !Array.isArray(row.company_id) || row.company_id[0] !== 1 || !Array.isArray(row.team_id) || row.team_id[0] !== route.teamId || row.x_tngo_enquiry_ref !== reference || !/^[a-f0-9]{64}$/.test(row.x_tngo_enquiry_hash)) fail('LEAD_MISMATCH');
      return Object.fromEntries(FIELDS.map(field => [field, row[field]]));
    });
  }
  async function createLead(...args) {
    const [values, routeId] = args;
    if (args.length !== 2 || typeof routeId !== 'string') fail('INVALID_ARGUMENT');
    const route = resolveRoutingRoute(routing, routeId);
    if (!route) fail('ROUTING_UNAVAILABLE');
    if (!values || typeof values !== 'object' || Object.keys(values).length !== CREATE_FIELDS.length || Object.keys(values).some(k => !CREATE_FIELDS.includes(k)) ||
        values.company_id !== 1 || values.team_id !== route.teamId || values.stage_id !== route.stageId || values.user_id !== false || values.type !== 'opportunity' ||
        !['name', 'contact_name', 'email_from', 'description', 'x_tngo_enquiry_ref', 'x_tngo_enquiry_hash'].every(k => typeof values[k] === 'string' && values[k].length > 0) ||
        !/^org_tngo:enquiry:[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(values.x_tngo_enquiry_ref) || !/^[a-f0-9]{64}$/.test(values.x_tngo_enquiry_hash)) fail('INVALID_ARGUMENT');
    await verifyRoutes([route]);
    const result = await request('crm.lead', 'create', { vals_list: [{ ...values }] });
    if (!Array.isArray(result) || result.length !== 1 || !positive(result[0])) fail('INVALID_RESPONSE');
    return result[0];
  }
  return Object.freeze({ findByReference, createLead, verifyRouting });
}
