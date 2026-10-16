"use client";
import { useEffect, useRef, useState } from "react";
import { selectPublicGalleryImages } from "../../lib/domain/public-image-gallery";
import { BrandFlares } from "../manufacturers/brand-flares";

type Photo = { id: string; mediaKind: string; localPreviewPath: string | null; title?: string; description?: string };
export function BrandVideoPlaceholders({ kind }: { kind: "films" | "stories" }) {
  const title = kind === "films" ? "Films" : "Short Stories";
  const rail = useRef<HTMLDivElement>(null);
  return <section id={kind === "films" ? "brand-films" : "brand-stories"} className={"brandBaselineSection brandVideoSection brandVideoSection--" + kind} aria-labelledby={kind + "-heading"}>
    <header><div><p className="brandSectionEyebrow">{kind === "films" ? "WIDESCREEN · 16:9" : "VERTICAL · 9:16"}</p><h2 id={kind + "-heading"}>{title}</h2></div><a className={"brandAllLink brandAllLink--" + kind} href={"#" + kind + "-items"} onClick={() => { rail.current?.focus(); rail.current?.scrollTo({ left: 0 }); }}><span className="brandAllDesktop">{kind === "films" ? "All films" : "All Short Stories"}</span><span className="brandAllPhone">All</span> →</a></header>
    <div ref={rail} id={kind + "-items"} className="brandVideoRail" role="region" tabIndex={0} aria-label={title + " placeholders; scroll to view all three"} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "ArrowRight" || event.key === "ArrowLeft")) { event.preventDefault(); rail.current?.scrollBy({ left: (event.key === "ArrowRight" ? 1 : -1) * (kind === "films" ? 312 : 160), behavior: "instant" }); } }}>
      {[1, 2, 3].map(slot => <article className="brandVideoSlot" tabIndex={0} data-brand-focus aria-label={title + " placeholder " + slot + " of 3; playback unavailable"} key={slot}><div className="brandVideoPlaceholder" role="img" aria-label={title + " video placeholder " + slot + " of 3"} /><h3>Video placeholder</h3><p>Awaiting video approval.</p></article>)}
    </div>
  </section>;
}
export function BrandMedia({ slug, brandName, excludeImagePaths }: { slug: string; brandName: string; excludeImagePaths: readonly (string | undefined)[] }) {
  const [state, setState] = useState<{ slug: string; photos: Photo[]; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const exclusionKey = JSON.stringify(excludeImagePaths);
  useEffect(() => {
    const abort = new AbortController();
    void fetch("/api/v1/channels/" + encodeURIComponent(slug) + "/official-media", { cache: "no-store", signal: abort.signal })
      .then(async response => { if (!response.ok) throw new Error("Images unavailable"); return response.json() as Promise<{ items?: Photo[] }>; })
      .then(data => { if (!abort.signal.aborted) setState({ slug, photos: selectPublicGalleryImages(data.items || [], { view: "channel", excludeImagePaths: JSON.parse(exclusionKey) }).slice(0, 4), failed: false }); })
      .catch(() => { if (!abort.signal.aborted) setState({ slug, photos: [], failed: true }); });
    return () => abort.abort();
  }, [slug, attempt, exclusionKey]);
  const current = state?.slug === slug ? state : null;
  return <><BrandVideoPlaceholders kind="films" /><BrandVideoPlaceholders kind="stories" />
    <section className="brandBaselineSection brandFlaresSection" aria-label={brandName + " Flares"}><header><div><p className="brandSectionEyebrow">FROM {brandName.toUpperCase()}</p><h2>Flares</h2></div><a className="brandAllLink" href="#brand-flares-items" onClick={() => document.getElementById("brand-flares-items")?.focus()}>All Flares →</a></header><div id="brand-flares-items" tabIndex={-1}><BrandFlares key={slug} slug={slug} brandName={brandName} showEmpty embedded /></div></section>
    <section className="brandBaselineGallery" aria-label={brandName + " images"} aria-busy={!current}>
      <div className="brandGalleryGrid">{[0, 1, 2, 3].map(index => { const photo = current?.photos[index]; return <div className="brandGallerySlot" key={index}>{photo?.localPreviewPath ? <a href={photo.localPreviewPath} target="_blank" rel="noopener noreferrer" aria-label={"Open image " + (index + 1) + " from " + brandName}><img src={photo.localPreviewPath} alt={photo.description || photo.title || brandName + " image " + (index + 1)} loading="lazy" /></a> : <span role="img" aria-label={!current ? "Image loading" : current.failed ? "Image unavailable" : "No published image assigned"} />}</div>; })}</div>
      {current?.failed && <p role="status">Images could not load. <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry images</button></p>}
    </section>
  </>;
}
