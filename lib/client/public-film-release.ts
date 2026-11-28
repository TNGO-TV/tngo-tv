export type ReleaseFilm = {
  id: string;
  channel: { id: string; slug: string; name: string };
  source: { filename: string };
  release: {
    version: number;
    publicApprovedAt: string | null;
    automaticPublish: false;
    automaticSyndication: false;
  };
  editorial: { curatedTitle: string; version: number; cardArtworkPath: string };
  playback: { status: string | null; sourceKind: string | null; version: number };
  archive: {
    assetId: string | null;
    provider: string | null;
    verificationStatus: string | null;
    verifiedAt: string | null;
  };
  stream: { assetStatus: string | null; jobStatus: string | null; accessPolicy: string | null };
  rights: {
    uploadId: string | null;
    owner: string | null;
    confirmed: boolean;
    musicStatus: string | null;
    publicReleaseConfirmed: boolean;
    declarationVersion: number;
  };
};

export function canReleaseFilm(item: ReleaseFilm) {
  return (
    !item.release.publicApprovedAt &&
    !item.release.automaticPublish &&
    !item.release.automaticSyndication &&
    Boolean(item.rights.uploadId) &&
    item.rights.declarationVersion > 0 &&
    item.rights.confirmed &&
    ["none", "owned", "licensed"].includes(item.rights.musicStatus || "") &&
    item.archive.provider === "r2_owned" &&
    item.archive.verificationStatus === "verified" &&
    Boolean(item.archive.assetId && item.archive.verifiedAt) &&
    item.playback.status === "stream_ready" &&
    item.playback.sourceKind === "cloudflare_stream" &&
    item.stream.assetStatus === "ready" &&
    item.stream.jobStatus === "ready" &&
    item.stream.accessPolicy === "signed_required"
  );
}

export function releaseFingerprint(item: ReleaseFilm) {
  return JSON.stringify([
    item.id,
    item.channel,
    item.source,
    item.release,
    item.editorial,
    item.playback,
    item.archive,
    item.stream,
    item.rights,
  ]);
}

type Transport = typeof fetch;
async function readResponse(response: Response) {
  const result = (await response.json()) as { message?: string; items?: ReleaseFilm[] };
  if (!response.ok) throw new Error(result.message || "Public release could not be completed.");
  return result;
}

// Existing server routes remain authoritative for identity, custody, rights and CAS.
// No provider copies, processing requests, curation approvals or social calls occur here.
export async function publishApprovedFilm(target: ReleaseFilm, fetcher: Transport = fetch) {
  const currentPayload = await readResponse(
    await fetcher("/api/studio/media-review", { cache: "no-store" }),
  );
  const current = (currentPayload.items ?? []).find((item) => item.id === target.id);
  if (
    !current ||
    !canReleaseFilm(current) ||
    releaseFingerprint(current) !== releaseFingerprint(target)
  ) {
    throw new Error("This film changed. Refresh and review its release again.");
  }
  let rightsVersion = current.rights.declarationVersion;
  if (!current.rights.publicReleaseConfirmed) {
    await readResponse(
      await fetcher(
        `/api/studio/media-uploads/${encodeURIComponent(current.rights.uploadId!)}/rights`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: current.rights.declarationVersion,
            rightsOwner: current.rights.owner || current.channel.name,
            rightsConfirmed: true,
            musicRightsStatus: current.rights.musicStatus,
            publicReleaseConfirmed: true,
          }),
        },
      ),
    );
    const refreshed = await readResponse(
      await fetcher("/api/studio/media-review", { cache: "no-store" }),
    );
    const revised = (refreshed.items ?? []).find((item) => item.id === target.id);
    const expected = {
      ...current,
      rights: {
        ...current.rights,
        publicReleaseConfirmed: true,
        owner: current.rights.owner || current.channel.name,
        declarationVersion: current.rights.declarationVersion + 1,
      },
    };
    if (
      !revised ||
      !canReleaseFilm(revised) ||
      releaseFingerprint(revised) !== releaseFingerprint(expected)
    ) {
      throw new Error("The rights declaration changed. Refresh and review before public release.");
    }
    rightsVersion = revised.rights.declarationVersion;
  }
  await readResponse(
    await fetcher(`/api/studio/official-channel-media/${encodeURIComponent(current.id)}/release`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "approve_public",
        expectedVersion: current.release.version,
        expectedUploadId: current.rights.uploadId,
        expectedAssetId: current.archive.assetId,
        expectedRightsDeclarationVersion: rightsVersion,
      }),
    }),
  );
}
