/** Trusted installation receipt only; this module never queries or configures Odoo. */
export const TNGO_ROUTE_IDS = Object.freeze(['tngo.creator', 'tngo.teaching', 'tngo.advertising', 'tngo.brand']);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const keys = (value, expected) => Object.keys(value).length === expected.length && Object.keys(value).every(key => expected.includes(key));
const positive = value => Number.isSafeInteger(value) && value > 0;

export function parseRoutingConfiguration(value) {
  try {
    if (typeof value === 'string') {
      if (value.length > 8192) return null;
      value = JSON.parse(value);
    }
    if (!record(value) || !keys(value, ['schemaVersion', 'companyId', 'bridgeContract', 'verifiedAt', 'evidenceSha256', 'routes'])
        || value.schemaVersion !== 1 || value.companyId !== 1 || value.bridgeContract !== 'tngo-symbolic-routes-v1'
        || typeof value.verifiedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.verifiedAt)
        || !Number.isFinite(Date.parse(value.verifiedAt)) || new Date(value.verifiedAt).toISOString() !== value.verifiedAt
        || Date.parse(value.verifiedAt) > Date.now() || typeof value.evidenceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.evidenceSha256)
        || !Array.isArray(value.routes) || !value.routes.length || value.routes.length > TNGO_ROUTE_IDS.length) return null;
    const seen = new Set(), routes = [];
    for (const route of value.routes) {
      if (!record(route) || !keys(route, ['routeId', 'teamId', 'stageId']) || !TNGO_ROUTE_IDS.includes(route.routeId)
          || seen.has(route.routeId) || !positive(route.teamId) || !positive(route.stageId)) return null;
      seen.add(route.routeId);
      routes.push(Object.freeze({ routeId: route.routeId, teamId: route.teamId, stageId: route.stageId }));
    }
    return Object.freeze({ schemaVersion: 1, companyId: 1, bridgeContract: 'tngo-symbolic-routes-v1',
      verifiedAt: value.verifiedAt, evidenceSha256: value.evidenceSha256, routes: Object.freeze(routes) });
  } catch { return null; }
}

export function resolveRoutingRoute(configuration, routeId) {
  const routing = parseRoutingConfiguration(configuration);
  const route = routing?.routes.find(candidate => candidate.routeId === routeId);
  return route ? Object.freeze({ routeId: route.routeId, companyId: 1, teamId: route.teamId, stageId: route.stageId }) : null;
}
