import { transpileFixture } from "./fixture-logger.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
export async function loadD1Module(file, deps = {}) {
  const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__d1_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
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
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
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
