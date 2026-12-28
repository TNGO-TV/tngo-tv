import manifest from "./release-manifest.json";

export type PinnedPolicyDocument = {
  documentKey: "terms" | "privacy";
  version: string;
  sha256: string;
  publishedAt: string;
  href: string;
};

export type PinnedSignUpPolicySelection = {
  terms: { version: string; sha256: string };
  privacy: { version: string; sha256: string };
};

type DeclaredDocument = {
  documentKey: string;
  sha256: string;
  publishedAt?: string | null;
  approval?: { kind?: string; by?: string; date?: string } | null;
};

function resolveApprovedPublishedPolicy(key: "terms" | "privacy"): PinnedPolicyDocument {
  // Select the latest owner-approved published document while keeping unapproved releases inactive.
  for (const release of manifest.releases) {
    const declared = (release.documents as DeclaredDocument[] | undefined)?.find(
      (doc) => doc.documentKey === key && Boolean(doc.publishedAt),
    );
    if (declared?.publishedAt) {
      if (
        declared.approval?.kind !== "owner" ||
        !declared.approval.by?.trim() ||
        !declared.approval.date ||
        !/^[a-f0-9]{64}$/.test(declared.sha256)
      )
        throw new Error(`Missing owner approval for ${key}`);
      return {
        documentKey: key,
        version: release.version,
        sha256: declared.sha256,
        publishedAt: declared.publishedAt,
        href: `/legal/${key}?version=${encodeURIComponent(release.version)}&sha256=${declared.sha256}`,
      };
    }
  }
  throw new Error(`Approved published policy missing for ${key}`);
}

export function pinnedSignUpPolicies(): {
  terms: PinnedPolicyDocument;
  privacy: PinnedPolicyDocument;
} {
  return {
    terms: resolveApprovedPublishedPolicy("terms"),
    privacy: resolveApprovedPublishedPolicy("privacy"),
  };
}

export function verifyPinnedSignUpPolicies(
  accepted: unknown,
): accepted is PinnedSignUpPolicySelection {
  if (!accepted || typeof accepted !== "object" || Array.isArray(accepted)) return false;
  const candidate = accepted as Record<string, unknown>;
  if (Object.keys(candidate).length !== 2) return false;
  const current = pinnedSignUpPolicies();
  for (const key of ["terms", "privacy"] as const) {
    const entry = candidate[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    const item = entry as Record<string, unknown>;
    if (
      Object.keys(item).length !== 2 ||
      item.version !== current[key].version ||
      item.sha256 !== current[key].sha256
    ) {
      return false;
    }
  }
  return true;
}
