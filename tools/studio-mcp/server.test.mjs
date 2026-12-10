import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "./server.mjs";

test("MCP discovery and reads use the fixed Studio endpoint and preserve authorization", async (t) => {
  let status = 200;
  let disposed = 0;
  const server = createServer(() => ({
    async get(url, options) {
      assert.equal(url, "https://tngo.tv/api/studio/media-recovery");
      assert.equal(options.maxRedirects, 0);
      return {
        status: () => status,
        ok: () => status === 200,
        json: async () => ({
          recovery: { heartbeat: "recent", completedAt: "2026-12-10T10:15:00.000Z" },
          jobs: { processing: 2, failed: 0, stalled: 1, uncertainSubmissions: 0 },
          checks: [{ privateField: "must stay private" }],
        }),
        dispose: async () => {
          disposed++;
        },
      };
    },
  }));
  const client = new Client({ name: "tngo-mcp-test", version: "1" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ["get_processing_health"],
  );
  const call = () => client.callTool({ name: tools[0].name, arguments: {} });
  assert.deepEqual(JSON.parse((await call()).content[0].text), {
    heartbeat: "recent",
    lastCompletedAt: "2026-12-10T10:15:00.000Z",
    processing: 2,
    stalled: 1,
    failed: 0,
    uncertainSubmissions: 0,
  });
  for (const [code, expected] of [
    [401, /Sign in/],
    [403, /owner access/],
    [302, /unavailable/],
  ]) {
    status = code;
    const result = await call();
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, expected);
  }
  assert.equal(disposed, 4);
});
