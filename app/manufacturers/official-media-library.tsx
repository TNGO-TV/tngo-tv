"use client";

import { useEffect, useMemo, useState } from "react";

type MediaItem = {
  id: string;
  title: string;
  description: string;
  mediaKind: "video" | "image";
  mimeType: string;
  byteSize: number | null;
  width: number | null;
  height: number | null;
  rotationDegrees: number;
  orientation: "portrait" | "landscape" | "square" | "unknown";
  durationMs: number | null;
  collection: string;
  localPreviewPath: string | null;
  cardArtworkPath: string | null;
  channelSection: string | null;
  artworkDisclosure: string | null;
  releaseStatus: "draft_only";
  automaticPublish: false;
  automaticSyndication: false;
  sourceUrl: string;
};

type LibraryResponse = {
  channel: { name: string; disclosure: string };
  counts: { videos: number; images: number; sourceRecords: number; videoSourceRecords: number; aliases: number };
  items: MediaItem[];
};

export function OfficialMediaLibrary({
  slug,
  brandName,
  disclosure,
}: {
  slug: string;
  brandName: string;
  disclosure: string;
}) {
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/channels/${encodeURIComponent(slug)}/official-media`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("official media unavailable");
        return response.json() as Promise<LibraryResponse>;
      })
      .then((result) => active && setLibrary(result))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [slug]);

  const videos = useMemo(() => library?.items.filter((item) => item.mediaKind === "video") ?? [], [library]);
  const images = useMemo(() => library?.items.filter((item) => item.mediaKind === "image") ?? [], [library]);
  const videoSections = useMemo(() => {
    const sections = new Map<string, MediaItem[]>();
    for (const item of videos) {
      const section = item.channelSection || item.collection || "Official films";
      sections.set(section, [...(sections.get(section) ?? []), item]);
    }
    const entries = [...sections.entries()];
    const preferredOrder = slug === "hardy-rifles"
      ? ["Meet the line up", "How it’s made", "Class Hardy"]
      : slug === "archon-firearms"
        ? ["Archon in motion", "Control", "Versatility"]
        : [];
    return entries.sort(([left], [right]) => sectionRank(left, preferredOrder) - sectionRank(right, preferredOrder));
  }, [slug, videos]);

  return (
    <section className="officialLibrary" aria-labelledby={`${slug}-library-heading`}>
      <div className="officialLibraryHead">
        <div>
          <p>THE OFFICIAL CHANNEL</p>
          <h2 id={`${slug}-library-heading`}>Films worth watching. Stories worth keeping.</h2>
        </div>
        <div className="officialLibraryCount" aria-label="Official channel media totals">
          <strong>{library?.counts.videos ?? "—"}</strong><span>Films</span>
          <strong>{library?.counts.images ?? "—"}</strong><span>Photographs</span>
        </div>
      </div>

      {!library && !failed && <p className="officialLibraryState">Loading the private official channel…</p>}
      {failed && <p className="officialLibraryState error">The private media library is unavailable. No unverified fallback has been shown.</p>}

      {videoSections.map(([section, items], sectionIndex) => (
        <section className="officialFilmSection" id={sectionId(section)} key={section}>
          <header className="officialFilmSectionHead">
            <div><span>{String(sectionIndex + 1).padStart(2, "0")}</span><h2>{section}</h2></div>
            <p>{items.length} {items.length === 1 ? "film" : "films"} · {disclosure}</p>
          </header>
          <div className="officialVideoGrid">
            {items.map((item, index) => {
              const fallbackArtwork = images[(index + sectionIndex) % Math.max(images.length, 1)]?.localPreviewPath;
              const artwork = item.cardArtworkPath ?? fallbackArtwork;
              return (
                <article className={index === 0 && items.length >= 3 && items.length % 2 === 1 ? "officialFilmFeatured" : ""} key={item.id}>
                  <a className="officialMediaVisual" href={item.sourceUrl} target="_blank" rel="noreferrer" aria-label={`Open ${cleanTitle(item.title)} from the private official source`}>
                    {artwork ? <img src={artwork} alt="" /> : <span className="officialArtworkPending">Official channel artwork pending</span>}
                    <span className="officialArtworkLabel">{item.artworkDisclosure ?? "Brand-supplied channel artwork"}</span>
                    {item.orientation !== "unknown" && <small>{item.orientation.toUpperCase()} VIDEO</small>}
                    <b>Open official source <i>↗</i></b>
                  </a>
                  <div className="officialMediaBody">
                    <span>FILM {String(index + 1).padStart(2, "0")} · {item.collection}</span>
                    <h3>{cleanTitle(item.title)}</h3>
                    <p>{disclosure}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      {library && (
        <div className="officialLibraryStatus">
          <p><b>Private channel status.</b> Every film remains a draft. Nothing is automatically published or syndicated.</p>
          <details>
            <summary>Owner provenance note</summary>
            <p>{library.counts.videoSourceRecords} supplied video source records are retained. {library.counts.aliases} possible aliases remain preserved until private R2 hashing can confirm whether their bytes are duplicates.</p>
          </details>
        </div>
      )}

      {images.length > 0 && (
        <section className="officialStillSection">
          <div className="officialStillIntro">
            <p>SELECTED OFFICIAL MEDIA</p>
            <h2>Made to stop the scroll.</h2>
            <span>Authentic photography supplied by {brandName}, selected for this channel.</span>
          </div>
          <div className="officialStillGrid">
            {images.map((item, index) => (
              <article className={index === 0 ? "officialStillLead" : ""} key={item.id}>
                <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                  {item.localPreviewPath && <img src={item.localPreviewPath} alt={`${brandName}: ${item.description || cleanTitle(item.title)}`} />}
                  <span>{item.description || cleanTitle(item.title)}</span>
                </a>
                <p>{disclosure}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}

function cleanTitle(title: string) {
  return title
    .replace(/\.(mp4|mov|m4v|webm|mkv|jpe?g|png|webp)$/i, "")
    .replace(/(?:^|\s)(?:reel spec|final|draft \d+|v\d+)(?:\s|$)/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sectionId(section: string) {
  return section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function sectionRank(section: string, preferredOrder: string[]) {
  const rank = preferredOrder.indexOf(section);
  return rank === -1 ? preferredOrder.length : rank;
}
