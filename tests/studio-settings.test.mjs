import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import { load } from "./helpers/studios-fixture.mjs";
const muxCredentials = await load("lib/server/mux-credentials.ts");

const route = "app/api/studio/settings-check/route.ts";
const document = await readFile("docs/SETTINGS.md", "utf8");
const documented = [...document.matchAll(/^\|\s*`([A-Z][A-Z0-9_]*)`\s*\|/gm)].map(
  (match) => match[1],
);

function collect(text, path, settings) {
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const aliases = new Set(["env"]);
  function isEnvironment(expr) {
    if (
      ts.isAsExpression(expr) ||
      ts.isParenthesizedExpression(expr) ||
      ts.isNonNullExpression(expr)
    )
      return isEnvironment(expr.expression);
    return (ts.isIdentifier(expr) && aliases.has(expr.text)) || expr.getText(ast) === "process.env";
  }
  function record(name) {
    if (/^[A-Z][A-Z0-9_]*$/.test(name)) settings.add(name);
  }
  function visit(node) {
    if (ts.isImportSpecifier(node) && node.propertyName?.text === "env")
      aliases.add(node.name.text);
    if (ts.isVariableDeclaration(node) && node.initializer && isEnvironment(node.initializer)) {
      if (ts.isIdentifier(node.name)) aliases.add(node.name.text);
      else if (ts.isObjectBindingPattern(node.name)) {
        for (const item of node.name.elements)
          record((item.propertyName ?? item.name).getText(ast));
      }
    }
    if (ts.isPropertyAccessExpression(node) && isEnvironment(node.expression))
      record(node.name.text);
    if (
      ts.isElementAccessExpression(node) &&
      isEnvironment(node.expression) &&
      ts.isStringLiteralLike(node.argumentExpression)
    )
      record(node.argumentExpression.text);
    ts.forEachChild(node, visit);
  }
  visit(ast);
}

test("every setting read by application code has one documented row and an owner check", async () => {
  const settings = new Set();
  for (const directory of ["app", "lib", "worker"]) {
    for (const path of await readdir(directory, { recursive: true })) {
      if (!/\.[cm]?[jt]sx?$/.test(path)) continue;
      const file = directory + "/" + path;
      const text = await readFile(file, "utf8");
      if (/\benv\b/.test(text)) collect(text, file, settings);
    }
  }
  assert.deepEqual([...settings].sort(), documented.toSorted());
  const { GET } = await load(route, {
    env: { DB: {}, TRIGGER_SESSION_SECRET: "private", TNGO_EMBED_CLIENTS: "  " },
    getCustomerContext: () => ({ user: {} }),
    requireStudioOwner: async () => ({}),
    ...muxCredentials,
  });
  const response = await GET(new Request("https://tngo.tv/api/studio/settings-check"));
  assert.match(response.headers.get("cache-control"), /no-store/);
  const body = await response.text();
  assert.ok(!body.includes('"private"'));
  const flags = JSON.parse(body).settings;
  assert.deepEqual(flags.map((s) => s.name).sort(), documented.toSorted());
  for (const { name, configured, ...extra } of flags) {
    assert.deepEqual(extra, {});
    assert.equal(configured, ["DB", "TRIGGER_SESSION_SECRET"].includes(name));
  }
});

test("settings remain private without a signed-in Studio owner", async () => {
  for (const user of [null, {}]) {
    const { GET } = await load(route, {
      env: new Proxy(
        {},
        {
          get() {
            throw Error("Read before authorization");
          },
        },
      ),
      getCustomerContext: () => ({ user }),
      requireStudioOwner: async () => ({ response: new Response(null, { status: 403 }) }),
    });
    const response = await GET(
      new Request("https://tngo.tv/api/studio/settings-check", {
        headers: { "oai-authenticated-user-email": "claimed@example.org" },
      }),
    );
    assert.equal(response.status, user ? 403 : 401);
  }
});
