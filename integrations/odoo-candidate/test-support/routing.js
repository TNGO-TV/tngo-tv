// Deliberately synthetic IDs and evidence. Never install this test receipt.
export const routingFixture = Object.freeze({
  schemaVersion: 1, companyId: 1, bridgeContract: 'tngo-symbolic-routes-v1',
  verifiedAt: '2026-01-01T00:00:00.000Z', evidenceSha256: 'c'.repeat(64),
  routes: Object.freeze(['creator', 'teaching', 'advertising', 'brand'].map((intent, index) =>
    Object.freeze({ routeId: `tngo.${intent}`, teamId: 104 + index, stageId: 204 + index }))),
});
