import { fixtureRequire } from "./fixture-logger.mjs";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
const root = fileURLToPath(new URL("../../", import.meta.url));
const compiled = new Map();

function moduleCode(file) {
  if (!compiled.has(file)) {
    const source = readFileSync(file, "utf8");
    const syntax = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    const aliases = new Map();
    for (const statement of syntax.statements) {
      if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
      const { name, namedBindings } = statement.importClause;
      const names = new Map();
      if (name) names.set("default", name.text);
      if (namedBindings && ts.isNamedImports(namedBindings)) {
        for (const binding of namedBindings.elements) {
          names.set((binding.propertyName ?? binding.name).text, binding.name.text);
        }
      }
      aliases.set(statement.moduleSpecifier.text, names);
    }
    const { outputText } = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    });
    compiled.set(file, { code: outputText, aliases });
  }
  return compiled.get(file);
}

// Reuse injected database, identity and provider boundaries throughout the imported graph.
// Modules are evaluated in an isolated cache for each fixture. A namespace is resolved
// on first property access so unused Worker bindings never touch a real environment.
export async function loadD1Module(file, deps = {}) {
  const evaluated = new Map();
  function evaluate(filename) {
    if (evaluated.has(filename)) return evaluated.get(filename).exports;
    const instance = { exports: {} };
    evaluated.set(filename, instance);
    const { code, aliases } = moduleCode(filename);
    const resolveImport = (specifier) => {
      let imported;
      function target() {
        if (imported) return imported;
        if (!specifier.startsWith(".")) {
          if (specifier.startsWith("node:")) return createRequire(filename)(specifier);
          throw new Error("Provide fixture dependencies for " + specifier);
        }
        const base = resolve(dirname(filename), specifier);
        const path = [base, base + ".ts", resolve(base, "index.ts")].find((candidate) =>
          statSync(candidate, { throwIfNoEntry: false })?.isFile(),
        );
        if (!path) throw new Error("Cannot resolve " + specifier + " from " + filename);
        imported = path.endsWith(".json")
          ? { default: JSON.parse(readFileSync(path, "utf8")) }
          : evaluate(path);
        return imported;
      }
      return new Proxy(
        {},
        {
          get(_target, name) {
            if (name === "__esModule") return true;
            const localName = aliases.get(specifier)?.get(name) ?? name;
            return Object.hasOwn(deps, localName) ? deps[localName] : target()[name];
          },
          ownKeys() {
            return Reflect.ownKeys(target());
          },
          getOwnPropertyDescriptor(_target, name) {
            if (Object.hasOwn(deps, name) || Object.hasOwn(target(), name))
              return { configurable: true, enumerable: true };
          },
        },
      );
    };
    // Older fixtures also inject unimported globals such as fetch. The inner scope keeps
    // module declarations independent of those dependency names.
    const run = new Function(
      ...Object.keys(deps),
      "return function(require, module, exports) {\n" + code + "\n};",
    )(...Object.values(deps));
    run(fixtureRequire(resolveImport, filename), instance, instance.exports);
    return instance.exports;
  }
  return evaluate(resolve(root, file));
}
export async function d1Fixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const name of readdirSync(new URL("../../drizzle/", import.meta.url))
    .filter((n) => /^\d{4}_.+\.sql$/.test(n))
    .sort())
    raw.exec(readFileSync(new URL(`../../drizzle/${name}`, import.meta.url), "utf8"));
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args), success: true };
    }
    async run() {
      return { success: true, meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  let tail = Promise.resolve();
  const db = {
    prepare: (sql) => new Statement(sql),
    batch(statements) {
      const task = tail.then(async () => {
        raw.exec("BEGIN");
        try {
          const results = [];
          for (const s of statements) results.push(await s.run());
          raw.exec("COMMIT");
          return results;
        } catch (e) {
          raw.exec("ROLLBACK");
          throw e;
        }
      });
      tail = task.catch(() => {});
      return task;
    },
  };
  class AcademyLearnerInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const deps = { getD1: () => db, AcademyLearnerInputError };
  const core = await loadD1Module("lib/server/academy-d1.ts", deps);
  const domain = await loadD1Module("lib/domain/academy-assessment.ts");
  const sha256Hex = async (s) =>
    Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).toString("hex");
  const learning = await loadD1Module("lib/server/academy-d1-learning.ts", {
    ...deps,
    ...core,
    ...domain,
    sha256Hex,
  });
  raw.exec(
    "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
  );
  raw.exec(
    "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status) VALUES('course','org_tngo','firearms-101','instructor','course','Course','published')",
  );
  raw.exec(
    "INSERT INTO lessons(id,course_id,title,kind,sequence,status) VALUES('lesson','course','Lesson','document',1,'published')",
  );
  return { raw, db, core, learning, deps, sha256Hex };
}
