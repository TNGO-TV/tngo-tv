import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const REQUIRED_TARGETS = Object.freeze([
  "android-arm64-v8a",
  "android-armeabi-v7a",
  "android-x86_64",
  "ios-arm64-device",
  "ios-arm64-simulator",
  "ios-x86_64-simulator",
  "wasm32-unknown-unknown",
]);

export const REQUIRED_WEB_COMPANIONS = Object.freeze(["wasm", "js", "d.ts"]);

const SHA256_RE = /^[a-f0-9]{64}$/;

function assertSha256(value, label) {
  if (typeof value !== "string" || !SHA256_RE.test(value)) {
    throw new Error(`PROVENANCE_INVALID_DIGEST: ${label}`);
  }
}

/**
 * Enforces all-target source-to-binary provenance before release approval:
 * - All 7 targets independently rebuilt (Apple device and simulators verified separately)
 * - Exact byte-for-byte match across embedded binary, bindings, and descriptors
 * - All 3 web companions present and byte-matched
 * - Exact package link match and verified separate release signature
 */
export function verifySourceToBinaryProvenance({
  manifest,
  rebuiltTargets,
  webCompanions,
  packageLink,
  signature,
} = {}) {
  if (!manifest || typeof manifest !== "object") {
    throw new Error("PROVENANCE_MANIFEST_MISSING");
  }
  if (!/^[a-f0-9]{40}$/.test(String(manifest.commitSha ?? ""))) {
    throw new Error("PROVENANCE_COMMIT_INVALID");
  }
  if (!packageLink || manifest.packageLink !== packageLink) {
    throw new Error("PROVENANCE_PACKAGE_LINK_MISMATCH");
  }
  if (
    !signature ||
    signature.verified !== true ||
    !signature.keyId ||
    !SHA256_RE.test(String(signature.signedSha256 ?? ""))
  ) {
    throw new Error("PROVENANCE_SIGNATURE_UNVERIFIED");
  }

  for (const target of REQUIRED_TARGETS) {
    const expected = manifest.targets?.[target];
    const actual = rebuiltTargets?.[target];
    if (!expected || !actual) {
      throw new Error(`PROVENANCE_TARGET_MISSING: ${target}`);
    }
    for (const field of ["sha256", "bindingsSha256", "descriptorSha256"]) {
      assertSha256(expected[field], `${target}.expected.${field}`);
      assertSha256(actual[field], `${target}.actual.${field}`);
      if (expected[field] !== actual[field]) {
        throw new Error(`PROVENANCE_TARGET_MISMATCH: ${target}.${field}`);
      }
    }
  }

  for (const companion of REQUIRED_WEB_COMPANIONS) {
    const expected = manifest.webCompanions?.[companion];
    const actual = webCompanions?.[companion];
    if (!expected || !actual) {
      throw new Error(`PROVENANCE_COMPANION_MISSING: ${companion}`);
    }
    assertSha256(expected.sha256, `companion.${companion}.expected`);
    assertSha256(actual.sha256, `companion.${companion}.actual`);
    if (expected.sha256 !== actual.sha256) {
      throw new Error(`PROVENANCE_COMPANION_MISMATCH: ${companion}`);
    }
  }

  return {
    passed: true,
    commitSha: manifest.commitSha,
    packageLink,
    verifiedTargets: REQUIRED_TARGETS.length,
    verifiedCompanions: REQUIRED_WEB_COMPANIONS.length,
    signatureKeyId: signature.keyId,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , bundlePath] = process.argv;
  if (!bundlePath) {
    console.error("Usage: node scripts/security/binary-provenance-gate.mjs <evidence.json>");
    process.exit(2);
  }
  const data = JSON.parse(readFileSync(bundlePath, "utf8"));
  console.log(JSON.stringify(verifySourceToBinaryProvenance(data), null, 2));
}
