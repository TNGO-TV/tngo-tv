"use client";
import { useEffect, useRef, useState } from "react";
import { selectPublicGalleryImages } from "../../lib/domain/public-image-gallery";
import { CourseVideo } from "../academy/course-video";
import { groupBrandFilms } from "../../lib/domain/brand-film-groups";
import { BrandFlares } from "../manufacturers/brand-flares";

type Photo = { id: string; mediaKind: string; localPreviewPath: string | null; title?: string; description?: string };
type Video = Photo & {title:string;playbackStatus:string;orientation:string;shortForm?:boolean;playbackKind?:"stream_hls"|"static_mp4"|null;playbackEndpoint?:string|null;previewPlaybackPath?:string|null;cardArtworkPath?:string|null};
type VideoCard = Video & { variants?: Video[] };
function ready(item:Video){return item.playbackStatus==='ready'&&(item.playbackKind==='stream_hls'?Boolean(item.playbackEndpoint):item.playbackKind==='static_mp4'&&Boolean(item.previewPlaybackPath));}
export function BrandVideoPlaceholders({ kind, items=[], phase="loading" }: { kind: "films" | "stories";items?:VideoCard[];phase?:"loading"|"ready"|"error" }) {
  const title = kind === "films" ? "Films" : "Short Stories";
  const rail = useRef<HTMLDivElement>(null);
  const [active,setActive]=useState<{cardId:string;mediaId:string}|null>(null);
  const cards=useRef<Array<HTMLElement|null>>([]);
  useEffect(()=>{if(active)cards.current.find(node=>node?.dataset.mediaId===active.cardId)?.querySelector<HTMLVideoElement>("video")?.focus();},[active]);
  function close(index:number){setActive(null);cards.current[index]?.focus();}
  return <section id={kind === "films" ? "brand-films" : "brand-stories"} className={"brandBaselineSection brandVideoSection brandVideoSection--" + kind} aria-labelledby={kind + "-heading"}>
    <header><div><p className="brandSectionEyebrow">{kind === "films" ? "WIDESCREEN · 16:9" : "VERTICAL · 9:16"}</p><h2 id={kind + "-heading"}>{title}</h2></div><a className={"brandAllLink brandAllLink--" + kind} href={"#" + kind + "-items"} onClick={() => { rail.current?.focus(); rail.current?.scrollTo({ left: 0 }); }}><span className="brandAllDesktop">{kind === "films" ? "All films" : "All Short Stories"}</span><span className="brandAllPhone">All</span> →</a></header>
    <div ref={rail} id={kind + "-items"} className="brandVideoRail" role="region" tabIndex={0} aria-label={title + "; scroll to view all three slots"} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "ArrowRight" || event.key === "ArrowLeft")) { event.preventDefault(); rail.current?.scrollBy({ left: (event.key === "ArrowRight" ? 1 : -1) * (kind === "films" ? 312 : 160), behavior: "instant" }); } }}>
      {[0,1,2].map(index=>{const item=items[index];const playing=Boolean(item&&active?.cardId===item.id);const selected=item?.variants?.find(version=>version.id===active?.mediaId)??item;const unavailable=phase==='loading'?'Loading published media…':phase==='error'?'Media could not load.':kind==='films'?'No published film assigned':'No published story assigned';return <article ref={node=>{cards.current[index]=node;}} className="brandVideoSlot" data-media-id={item?.id} data-media-versions={item?JSON.stringify((item.variants??[item]).map(version=>version.id)):undefined} tabIndex={0} data-brand-focus aria-label={item?'Play '+item.title:unavailable} key={item?.id??index} onKeyDown={event=>{if(event.target===event.currentTarget&&item&&(event.key==='Enter'||event.key===' ')){event.preventDefault();setActive({cardId:item.id,mediaId:item.id});}}}>
        <div className="brandVideoPlaceholder">{item?playing?<div className="brandPlaybackSurface" onKeyDown={event=>{if(event.key==='Escape'||event.key==='BrowserBack'){event.preventDefault();event.stopPropagation();close(index);}}}>{selected.playbackKind==='stream_hls'?<CourseVideo preferMse key={selected.id} title={selected.title} endpoint={selected.playbackEndpoint!} poster={selected.cardArtworkPath??undefined} aspectRatio={kind==='stories'?'portrait':'landscape'}/>:<video key={selected.id} title={selected.title} aria-label={selected.title} src={selected.previewPlaybackPath!} poster={selected.cardArtworkPath??undefined} controls playsInline preload="metadata" onError={event=>{event.currentTarget.parentElement?.setAttribute('data-playback-error','true');}}/>}{item.variants&&item.variants.length>1&&<select className="brandPlaybackVersion" aria-label={"Video version for "+item.title} value={selected.id} onChange={event=>setActive({cardId:item.id,mediaId:event.target.value})}>{item.variants.map(version=><option key={version.id} value={version.id}>{version.title}</option>)}</select>}<button type="button" className="brandPlaybackClose" onClick={()=>close(index)}>Close video</button><p className="brandStaticPlaybackError" role="alert">Video could not play. Close and retry.</p></div>:<button className="brandVideoPlay" type="button" tabIndex={-1} aria-label={'Play '+item.title} onClick={()=>setActive({cardId:item.id,mediaId:item.id})}>{item.cardArtworkPath&&<img src={item.cardArtworkPath} alt=""/>}<span>▶ Play</span></button>:<div role="img" aria-label={unavailable}/>}</div>
        <h3>{item?.title??(kind==='films'?'Film unavailable':'Story unavailable')}</h3><p>{item?'Official channel video':unavailable}</p>
      </article>;})}
    </div>
  </section>;
}
export function BrandMedia({ slug, brandName, excludeImagePaths }: { slug: string; brandName: string; excludeImagePaths: readonly (string | undefined)[] }) {
  const [state, setState] = useState<{ slug: string; photos: Photo[]; videos:Video[]; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const exclusionKey = JSON.stringify(excludeImagePaths);
  useEffect(() => {
    const abort = new AbortController();
    void fetch("/api/v1/channels/" + encodeURIComponent(slug) + "/official-media", { cache: "no-store", signal: abort.signal })
      .then(async response => { if (!response.ok) throw new Error("Images unavailable"); return response.json() as Promise<{ items?: Video[] }>; })
      .then(data => { if (!abort.signal.aborted) setState({ slug, videos:(data.items||[]).filter(item=>item.mediaKind==="video"&&ready(item)), photos: selectPublicGalleryImages(data.items || [], { view: "channel", excludeImagePaths: JSON.parse(exclusionKey) }).slice(0, 4), failed: false }); })
      .catch(() => { if (!abort.signal.aborted) setState({ slug, photos: [], videos:[], failed: true }); });
    return () => abort.abort();
  }, [slug, attempt, exclusionKey]);
  const current = state?.slug === slug ? state : null;
  const cards=(portrait:boolean)=>groupBrandFilms(slug,(current?.videos??[]).filter(item=>portrait?(item.shortForm||item.orientation==="portrait"):(!item.shortForm&&item.orientation==="landscape"))).map(group=>({...group.primary,variants:group.variants}));
  return <><BrandVideoPlaceholders kind="films" items={cards(false)} phase={!current?"loading":current.failed?"error":"ready"}/><BrandVideoPlaceholders kind="stories" items={cards(true)} phase={!current?"loading":current.failed?"error":"ready"}/>
    <section className="brandBaselineSection brandFlaresSection" aria-label={brandName + " Flares"}><header><div><p className="brandSectionEyebrow">FROM {brandName.toUpperCase()}</p><h2>Flares</h2></div><a className="brandAllLink" href="#brand-flares-items" onClick={() => document.getElementById("brand-flares-items")?.focus()}>All Flares →</a></header><div id="brand-flares-items" tabIndex={-1}><BrandFlares key={slug} slug={slug} brandName={brandName} showEmpty embedded /></div></section>
    <section className="brandBaselineGallery" aria-label={brandName + " images"} aria-busy={!current}>
      <div className="brandGalleryGrid">{[0, 1, 2, 3].map(index => { const photo = current?.photos[index]; return <div className="brandGallerySlot" key={index}>{photo?.localPreviewPath ? <a href={photo.localPreviewPath} target="_blank" rel="noopener noreferrer" aria-label={"Open image " + (index + 1) + " from " + brandName}><img src={photo.localPreviewPath} alt={photo.description || photo.title || brandName + " image " + (index + 1)} loading="lazy" /></a> : <span role="img" aria-label={!current ? "Image loading" : current.failed ? "Image unavailable" : "No published image assigned"} />}</div>; })}</div>
      {current?.failed && <p role="status">Images could not load. <button type="button" onClick={() => setAttempt(value => value + 1)}>Retry images</button></p>}
    </section>
  </>;
}
