import reviewV1 from "./revisions/review-20260914-v1.json";
import reviewV2 from "./revisions/review-20261027-v2.json";
import reviewV3 from "./revisions/review-20261223-v3.json";
import reviewV4 from "./revisions/review-20261223-v4.json";
import reviewV5 from "./revisions/review-20261223-v5.json";
import reviewV6 from "./revisions/review-20261224-v6.json";
import manifest from "./release-manifest.json";

export type PolicySelectors = { version?: string | string[]; sha256?: string | string[] };
// Every revision keeps its exact bytes; the manifest says which one is current.
const revisionDocuments: Record<string, typeof reviewV1> = {
  "review-20260914-v1": reviewV1,
  "review-20261027-v2": reviewV2,
  "review-20261223-v3": reviewV3,
  "review-20261223-v4": reviewV4,
  "review-20261223-v5": reviewV5,
  "review-20261224-v6": reviewV6,
};
type DeclaredDocument = { documentKey: string; sha256: string; publishedAt?: string };
const archives = manifest.releases.flatMap((release) =>
  revisionDocuments[release.version]
    ? [{ release, documents: revisionDocuments[release.version] }]
    : [],
);

/** No selector means the current review copy. Any selector requires an exact
 * tuple: incomplete, repeated, unknown or mismatched selectors never fall back. */
export function resolvePolicyRevision(key: string, selectors: PolicySelectors = {}) {
  const exact = selectors.version !== undefined || selectors.sha256 !== undefined;
  if (
    exact &&
    (typeof selectors.version !== "string" ||
      !selectors.version ||
      typeof selectors.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(selectors.sha256))
  )
    return null;
  const version = exact ? selectors.version : manifest.reviewRevision;
  const archive = archives.find((item) => item.release.version === version);
  const document = archive?.documents.find((item) => item.key === key);
  const declared = (archive?.release.documents as DeclaredDocument[] | undefined)?.find(
    (item) => item.documentKey === key,
  );
  if (
    !archive ||
    !document ||
    document.sha256 !== declared?.sha256 ||
    (exact && document.sha256 !== selectors.sha256)
  )
    return null;
  return {
    ...document,
    version: archive.release.version,
    // One document can take effect before the rest of its set, on the owner's approval.
    status: declared.publishedAt ? "published" : archive.release.status,
    publishedAt: declared.publishedAt ?? archive.release.publishedAt,
  };
}

/** Rendering review pages never activates acceptance requirements. */
export function currentPublishedPolicyRelease() {
  return (
    archives.find(
      (item) =>
        item.release.version === manifest.activePublishedRevision &&
        item.release.status === "published" &&
        item.release.publishedAt,
    )?.release ?? null
  );
}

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

function resolveApprovedPublishedPolicy(key: "terms" | "privacy"): PinnedPolicyDocument {
  // Select the latest owner-approved published document while keeping unapproved releases inactive.
  for (const item of archives) {
    const declared = (item.release.documents as DeclaredDocument[] | undefined)?.find(
      (doc) => doc.documentKey === key && Boolean(doc.publishedAt),
    );
    const archived = item.documents.find((doc) => doc.key === key);
    if (declared && archived && archived.sha256 === declared.sha256 && declared.publishedAt) {
      const version = item.release.version;
      return {
        documentKey: key,
        version,
        sha256: declared.sha256,
        publishedAt: declared.publishedAt,
        href: `/legal/${key}?version=${encodeURIComponent(version)}&sha256=${declared.sha256}`,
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
  const current = pinnedSignUpPolicies();
  for (const key of ["terms", "privacy"] as const) {
    const entry = candidate[key];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    const { version, sha256 } = entry as Record<string, unknown>;
    if (version !== current[key].version || sha256 !== current[key].sha256) return false;
  }
  return true;
}
