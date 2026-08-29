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
  logo,
  logoAlt,
  logoSurface,
}: {
  slug: string;
  brandName: string;
  disclosure: string;
  logo: string;
  logoAlt: string;
  logoSurface: "light" | "dark";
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

  return (
    <section className="officialLibrary" aria-labelledby={`${slug}-library-heading`}>
      <div className="officialLibraryHead">
        <div><p>PRIVATE OFFICIAL CHANNEL LIBRARY</p><h2 id={`${slug}-library-heading`}>Every supplied film. One verified source.</h2></div>
        <div className="officialLibraryCount"><strong>{library?.counts.videos ?? "—"}</strong><span>channel films</span><strong>{library?.counts.videoSourceRecords ?? "—"}</strong><span>video source records</span><strong>{library?.counts.images ?? "—"}</strong><span>selected stills</span></div>
      </div>

      {!library && !failed && <p className="officialLibraryState">Loading the database-controlled private library…</p>}
      {failed && <p className="officialLibraryState error">The private media library is unavailable. No unverified fallback has been shown.</p>}

      {videos.length > 0 && (
        <div className="officialVideoGrid">
          {videos.map((item, index) => (
            <article key={item.id}>
              <a className={`officialMediaVisual ${item.orientation}`} href={item.sourceUrl} target="_blank" rel="noreferrer">
                {item.localPreviewPath ? <img src={item.localPreviewPath} alt="" /> : <span className={`officialMediaLogo ${logoSurface}`}><img src={logo} alt={logoAlt} /></span>}
                <b>▶</b>{item.orientation !== "unknown" && <small>{item.orientation.toUpperCase()}</small>}
              </a>
              <div className="officialMediaBody"><span>FILM {String(index + 1).padStart(2, "0")} · {item.collection}</span><h3>{cleanTitle(item.title)}</h3><p>{disclosure}</p><small>Private draft · no automatic publication or syndication</small><a href={item.sourceUrl} target="_blank" rel="noreferrer">Open private source ↗</a></div>
            </article>
          ))}
        </div>
      )}

      {library && library.counts.aliases > 0 && <p className="officialAliasNote">{library.counts.aliases} additional source aliases are retained in the database until private R2 hashing confirms whether their bytes are duplicates. Nothing has been discarded.</p>}

      {images.length > 0 && (
        <div className="officialStillSection"><div><p>SELECTED OFFICIAL MEDIA</p><h2>Photography chosen for the channel.</h2></div><div className="officialStillGrid">{images.map((item) => <article key={item.id}><a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.localPreviewPath ? <img src={item.localPreviewPath} alt={`${brandName}: ${cleanTitle(item.title)}`} /> : <span className={`officialMediaLogo ${logoSurface}`}><img src={logo} alt={logoAlt} /></span>}</a><h3>{cleanTitle(item.title)}</h3><p>{disclosure}</p><small>{item.orientation} · private selected media</small></article>)}</div></div>
      )}
    </section>
  );
}

function cleanTitle(title: string) {
  return title.replace(/\.(mp4|mov|m4v|webm|mkv|jpe?g|png|webp)$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}
