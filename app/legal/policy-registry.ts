import reviewDocuments from "./revisions/review-20260914-v1.json";
import manifest from "./release-manifest.json";

export type PolicySelectors = { version?: string | string[]; sha256?: string | string[] };
const archives = [{ release: manifest.releases[0], documents: reviewDocuments }];

/** No selector means the current review copy. Any selector requires an exact
 * tuple: incomplete, repeated, unknown or mismatched selectors never fall back. */
export function resolvePolicyRevision(key: string, selectors: PolicySelectors = {}) {
  const exact = selectors.version !== undefined || selectors.sha256 !== undefined;
  if (exact && (typeof selectors.version !== "string" || !selectors.version
    || typeof selectors.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(selectors.sha256))) return null;
  const version = exact ? selectors.version : manifest.reviewRevision;
  const archive = archives.find(item => item.release.version === version);
  const document = archive?.documents.find(item => item.key === key);
  const declared = archive?.release.documents.find(item => item.documentKey === key);
  if (!archive || !document || document.sha256 !== declared?.sha256
    || (exact && document.sha256 !== selectors.sha256)) return null;
  return { ...document, version: archive.release.version, status: archive.release.status,
    publishedAt: archive.release.publishedAt };
}

/** Rendering review pages never activates acceptance requirements. */
export function currentPublishedPolicyRelease() {
  return archives.find(item => item.release.version === manifest.activePublishedRevision
    && item.release.status === "published" && item.release.publishedAt)?.release ?? null;
}
