import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

function verifyNpmLock(path) {
  if (!existsSync(path)) throw new Error(`MISSING_LOCKFILE: ${path}`);
  const lock = JSON.parse(readFileSync(path, "utf8"));
  if (!lock.packages || typeof lock.packages !== "object") {
    throw new Error(`INVALID_NPM_LOCKFILE: ${path}`);
  }
  const entries = Object.entries(lock.packages).filter(([key]) => key !== "");
  let missingIntegrity = 0;
  for (const [, pkg] of entries) {
    if (pkg.link === true || pkg.inBundle === true) continue;
    if (pkg.resolved && !pkg.integrity) missingIntegrity += 1;
  }
  if (missingIntegrity > 0) {
    throw new Error(`UNPINNED_NPM_INTEGRITY: ${path} (${missingIntegrity} packages)`);
  }
  return { path, packageCount: entries.length, lock };
}

function verifyCargoLock(path) {
  if (!existsSync(path)) throw new Error(`MISSING_LOCKFILE: ${path}`);
  const text = readFileSync(path, "utf8");
  const packages = [...text.matchAll(/^\[\[package\]\]/gm)].length;
  if (packages === 0) throw new Error(`INVALID_CARGO_LOCKFILE: ${path}`);
  return { path, packageCount: packages };
}

/**
 * Governs root npm, mobile npm, Cargo, H5P/Academy components, and time-limited
 * owned dependency dispositions in one deterministic offline-safe check.
 */
export function auditLockfileGovernance({
  rootLockPath = "package-lock.json",
  mobileLockPath = "mobile/package-lock.json",
  cargoLockPath = "crypto/chat-core/Cargo.lock",
  dispositions,
  now = Date.now(),
} = {}) {
  const root = verifyNpmLock(rootLockPath);
  const mobile = verifyNpmLock(mobileLockPath);
  const cargo = verifyCargoLock(cargoLockPath);

  // Verify H5P / Academy packages are present and integrity-pinned in the root lockfile.
  const h5pServer = root.lock.packages["node_modules/@lumieducation/h5p-server"];
  const h5pStandalone = root.lock.packages["node_modules/h5p-standalone"];
  const h5pVerified = Boolean(
    h5pServer?.version &&
    h5pServer?.integrity &&
    h5pStandalone?.version &&
    h5pStandalone?.integrity,
  );
  if (!h5pVerified) {
    throw new Error("H5P_LOCK_UNVERIFIED: Academy H5P runtime packages must be integrity-pinned");
  }

  if (!dispositions || !Array.isArray(dispositions.entries)) {
    throw new Error("DISPOSITIONS_MISSING");
  }
  for (const entry of dispositions.entries) {
    if (!entry.id || !entry.owner || !entry.reason || !entry.lockfile) {
      throw new Error(`UNOWNED_DISPOSITION: ${entry.id ?? "unknown"}`);
    }
    if (entry.severity === "high" || entry.severity === "critical") {
      throw new Error(`HIGH_SEVERITY_WAIVER_FORBIDDEN: ${entry.id}`);
    }
    const expiresMs = Date.parse(String(entry.expiresAt ?? ""));
    if (!Number.isFinite(expiresMs) || expiresMs <= now) {
      throw new Error(`EXPIRED_DISPOSITION: ${entry.id}`);
    }
  }

  return {
    passed: true,
    locksChecked: [root.path, mobile.path, cargo.path],
    counts: {
      rootNpm: root.packageCount,
      mobileNpm: mobile.packageCount,
      cargoCrates: cargo.packageCount,
    },
    h5pVerified,
    activeDispositions: dispositions.entries.length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const dispositions = JSON.parse(
    readFileSync(resolve("docs/security/dependency-dispositions.json"), "utf8"),
  );
  const result = auditLockfileGovernance({ dispositions });
  console.log(JSON.stringify(result, null, 2));
}
