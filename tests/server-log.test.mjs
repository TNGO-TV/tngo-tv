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
  function failingHandler() {
    return new TypeError("Failed to load profile for account@example.org", {
      cause: new SyntaxError("Invalid JSON"),
    });
  }
  logError("page.render", failingHandler(), context);
  logEvent("page.ready", context);
  assert.equal(lines.length, 2);
  const [error, event] = lines.map((s) => JSON.parse(s));
  assert.equal(error.error.type, "TypeError");
  assert.equal(error.error.message, "Failed to load profile for [redacted]");
  assert.ok(error.error.stack.some((frame) => frame.includes("failingHandler")));
  assert.equal(error.error.cause.message, "Invalid JSON");
  assert.deepEqual(event, {
    level: "event",
    scope: "page.ready",
    requestId,
    method: "GET",
    pathname: "/",
    status: 502,
  });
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

test("redacts sensitive substrings in messages, frames, causes and request paths", (t) => {
  const lines = [];
  t.mock.method(console, "error", (s) => lines.push(s));
  const markers = [
    "member@example.org",
    "Bearer tiny-token",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig",
    "Cookie: a=private; b=other",
    "Set-Cookie: session=private",
    "f".repeat(24),
    "AbCd09+/".repeat(3),
    "sk_short",
    "pk_short",
    "rk_short",
    "whsec_short",
    "https://tngo.tv/news?hidden=value",
  ];
  for (const marker of markers) {
    const failure = new Error("parse failed " + marker, {
      cause: new Error("nested " + marker, {
        cause: new Error("inner " + marker, { cause: new Error("too deep") }),
      }),
    });
    failure.stack =
      "Error\n" +
      Array.from({ length: 25 }, (_, i) => "    at render" + i + " (" + marker + ")").join("\n");
    logError("page.render", failure, {
      request: new Request("https://tngo.tv/news/member%40example.org?query=private"),
    });
    const line = lines.at(-1);
    assert.ok(!line.includes(marker), marker);
    assert.doesNotMatch(line, /hidden=value|member%40example|too deep|query=private|b=other/);
    const data = JSON.parse(line);
    assert.equal(data.error.stack.length, 20);
    assert.equal(data.error.cause.cause.type, "Error");
  }
});
test("bounds each serialized record in UTF-8 bytes including nested multibyte frames", (t) => {
  let line;
  t.mock.method(console, "error", (s) => {
    line = s;
  });
  let failure;
  for (let i = 0; i < 3; i++) {
    failure = new Error("界".repeat(480), { cause: failure });
    failure.stack = Array(24)
      .fill("    at functionName (" + "界".repeat(500) + ")")
      .join("\n");
  }
  logError("page.render", failure);
  assert.ok(Buffer.byteLength(line) + 1 <= 8192);
  assert.ok(JSON.parse(line).error.cause.cause.message);
});
