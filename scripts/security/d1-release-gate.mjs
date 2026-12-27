import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const REJECTED_MIRROR_COMMITS = new Set(["8b261be027782bacabe3e33e7174be65b44f6260"]);
const MINIMUM_REQUIRED_MIGRATION_PREFIX = 250;
const MAX_PROOF_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Classifies a D1 SQL migration as either strictly additive or destructive/table-rebuild.
 * Contact scrubs (0247), table rebuilds (0248), DROP TABLE, and ALTER TABLE ... RENAME
 * require separate rollback stop points and forward-recovery procedures.
 */
export function classifyMigrationKind(sql) {
  const source = String(sql ?? "");
  if (
    /\bDROP\s+TABLE\b/i.test(source) ||
    /\bALTER\s+TABLE\b[\s\S]{0,120}\bRENAME\b/i.test(source) ||
    /\bUPDATE\s+[A-Za-z0-9_"`]+\s+SET\b[\s\S]{0,200}=\s*''/i.test(source) ||
    /\bDELETE\s+FROM\b/i.test(source)
  ) {
    return "destructive_or_rebuild";
  }
  return "additive";
}

function migrationNumberOf(name) {
  const match = /^(\d{4})_/.exec(String(name ?? "").trim());
  return match ? Number(match[1]) : NaN;
}

/**
 * Verifies dated, environment-specific D1 migration proof independently of Durable Object
 * migrations. Blocks pre-0250 fixtures, missing/stale/mismatched proofs, and known broken
 * mirror commits even if primary checks appear green.
 */
export function verifyD1MigrationGate({
  targetSha,
  environment,
  proof,
  migrationsDir = "drizzle",
  journalPath = "drizzle/meta/_journal.json",
  now = Date.now(),
} = {}) {
  const sha = String(targetSha ?? "")
    .trim()
    .toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(sha)) {
    throw new Error("INVALID_TARGET_COMMIT: 40-char commit SHA is required");
  }
  if (REJECTED_MIRROR_COMMITS.has(sha)) {
    throw new Error(`BROKEN_MIRROR_REJECTED: commit ${sha} is blocked from D1 promotion`);
  }
  if (!environment || !["production", "staging", "preview"].includes(environment)) {
    throw new Error("INVALID_ENVIRONMENT: expected production, staging, or preview");
  }
  if (!proof || typeof proof !== "object") {
    throw new Error("MIGRATION_PROOF_REQUIRED: dated environment-specific D1 proof is required");
  }
  if (REJECTED_MIRROR_COMMITS.has(String(proof.commitSha ?? "").toLowerCase())) {
    throw new Error("BROKEN_MIRROR_REJECTED: proof references blocked mirror commit");
  }
  if (String(proof.commitSha ?? "").toLowerCase() !== sha) {
    throw new Error("MIGRATION_PROOF_COMMIT_MISMATCH: proof commit does not match candidate");
  }
  if (proof.environment !== environment) {
    throw new Error("MIGRATION_PROOF_ENV_MISMATCH: proof environment does not match target");
  }
  const appliedMs = Date.parse(String(proof.appliedAt ?? ""));
  if (
    !Number.isFinite(appliedMs) ||
    appliedMs > now + 60_000 ||
    now - appliedMs > MAX_PROOF_AGE_MS
  ) {
    throw new Error("MIGRATION_PROOF_STALE: dated D1 migration proof is missing or expired");
  }
  const latestNum = migrationNumberOf(proof.latestMigration);
  if (!Number.isFinite(latestNum) || latestNum < MINIMUM_REQUIRED_MIGRATION_PREFIX) {
    throw new Error(
      `PRE_0250_MIGRATION_LAG: latest applied migration must be >= ${MINIMUM_REQUIRED_MIGRATION_PREFIX}`,
    );
  }
  if (proof.integrityOk !== true || proof.foreignKeysOk !== true) {
    throw new Error("D1_INTEGRITY_FAILED: PRAGMA integrity_check and foreign_key_check must pass");
  }
  if (proof.rollbackControlsVerified !== true || proof.storageContinuityVerified !== true) {
    throw new Error(
      "ROLLBACK_CONTROLS_UNVERIFIED: dual rollback controls and storage continuity proof required",
    );
  }

  let classifications = [];
  if (existsSync(journalPath)) {
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    const entries = Array.isArray(journal.entries) ? journal.entries : [];
    classifications = entries.map((entry) => {
      const file = join(migrationsDir, `${entry.tag}.sql`);
      const kind = existsSync(file) ? classifyMigrationKind(readFileSync(file, "utf8")) : "missing";
      return { tag: entry.tag, kind };
    });
    const missing = classifications.filter((c) => c.kind === "missing");
    if (missing.length > 0) {
      throw new Error(`MISSING_MIGRATION_SQL: ${missing.map((m) => m.tag).join(", ")}`);
    }
  }

  return {
    passed: true,
    commitSha: sha,
    environment,
    latestMigration: proof.latestMigration,
    nonAdditiveMigrations: classifications
      .filter((c) => c.kind === "destructive_or_rebuild")
      .map((c) => c.tag),
  };
}

/**
 * Verifies a staged local SQLite/D1 boundary around contact-scrubbing / table-rebuild migrations
 * (such as 0247/0248): checks integrity, foreign keys, and proves blank scrubbed contact columns
 * are never reconstructed.
 */
export function verifyStagedRollbackBoundary(db, { table, blankColumns = [] }) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(table ?? ""))) {
    throw new Error("INVALID_TABLE_IDENTIFIER");
  }
  const integrityRows = db.prepare("PRAGMA integrity_check").all();
  const integrityOk = integrityRows.length === 1 && Object.values(integrityRows[0])[0] === "ok";
  const fkRows = db.prepare("PRAGMA foreign_key_check").all();
  const foreignKeysOk = fkRows.length === 0;

  let erasedContactsRemainBlank = true;
  for (const col of blankColumns) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(col ?? ""))) {
      throw new Error("INVALID_COLUMN_IDENTIFIER");
    }
    const row = db
      .prepare(
        `SELECT COUNT(*) AS non_blank FROM "${table}" WHERE "${col}" IS NOT NULL AND TRIM("${col}") <> ''`,
      )
      .get();
    if (Number(row?.non_blank ?? 0) > 0) {
      erasedContactsRemainBlank = false;
    }
  }
  return { integrityOk, foreignKeysOk, erasedContactsRemainBlank };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , proofPath, targetSha, environment = "production"] = process.argv;
  if (!proofPath || !targetSha) {
    console.error(
      "Usage: node scripts/security/d1-release-gate.mjs <proof.json> <commit-sha> [env]",
    );
    process.exit(2);
  }
  const proof = JSON.parse(readFileSync(proofPath, "utf8"));
  const result = verifyD1MigrationGate({ targetSha, environment, proof });
  console.log(JSON.stringify(result, null, 2));
}
