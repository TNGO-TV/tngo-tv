import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SHA_RE = /^[a-f0-9]{40}$/;

/**
 * Classifies a release branch promotion candidate cleanly:
 * - unchanged: release branch already points at candidateSha
 * - promoted: release branch is an ancestor of candidateSha and compatibility passed
 * - superseded: candidateSha is strictly behind current release branch (newer commit already released)
 * - diverged: neither commit is an ancestor of the other (MUST fail closed)
 * - compatibility_rejected: compatibility gate failed (MUST fail closed with zero routing)
 */
export function classifyPromotion({
  currentSha,
  candidateSha,
  currentIsAncestorOfCandidate,
  candidateIsAncestorOfCurrent,
  compatibilityPassed = true,
}) {
  if (!SHA_RE.test(String(candidateSha ?? ""))) {
    throw new Error("INVALID_CANDIDATE_SHA");
  }
  if (currentSha !== null && currentSha !== undefined && !SHA_RE.test(String(currentSha))) {
    throw new Error("INVALID_CURRENT_SHA");
  }
  const before = currentSha ?? null;
  if (compatibilityPassed !== true) {
    return {
      action: "reject",
      status: "compatibility_rejected",
      before,
      candidate: candidateSha,
      final: before,
      exitCode: 1,
    };
  }
  if (before === null) {
    return {
      action: "push",
      status: "promoted",
      before: null,
      candidate: candidateSha,
      final: candidateSha,
      exitCode: 0,
    };
  }
  if (before === candidateSha) {
    return {
      action: "noop",
      status: "unchanged",
      before,
      candidate: candidateSha,
      final: before,
      exitCode: 0,
    };
  }
  if (currentIsAncestorOfCandidate) {
    return {
      action: "push",
      status: "promoted",
      before,
      candidate: candidateSha,
      final: candidateSha,
      exitCode: 0,
    };
  }
  if (candidateIsAncestorOfCurrent) {
    return {
      action: "noop",
      status: "superseded",
      before,
      candidate: candidateSha,
      final: before,
      exitCode: 0,
    };
  }
  return {
    action: "reject",
    status: "diverged",
    before,
    candidate: candidateSha,
    final: before,
    exitCode: 1,
  };
}

function git(args, { allowFailure = false } = {}) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (!allowFailure && result.status !== 0) {
    throw new Error(`git ${args[0]} failed with status ${result.status}`);
  }
  return result;
}

function isAncestor(ancestor, descendant) {
  return (
    git(["merge-base", "--is-ancestor", ancestor, descendant], { allowFailure: true }).status === 0
  );
}

function remoteBranchExists(branch) {
  const ls = git(["ls-remote", "--heads", "origin", branch]);
  return ls.stdout.trim().length > 0;
}

function runCli() {
  const branch = process.env.TNGO_RELEASE_BRANCH || "release/tngo-tv";
  const candidateSha = (
    process.env.GITHUB_SHA || git(["rev-parse", "HEAD"]).stdout.trim()
  ).toLowerCase();
  const compatibilityPassed = process.env.TNGO_COMPATIBILITY_PASSED !== "false";

  let currentSha = null;
  if (remoteBranchExists(branch)) {
    // Fail loudly on fetch errors instead of swallowing with `|| true`.
    git(["fetch", "--depth=200", "origin", branch]);
    currentSha = git(["rev-parse", `origin/${branch}`])
      .stdout.trim()
      .toLowerCase();

    // If merge-base is uncertain in a shallow clone (>200 commits apart), deepen history explicitly.
    let curAnc = isAncestor(currentSha, candidateSha);
    let candAnc = isAncestor(candidateSha, currentSha);
    if (!curAnc && !candAnc) {
      const shallow = git(["rev-parse", "--is-shallow-repository"]).stdout.trim() === "true";
      if (shallow) {
        git(["fetch", "--unshallow", "origin"]);
        git(["fetch", "origin", branch]);
        curAnc = isAncestor(currentSha, candidateSha);
        candAnc = isAncestor(candidateSha, currentSha);
      }
    }
    const decision = classifyPromotion({
      currentSha,
      candidateSha,
      currentIsAncestorOfCandidate: curAnc,
      candidateIsAncestorOfCurrent: candAnc,
      compatibilityPassed,
    });
    if (decision.action === "push") {
      git(["push", "origin", `${candidateSha}:refs/heads/${branch}`]);
    }
    console.log(JSON.stringify(decision));
    process.exitCode = decision.exitCode;
    return;
  }

  const decision = classifyPromotion({
    currentSha: null,
    candidateSha,
    currentIsAncestorOfCandidate: false,
    candidateIsAncestorOfCurrent: false,
    compatibilityPassed,
  });
  if (decision.action === "push") {
    git(["push", "origin", `${candidateSha}:refs/heads/${branch}`]);
  }
  console.log(JSON.stringify(decision));
  process.exitCode = decision.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli();
}
