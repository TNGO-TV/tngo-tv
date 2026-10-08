import assert from 'node:assert/strict';
import test from 'node:test';
import { parseRoutingConfiguration, resolveRoutingRoute, TNGO_ROUTE_IDS } from './routing.js';
import { routingFixture } from './test-support/routing.js';

test('trusted receipt gives immutable explicit mappings for the four TNGo intents only', () => {
  const original = structuredClone(routingFixture);
  const parsed = parseRoutingConfiguration(JSON.stringify(original));
  assert.deepEqual(parsed, original);
  assert.ok(Object.isFrozen(parsed) && Object.isFrozen(parsed.routes) && parsed.routes.every(Object.isFrozen));
  assert.deepEqual(TNGO_ROUTE_IDS, ['tngo.creator', 'tngo.teaching', 'tngo.advertising', 'tngo.brand']);
  original.routes[0].teamId = 999;
  for (const route of routingFixture.routes) assert.deepEqual(resolveRoutingRoute(parsed, route.routeId), { ...route, companyId: 1 });
  assert.equal(resolveRoutingRoute(parsed, 'manufacturer.any'), null);
  assert.equal(resolveRoutingRoute(undefined, 'tngo.advertising'), null);
  const partial = { ...routingFixture, routes: [routingFixture.routes[0]] };
  assert.equal(resolveRoutingRoute(partial, 'tngo.advertising'), null);
});

test('receipt rejects unverified shape, wrong company, arbitrary routes, future evidence and invalid native IDs', () => {
  for (const value of [undefined, null, '', 'invalid', ' '.repeat(8193), {}, [],
    { ...routingFixture, companyId: 2 }, { ...routingFixture, schemaVersion: 2 }, { ...routingFixture, bridgeContract: 'old' },
    { ...routingFixture, verifiedAt: '2999-01-01T00:00:00.000Z' }, { ...routingFixture, verifiedAt: '2026-02-30T00:00:00.000Z' },
    { ...routingFixture, evidenceSha256: 'unverified' }, { ...routingFixture, extra: 1 }, { ...routingFixture, routes: [] },
    { ...routingFixture, routes: [routingFixture.routes[0], routingFixture.routes[0]] },
    ...[{ routeId: 'manufacturer.any' }, { teamId: 0 }, { stageId: -1 }, { teamId: '4' }, { companyId: 2 }]
      .map(change => ({ ...routingFixture, routes: [{ ...routingFixture.routes[0], ...change }] })),
  ]) assert.equal(parseRoutingConfiguration(value), null);
});
