import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import { readFile } from "node:fs/promises";

async function reporting({
  user = { email: "viewer@tngo.test", accountUserId: "clerk:user_fixturebrandviewer" },
  allowed = true,
  fail = false,
} = {}) {
  const queries = [];
  const source = await readFile("app/brand-studio/channel-dashboard-data.ts", "utf8");
  const ast = ts.createSourceFile("report.ts", source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__dashboardTest" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = {
    getCustomerContext: () => ({ user }),
    brandStudioAccessForEmail: async (email, id) => {
      assert.equal(email, user.email);
      assert.equal(id, user.accountUserId);
      return allowed
        ? {
            organizationId: "org_tngo",
            channels: [{ id: "synthetic-channel", slug: "synthetic", channelType: "manufacturer" }],
          }
        : null;
    },
    channelMediaKind: () => "official",
    logError: () => {},
    getD1: () => ({
      prepare(sql) {
        return {
          bind(...values) {
            queries.push({ sql, values });
            return {
              async all() {
                if (fail) throw Error("synthetic database failure");
                const day = new Date().toISOString().slice(0, 10);
                return {
                  results: sql.includes("AS label")
                    ? [{ label: "Films", count: 3 }]
                    : sql.includes("film_view_totals")
                      ? [
                          { day, audience: "member", count: 12 },
                          { day, audience: "free", count: 8 },
                        ]
                      : sql.includes("watch_time_sessions")
                        ? [{ day, milliseconds: 180000 }]
                        : [{ day, count: 2 }],
                };
              },
            };
          },
        };
      },
    }),
  };
  const js = ts.transpileModule(
    `const { getCustomerContext, brandStudioAccessForEmail, channelMediaKind, logError, getD1 } = globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    const fixtureModule = await import(
      "data:text/javascript;base64," + Buffer.from(js).toString("base64")
    );
    return { read: fixtureModule.readChannelDashboardReport, queries };
  } finally {
    delete globalThis[key];
  }
}

test("report refuses absent identity, unassigned channels and invalid periods before reading data", async () => {
  for (const config of [{ user: null }, { allowed: false }]) {
    const { read, queries } = await reporting(config);
    assert.equal(await read("synthetic", 7), null);
    assert.equal(queries.length, 0);
  }
  const { read, queries } = await reporting();
  assert.equal(await read("another-tenant", 7), null);
  assert.equal(await read("synthetic", 365), null);
  assert.equal(queries.length, 0);
});
test("daily views, retained follows and credited watch minutes come only from scoped records", async () => {
  const { read, queries } = await reporting();
  const result = await read("synthetic", 7);
  assert.equal(result.current.length, 7);
  assert.equal(result.previous.length, 7);
  assert.deepEqual(result.current.at(-1), {
    day: new Date().toISOString().slice(0, 10),
    member: 12,
    free: 8,
    watchMinutes: 3,
    follows: 2,
  });
  for (const { sql, values } of queries) {
    assert.match(sql, /organization_id = \? AND channel_id = \?/);
    assert.ok(values.includes("org_tngo"));
    assert.ok(values.includes("synthetic-channel"));
  }
  assert.deepEqual(result.content, [{ label: "Films", count: 3 }]);
  assert.equal(result.storeClicks, null);
  assert.equal(result.zinzanClicks, null);
});
test("a failed data source remains unavailable rather than appearing as zero activity", async () => {
  const { read } = await reporting({ fail: true });
  assert.equal(await read("synthetic", 30), null);
});
