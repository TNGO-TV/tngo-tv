import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const output = await build({
  entryPoints: ["lib/server/log.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { logError, logEvent } = await import(
  "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
);

test("logs retain a correlation ID and failure class without copying private data", (t) => {
  const lines = [];
  for (const method of ["error", "info"]) t.mock.method(console, method, (s) => lines.push(s));
  const requestId = crypto.randomUUID();
  const context = {
    request: new Request("https://tngo.tv/?token=private", {
      headers: { "x-request-id": requestId, cookie: "private", authorization: "Bearer private" },
    }),
    email: "account@example.org",
    body: "private",
    status: 502,
  };
  logError("page.render", new TypeError("private", { cause: new SyntaxError("private") }), context);
  logEvent("page.ready", context);
  assert.equal(lines.length, 2);
  const [error, event] = lines.map((s) => JSON.parse(s));
  assert.deepEqual(error, {
    level: "error",
    scope: "page.render",
    requestId,
    status: 502,
    error: { type: "TypeError", cause: { type: "SyntaxError" } },
  });
  assert.deepEqual(event, { level: "event", scope: "page.ready", requestId, status: 502 });
  logEvent("bad@example.org", { requestId: "Bearer private" });
  assert.equal(JSON.parse(lines[2]).scope, "unknown");
  assert.doesNotMatch(lines.join(""), /private|example\.org|Bearer|authorization|cookie/i);
});

test("logging tolerates hostile data and unavailable console sinks", (t) => {
  t.mock.method(console, "error", () => {
    throw new Error("console unavailable");
  });
  assert.doesNotThrow(() => logError("page.render", new Error()));
  assert.doesNotThrow(() =>
    logEvent(
      "page.ready",
      new Proxy(
        {},
        {
          get() {
            throw new Error();
          },
        },
      ),
    ),
  );
});
