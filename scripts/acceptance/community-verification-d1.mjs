import assert from "node:assert/strict";
import { createWorker, scriptManifest } from "../../tests/support/miniflare.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { load } from "../../tests/helpers/studios-fixture.mjs";

const evidence = resolve("docs/testing/evidence/COMMUNITY-VERIFICATION");
const runtime = createWorker({
  manifest: scriptManifest(
    'export default {fetch(){return new Response("local verification fixture")}}',
  ),
  compatibilityDate: "2026-05-22",
  env: { DB: { type: "d1", id: "local-community-verification" } },
});
const checks = [];
try {
  const db = await runtime.getD1Database("DB");
  let statementsApplied = 0;
  for (const name of ["0040_community_member_profiles", "0041_community_verification"]) {
    const migration = await readFile(`drizzle/${name}.sql`, "utf8");
    // Deliberately use the simplest hosted-import-compatible statement boundary.
    for (const statement of migration
      .split(";")
      .map((value) => value.trim())
      .filter((value) => value && value.replace(/--[^\n]*/g, "").trim())) {
      await db.prepare(statement).run();
      statementsApplied++;
    }
  }
  for (const statement of (await readFile("drizzle/0041_community_verification.sql", "utf8"))
    .split(";")
    .map((value) => value.trim())
    .filter((value) => value && value.replace(/--[^\n]*/g, "").trim()))
    await db.prepare(statement).run();
  checks.push(
    "Actual migrations execute statement-by-statement in real local D1; 0041 reruns idempotently without trigger parsing",
  );
  const now = new Date().toISOString();
  await db
    .prepare("INSERT INTO community_member_profiles VALUES (?,'Fixture member','','[]',1,?,?)")
    .bind("clerk:user_Member", now, now)
    .run();
  const domain = await load("lib/domain/community-verification.ts");
  const service = await load("lib/server/community-verification.ts", {
    ...domain,
    getD1: () => db,
  });
  const auditCount = async () =>
    (await db.prepare("SELECT count(*) AS n FROM community_verification_audit").first()).n;
  const approval = (version) => ({
    version,
    decision: "approved",
    method: "assisted_identity_review",
    evidenceReference: "local_fixture_case",
    confirmedCheck: true,
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  });
  const submitted = await service.requestCommunityVerification("clerk:user_Member", { version: 0 });
  assert.equal(submitted.status, "pending");
  assert.equal(await auditCount(), 1);
  await assert.rejects(
    service.requestCommunityVerification("clerk:user_Member", { version: 0 }),
    (error) => error.code === "VERIFICATION_CONFLICT",
  );
  assert.equal(await auditCount(), 1);
  checks.push("Submit records one audit and duplicate CAS submission has no effect");
  const failingDb = {
    prepare: (sql) => db.prepare(sql),
    batch: (statements) =>
      db.batch([
        ...statements.slice(0, -1),
        db.prepare("INSERT INTO intentionally_missing_verification_table(value) VALUES (1)"),
      ]),
  };
  const failingService = await load("lib/server/community-verification.ts", {
    ...domain,
    getD1: () => failingDb,
  });
  await assert.rejects(
    failingService.reviewCommunityVerification(
      "clerk:user_Member",
      "clerk:user_Owner",
      approval(1),
    ),
  );
  assert.equal((await service.getCommunityVerification("clerk:user_Member")).status, "pending");
  assert.equal((await service.getCommunityVerification("clerk:user_Member")).version, 1);
  assert.equal(await auditCount(), 1);
  checks.push(
    "Real D1 mutation failure after audit insertion rolls back audit and leaves state/version unchanged",
  );
  const outcomes = await Promise.allSettled([
    service.reviewCommunityVerification("clerk:user_Member", "clerk:user_Owner", approval(1)),
    service.reviewCommunityVerification("clerk:user_Member", "clerk:user_Owner", approval(1)),
  ]);
  assert.equal(outcomes.filter((value) => value.status === "fulfilled").length, 1);
  assert.equal(
    outcomes.filter(
      (value) => value.status === "rejected" && value.reason.code === "VERIFICATION_CONFLICT",
    ).length,
    1,
  );
  assert.equal(await auditCount(), 2);
  assert.equal((await service.getCommunityVerification("clerk:user_Member")).verified, true);
  checks.push("Concurrent real D1 reviews yield one approval and exactly one additional audit");
  await service.reviewCommunityVerification("clerk:user_Member", "clerk:user_Owner", {
    version: 2,
    decision: "revoked",
  });
  assert.equal((await service.getCommunityVerification("clerk:user_Member")).verified, false);
  await service.requestCommunityVerification("clerk:user_Member", { version: 3 });
  const reset = await service.getCommunityVerification("clerk:user_Member");
  assert.equal(reset.status, "pending");
  assert.equal(reset.method, null);
  assert.equal(reset.expiresAt, null);
  assert.equal(reset.version, 4);
  assert.equal(await auditCount(), 4);
  checks.push(
    "Revocation immediately fails verification; new request clears previous evidence projection",
  );
  await mkdir(evidence, { recursive: true });
  await writeFile(
    resolve(evidence, "d1-runtime.json"),
    JSON.stringify(
      {
        scope:
          "Local Miniflare/workerd D1 using actual migration and service SQL; no production data or hosted deployment proof",
        statementsApplied,
        checks,
        passed: true,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify({ passed: true, statementsApplied, checks }));
} finally {
  await runtime.dispose();
}
