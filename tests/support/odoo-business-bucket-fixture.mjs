import assert from 'node:assert/strict';

/** In-memory private R2 with actual conditional-write comparisons and snapshot reads. */
export function createBusinessBucketFixture() {
  const objects = new Map();
  const calls = [];
  let revision = 0;
  const bucket = {
    async get(key) {
      calls.push({ operation: 'get', key });
      const saved = objects.get(key);
      if (!saved) return null;
      const snapshot = { ...saved };
      return {
        etag: snapshot.etag, uploaded: new Date(snapshot.at), size: Buffer.byteLength(snapshot.text),
        text: async () => snapshot.text, json: async () => JSON.parse(snapshot.text),
      };
    },
    async put(key, body, options) {
      const existing = objects.get(key);
      const absent = options?.onlyIf instanceof Headers && options.onlyIf.get('if-none-match') === '*';
      const etag = options?.onlyIf?.etagMatches;
      assert.ok(absent || typeof etag === 'string', 'all business writes require a storage precondition');
      assert.equal(options.httpMetadata?.cacheControl, 'private, no-store');
      calls.push({ operation: 'put', key });
      if ((absent && existing) || (etag && etag !== existing?.etag)) return null;
      const text = typeof body === 'string' ? body : await new Response(body).text();
      const saved = { text, etag: `business-${++revision}`, at: new Date().toISOString() };
      objects.set(key, saved);
      return { etag: saved.etag };
    },
  };
  return { bucket, calls, records: () => [...objects].map(([key, value]) => ({ key, value: JSON.parse(value.text) })) };
}
