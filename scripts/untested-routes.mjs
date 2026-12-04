// Compare the route tree with handler and local HTTP calls observed during tests.
// Run directly after the production build. Extra arguments select Node test files.
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import fs from "node:fs/promises";
import { syncBuiltinESMExports, registerHooks } from "node:module";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ownPath = fileURLToPath(import.meta.url);
const app = resolve("app");
const inventory = readdirSync(app, { recursive: true })
  .filter((name) => /(^|\/)route\.[cm]?[jt]s$/.test(name))
  .map((name) => "app/" + name)
  .sort();
const report = process.env.TNGO_ROUTE_CALL_REPORT;
if (report) {
  const seen = new Set();
  function record(file) {
    if (!seen.has(file)) {
      seen.add(file);
      appendFileSync(report, file + "\n");
    }
  }
  globalThis.__tngoRecordRouteCall = record;
  // Many fixtures transpile a route into a data URL and supply the dependencies.
  // Instrument callable exports at read time. Merely reading a route records nothing.
  const read = fs.readFile;
  fs.readFile = async function (file, ...args) {
    const source = await read.call(this, file, ...args);
    const pathname = file instanceof URL && file.protocol === "file:" ? fileURLToPath(file) : file;
    if (typeof pathname !== "string" || typeof source !== "string") return source;
    const path = relative(process.cwd(), resolve(pathname)).split(sep).join("/");
    if (!inventory.includes(path)) return source;
    const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const edits = [];
    const hit = "globalThis.__tngoRecordRouteCall?.(" + JSON.stringify(path) + ");";
    for (const node of ast.statements) {
      if (!node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
      if (
        ts.isFunctionDeclaration(node) &&
        /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(node.name?.text) &&
        node.body
      )
        edits.push([node.body.getStart(ast) + 1, hit]);
      if (ts.isVariableStatement(node))
        for (const decl of node.declarationList.declarations) {
          if (
            !decl.initializer ||
            !/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(decl.name.getText(ast))
          )
            continue;
          edits.push(
            [decl.initializer.end, ")(...args);}"],
            [decl.initializer.getStart(ast), "(...args)=>{" + hit + "return ("],
          );
        }
    }
    let result = source;
    for (const [offset, text] of edits.sort((a, b) => b[0] - a[0]))
      result = result.slice(0, offset) + text + result.slice(offset);
    return result;
  };
  syncBuiltinESMExports();
  // Worker-boundary tests can deny access before the route module executes.
  const matchers = inventory
    .map((file) => {
      const parts = file
        .split("/")
        .slice(1, -1)
        .filter((p) => !p.startsWith("("));
      const pattern = parts
        .map((p) =>
          p.startsWith("[...")
            ? ".+"
            : p.startsWith("[")
              ? "[^/]+"
              : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
        )
        .join("/");
      return {
        file,
        pattern: new RegExp("^/" + pattern + "/?$"),
        dynamic: parts.filter((p) => p.startsWith("[")).length,
      };
    })
    .sort((a, b) => a.dynamic - b.dynamic);
  globalThis.__tngoWorkerRouteInput = (input) => {
    const path = new URL(typeof input === "string" || input instanceof URL ? input : input.url)
      .pathname;
    const route = matchers.find((item) => item.pattern.test(path));
    if (route) record(route.file);
    return input;
  };
  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      if (!url.startsWith("file:") || !url.includes("/tests/") || !url.endsWith(".mjs"))
        return result;
      const source = String(
        typeof result.source === "string" ? result.source : Buffer.from(result.source).toString(),
      );
      if (!source.includes("dispatchFetch")) return result;
      const ast = ts.createSourceFile(url, source, ts.ScriptTarget.Latest, true);
      const edits = [];
      function visit(node) {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === "dispatchFetch" &&
          node.arguments.length
        ) {
          const first = node.arguments[0];
          edits.push([first.end, ")"], [first.getStart(ast), "globalThis.__tngoWorkerRouteInput("]);
        }
        ts.forEachChild(node, visit);
      }
      visit(ast);
      let transformed = source;
      for (const [offset, text] of edits.sort((a, b) => b[0] - a[0]))
        transformed = transformed.slice(0, offset) + text + transformed.slice(offset);
      return { ...result, source: transformed };
    },
  });
} else if (resolve(process.argv[1] ?? "") === ownPath) {
  const dir = mkdtempSync(join(tmpdir(), "tngo-route-calls-"));
  const output = join(dir, "calls");
  try {
    appendFileSync(output, "");
    const specs = process.argv.slice(2);
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        import.meta.url,
        "--test",
        "--test-concurrency=4",
        ...(specs.length
          ? specs
          : readdirSync("tests")
              .filter((f) => f.endsWith(".test.mjs"))
              .map((f) => "tests/" + f)),
      ],
      { env: { ...process.env, TNGO_ROUTE_CALL_REPORT: output }, stdio: ["ignore", 2, 2] },
    );
    const calls = new Set(readFileSync(output, "utf8").trim().split("\n"));
    for (const file of inventory) if (!calls.has(file)) console.log(file);
    if (result.status !== 0) {
      console.error("Some tests failed. The inventory is incomplete.");
      process.exitCode = 1;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
