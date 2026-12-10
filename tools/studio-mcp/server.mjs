import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { HealthError, readProcessingHealth } from "./health.mjs";

export function createServer(getRequest) {
  const server = new McpServer({ name: "tngo-studio", version: "0.1.0" });
  server.registerTool(
    "get_processing_health",
    {
      description: "Read the recovery heartbeat and media-processing job counts from TNGO Studio.",
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    },
    async () => {
      try {
        const health = await readProcessingHealth(await getRequest());
        return { content: [{ type: "text", text: JSON.stringify(health) }] };
      } catch (error) {
        const message =
          error instanceof HealthError
            ? error.message
            : "Studio processing health is unavailable. Check the local browser and retry.";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    },
  );
  return server;
}
