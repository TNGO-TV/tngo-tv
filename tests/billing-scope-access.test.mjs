import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { build } from "esbuild";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";

test("billing scope access matrix uses the signed-in account, role and origin", async (t) => {
  const { db } = await d1Fixture(t);
  db.withSession = () => db;
  const key = crypto.randomUUID(),
    state = { user: null, role: "member", db };
  globalThis[key] = state;
  t.after(() => delete globalThis[key]);
  const source = new Map([
    [resolve("db"), "export const getD1=()=>s.db;export const getDb=()=>{throw Error()}"],
    [resolve("lib/server/customer-context"), "export const getCustomerContext=()=>({user:s.user})"],
    [
      resolve("lib/server/studio"),
      "export const requireStudioOwner=async()=>s.role==='owner'?{principal:{}}:{response:new Response(null,{status:403})}",
    ],
    [
      resolve("lib/server/academy-studio"),
      "export const requireAcademyStudio=async()=>({principal:{isOwner:false,channels:[{channelType:'instructor',role:s.role==='instructor'?'brand_editor':'brand_viewer'}]}})",
    ],
    ["cloudflare:workers", "export const env={}"],
  ]);
  const compiled = await build({
    entryPoints: ["app/api/billing/[scope]/route.ts"],
    write: false,
    bundle: true,
    format: "esm",
    platform: "node",
    plugins: [
      fixtureLoggerPlugin,
      {
        name: "bindings",
        setup(b) {
          b.onResolve({ filter: /./ }, (a) => {
            const id =
              a.path === "cloudflare:workers" ? a.path : resolve(dirname(a.importer), a.path);
            if (source.has(id)) return { path: id, namespace: "bound" };
          });
          b.onLoad({ filter: /.*/, namespace: "bound" }, (a) => ({
            contents: `const s=globalThis[${JSON.stringify(key)}];` + source.get(a.path),
          }));
        },
      },
    ],
  });
  const route = await import(
    "data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].text).toString("base64")
  );
  const matrix = {
    availability: [200, 200],
    bookings: [401, 200],
    instructor: [401, 403],
    advertising: [401, 200],
    "advertising-studio": [401, 403],
    invoices: [401, 200],
    settlements: [401, 403],
    "creator-settlements": [401, 200],
    enquiries: [401, 403],
  };
  for (const [scope, [anonymous, member]] of Object.entries(matrix))
    await t.test(scope, async () => {
      const url = "https://tngo.tv/api/billing/" + scope,
        params = { params: Promise.resolve({ scope }) };
      state.user = null;
      state.role = "member";
      assert.equal((await route.GET(new Request(url), params)).status, anonymous);
      state.user = { accountUserId: "trigger:user_Member", email: "member@fixture.invalid" };
      assert.equal((await route.GET(new Request(url), params)).status, member);
      assert.equal(
        (
          await route.POST(
            new Request(url, { method: "POST", headers: { origin: "https://fixture.invalid" } }),
            params,
          )
        ).status,
        403,
      );
      state.role = scope === "instructor" ? "instructor" : "owner";
      assert.equal((await route.GET(new Request(url), params)).status, 200);
    });
});
