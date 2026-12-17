// Prepare a reviewable manifest file only. Does not modify the active manifest or deploy.
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
export function publicationCandidate(
  manifest,
  documents,
  { revision, publishedAt, approvalReference },
) {
  if (!approvalReference || !/^[A-Za-z0-9._:/-]{3,200}$/.test(approvalReference))
    throw Error("A counsel approval reference is required.");
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(publishedAt) ||
    !Number.isFinite(Date.parse(publishedAt))
  )
    throw Error("An exact ISO publication timestamp is required.");
  const next = structuredClone(manifest),
    release = next.releases.find((r) => r.version === revision);
  if (!release || release.status !== "candidate" || next.activePublishedRevision === revision)
    throw Error("Select an unpublished reviewed candidate.");
  if (
    documents.length !== release.documents.length ||
    new Set(documents.map((d) => d.key)).size !== documents.length
  )
    throw Error("Policy set mismatch.");
  for (const doc of documents) {
    const hash = createHash("sha256").update(doc.markdown).digest("hex");
    if (
      hash !== doc.sha256 ||
      release.documents.find((d) => d.documentKey === doc.key)?.sha256 !== hash
    )
      throw Error("Policy byte hash mismatch.");
  }
  release.status = "published";
  release.publishedAt = publishedAt;
  next.activePublishedRevision = revision;
  return next;
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)
) {
  const flags = Object.fromEntries(
    process.argv.slice(2).map((arg) => {
      const i = arg.indexOf("=");
      if (i < 0) throw Error("Use --name=value");
      return [arg.slice(2, i), arg.slice(i + 1)];
    }),
  );
  if (!/^[a-z0-9-]+$/.test(flags.revision ?? "") || !flags.out)
    throw Error("Provide --revision and --out.");
  const active = path.resolve("app/legal/release-manifest.json");
  if (path.resolve(flags.out) === active) throw Error("Prepare a separate output for review.");
  const manifest = JSON.parse(await readFile(active, "utf8"));
  const docs = JSON.parse(await readFile(`app/legal/revisions/${flags.revision}.json`, "utf8"));
  const candidate = publicationCandidate(manifest, docs, {
    revision: flags.revision,
    publishedAt: flags["published-at"],
    approvalReference: flags["approval-reference"],
  });
  await writeFile(flags.out, JSON.stringify(candidate, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  console.log("Prepared manifest for review. The active manifest is unchanged.");
}
