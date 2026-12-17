import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("public health checks D1 and never returns private diagnostics", async (t) => {
  const fixture = await d1Fixture(t);
  const { GET } = await loadD1Module("app/api/health/route.ts", fixture.deps);
  const request = new Request("https://tngo.tv/api/health");
  const good = await GET(request);
  assert.equal(good.status, 200);
  assert.equal(good.headers.get("cache-control"), "no-store");
  assert.deepEqual(await good.json(), { ok: true });
  const failed = await loadD1Module("app/api/health/route.ts", {
    getD1: () => {
      throw Error("private database canary");
    },
  });
  const bad = await failed.GET(request);
  assert.equal(bad.status, 503);
  assert.deepEqual(await bad.json(), { ok: false });
  const { routeAccess } = await loadD1Module("lib/domain/access.ts");
  assert.equal(routeAccess("/api/health"), "visitor");
});

test("outbound quota uses atomic D1 state, isolates IPs and expires without keeping raw addresses", async (t) => {
  const fixture = await d1Fixture(t);
  const { allowOutboundRequest } = await loadD1Module("lib/server/outbound-rate-limit.ts");
  const request = (ip) =>
    new Request("https://tngo.tv/api/v1/analytics/outbound", {
      headers: { "cf-connecting-ip": ip },
    });
  for (let i = 0; i < 60; i++)
    assert.equal(await allowOutboundRequest(fixture.db, request("192.0.2.1"), 60000), true);
  assert.equal(await allowOutboundRequest(fixture.db, request("192.0.2.1"), 60000), false);
  assert.equal(await allowOutboundRequest(fixture.db, request("192.0.2.2"), 60000), true);
  assert.equal(await allowOutboundRequest(fixture.db, request("192.0.2.1"), 120000), true);
  const rows = fixture.raw.prepare("SELECT * FROM invitation_rate_limits").all();
  assert.ok(rows.every((r) => !JSON.stringify(r).includes("192.0.2.")));
  await allowOutboundRequest(fixture.db, request("192.0.2.3"), 86400000 * 2);
  assert.equal(
    fixture.raw
      .prepare("SELECT count(*) n FROM invitation_rate_limits WHERE key LIKE 'outbound:%'")
      .get().n,
    1,
  );
});

test("missing Turnstile configuration blocks both production hosts and preserves local checks", async (t) => {
  const old = process.env.TURNSTILE_SECRET_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  t.after(() =>
    old === undefined
      ? delete process.env.TURNSTILE_SECRET_KEY
      : (process.env.TURNSTILE_SECRET_KEY = old),
  );
  const { verifyTurnstile } = await loadD1Module("lib/server/turnstile.ts");
  for (const host of ["tngo.tv", "shop.tngo.tv"])
    assert.equal(
      (await verifyTurnstile(new Request(`https://${host}/enquire`), "enquire")).status,
      503,
    );
  for (const host of ["localhost", "fixture.invalid"])
    assert.equal(await verifyTurnstile(new Request(`http://${host}/enquire`), "enquire"), null);
});

test("security jobs gate promotion and the backup workflow never triggers on pull requests", () => {
  const verify = readFileSync(".github/workflows/verify.yml", "utf8");
  assert.match(verify, /npm audit --omit=dev --audit-level=high/);
  assert.match(verify, /gitleaks_8\.30\.1_linux_x64\.tar\.gz/);
  assert.match(verify, /sha256sum -c/);
  const gates = [...verify.matchAll(/needs: \[([^\]]+)\]/g)].map((m) =>
    m[1].split(",").map((v) => v.trim()),
  );
  assert.ok(
    gates.some((gate) =>
      ["checks", "tests", "rendered-pages", "security", "static-analysis"].every((job) =>
        gate.includes(job),
      ),
    ),
  );
  assert.match(verify, /needs.security.result/);
  assert.match(verify, /needs.static-analysis.result/);
  const backup = readFileSync(".github/workflows/d1-backup.yml", "utf8");
  assert.doesNotMatch(backup, /pull_request:|wrangler deploy|migrations apply/);
  assert.match(backup, /TNGO_BACKUP_SCHEDULE_ENABLED == 'true'/);
  assert.match(backup, /environment: backups/);
});

test("encrypted backup validates a streamed SQLite restore and only uploads ciphertext", () => {
  const run = spawnSync("python3", ["-I", "scripts/security/test_d1_backup.py"], {
    encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
});
