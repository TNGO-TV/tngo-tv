"use client";

import { ShortFormRail } from "./short-form-rail";
import { BrandFlares } from "./brand-flares";
import { BRAND_VIDEO_CATEGORIES, brandVideoCategory } from "../../lib/domain/brand-video-library";
import { groupBrandFilms } from "../../lib/domain/brand-film-groups";
import { selectPublicGalleryImages } from "../../lib/domain/public-image-gallery";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { captureProductEvent } from "../../lib/client/product-analytics";
import { TngoPlayer, type TngoPlayerPhase } from "../player/tngo-player";

/**
 * Owner order 2026-10-24 ~15:49 PT (America/Los_Angeles): empty = Figma placecards,
 * not hide-empty. Brand channel rows keep structure walkable when the library is empty
 * (Films 16:9, Stories 9:16, Flares 4:5). Neutral frames only — no titles or invented media.
 */
export const SHOW_ROW_PLACEHOLDERS = true;
/** How many neutral tiles an empty row shows; enough to fill a 1440 px row. */
export const BRAND_ROW_PLACEHOLDER_TILES = { films: 4, stories: 6, flares: 5 } as const;

type MediaItem = {
  id: string;
  title: string;
  description: string;
  mediaKind: "video" | "image";
  orientation: "portrait" | "landscape" | "square" | "unknown";
  collection: string;
  localPreviewPath: string | null;
  cardArtworkPath: string | null;
  /** A poster cut at the film's own frame, when the API provides one (e.g. a Mux thumbnail). */
  posterPath?: string | null;
  channelSection: string | null;
  artworkDisclosure: string | null;
  playbackStatus: "ready" | "preparing";
  playbackKind: "stream_hls" | null;
  playbackEndpoint: string | null;
  watchPagePath?: string | null;
  shortForm?: boolean;
  videoCategory?: string;
  showOnChannel?: boolean;
  selectionVersion?: number;
  selectedAt?: string | null;
};

type LibraryResponse = {
  channel: { name: string; disclosure: string };
  capabilities?: { plan: "standard" | "premium"; featuredLimit: number; productLimit: number };
  counts: {
    videos: number;
    playableVideos: number;
    pendingVideos: number;
    images: number;
  };
  items: MediaItem[];
};

export function OfficialMediaLibrary({
  slug,
  brandName,
  disclosure,
  view = "library",
  excludeImagePaths,
}: {
  slug: string;
  brandName: string;
  disclosure: string;
  view?: "channel" | "library";
  initialFeaturedIds?: readonly string[];
  userExperienceIds?: readonly string[];
  excludeImagePaths?: readonly (string | null | undefined)[];
}) {
  const [libraryAttempt, setLibraryAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [activeVideo, setActiveVideo] = useState<{ item: MediaItem; artwork: string | null } | null>(null);
  const [playerPhase, setPlayerPhase] = useState<TngoPlayerPhase>("loading");
  // Each Play, Watch next or Retry gesture mounts a fresh player for that film.
  const [playerAttempt, setPlayerAttempt] = useState(0);
  const playerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const activeVideoRef = useRef<{ id: string } | null>(null);
  const playCapturedRef = useRef(false);

  useEffect(() => {
    captureProductEvent("brand_page_viewed", { brand_slug: slug });
  }, [slug]);

  const closePlayer = useCallback(() => {
    setActiveVideo(null);
    window.requestAnimationFrame(() => {
      if (playerTriggerRef.current?.isConnected) playerTriggerRef.current.focus();
    });
  }, []);

  // Product events come from the player's own media element; the player attaches the video.
  const onPlayerMedia = useCallback(
    (media: HTMLVideoElement | null) => {
      if (!media) return;
      media.addEventListener("playing", () => {
        const film = activeVideoRef.current?.id;
        if (film && !playCapturedRef.current) {
          playCapturedRef.current = true;
          captureProductEvent("film_play_started", { brand_slug: slug, film_id: film });
        }
      });
      media.addEventListener("ended", () => {
        const film = activeVideoRef.current?.id;
        if (film) captureProductEvent("film_watched_to_end", { brand_slug: slug, film_id: film });
      });
    },
    [slug],
  );
  const onPlayerPhase = useCallback(
    (phase: TngoPlayerPhase) => {
      setPlayerPhase(phase);
      const film = activeVideoRef.current?.id;
      if (phase === "error" && film)
        captureProductEvent("player_failed", { brand_slug: slug, film_id: film });
    },
    [slug],
  );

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
  }, [slug, libraryAttempt]);

  useEffect(() => {
    if (!library || !window.location.hash) return;
    let targetId: string;
    try {
      targetId = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      // A malformed incoming fragment must not prevent browsing the library.
      return;
    }
    const target = document.getElementById(targetId);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [library]);

  useEffect(() => {
    if (!activeVideo) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePlayer();
      if (event.key === "Tab") {
        const scope = document.fullscreenElement ?? document.querySelector(".officialPlayer");
        const controls = Array.from(scope?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]") ?? []);
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [activeVideo, closePlayer]);

  useEffect(() => {
    activeVideoRef.current = activeVideo ? { id: activeVideo.item.id } : null;
    playCapturedRef.current = false;
  }, [activeVideo]);

  function openVideo(item: MediaItem, artwork: string | null, trigger?: HTMLButtonElement) {
    if (!isPlaybackReady(item)) return;
    if (trigger) playerTriggerRef.current = trigger;
    setPlayerPhase("loading");
    setPlayerAttempt((value) => value + 1);
    setActiveVideo({ item, artwork });
  }

  const playerStatus = playerPhaseLabel(playerPhase);

  const filmGroups = useMemo(() => groupBrandFilms(slug, library?.items.filter((item) => item.mediaKind === "video") ?? []), [slug, library]);
  const videos = useMemo(() => filmGroups.map(group => group.primary), [filmGroups]);
  const groupFor = (item: MediaItem) => filmGroups.find(group => group.variants.some(variant => variant.id === item.id));
  const images = useMemo(() => selectPublicGalleryImages(library?.items ?? [], { view, excludeImagePaths }), [library, view, excludeImagePaths]);
  const browseAll = !query.trim() && !sectionFilter && !categoryFilter;
  const shortFormVideos = videos.filter(item => item.shortForm && isPlaybackReady(item));
  const filteredShortFormVideos = shortFormVideos.filter(item => `${cleanTitle(item.title)} ${item.description}`.toLowerCase().includes(query.trim().toLowerCase()) && (!categoryFilter || brandVideoCategory(item.videoCategory) === categoryFilter) && (!sectionFilter || (item.channelSection || item.collection || "Official films") === sectionFilter));

  const videoSections = useMemo(() => {
    // Channel pages draw Films, Stories and Flares instead of these shelves.
    // The shelf list itself stays unconditional so Play is not treated as part of drawing the page.
    if (view !== "library") return [];
    const sections = new Map<string, MediaItem[]>();
    for (const item of videos.filter(item => !item.shortForm)) {
      const variants = filmGroups.find(group => group.primary.id === item.id)?.variants ?? [item];
      if (!variants.some(variant => `${cleanTitle(variant.title)} ${variant.description}`.toLowerCase().includes(query.trim().toLowerCase()))) continue;
      if (categoryFilter && !variants.some(variant => brandVideoCategory(variant.videoCategory) === categoryFilter)) continue;
      const section = item.channelSection || item.collection || "Official films";
      if (sectionFilter && section !== sectionFilter) continue;
      sections.set(section, [...(sections.get(section) ?? []), item]);
    }
    return [...sections.entries()].map(([section, items]) => ({ section, items, kind: "library" as "featured" | "product" | "instructional" | "experiences" | "library" }));
  }, [videos, filmGroups, query, sectionFilter, categoryFilter, view]);

  const channelFilms = view === "channel" ? videos.filter((item) => isPlaybackReady(item) && !item.shortForm && item.orientation !== "portrait") : [];
  const channelStories = view === "channel" ? videos.filter((item) => isPlaybackReady(item) && (item.shortForm || item.orientation === "portrait")) : [];
  const viewingQueue = (view === "channel" ? [...channelFilms, ...channelStories] : videoSections.flatMap(({ items }) => items)).filter(isPlaybackReady);
  const currentIndex = activeVideo ? viewingQueue.findIndex(item => groupFor(item)?.variants.some(variant => variant.id === activeVideo.item.id)) : -1;
  const nextFilm = currentIndex >= 0 ? viewingQueue[currentIndex + 1] : undefined;

  return (
    <>
    <section className="officialLibrary" aria-label={`${brandName} videos`}>
      {view === "library" && <div className="officialLibraryHead">
        <div>
          <h2 id={`${slug}-library-heading`}>Videos</h2>
        </div>
        <div className="officialLibraryCount" aria-label="Official channel media totals">
          <strong>{library ? videos.filter(isPlaybackReady).length : "—"}</strong><span>Films available</span>
          {videos.some(item => !isPlaybackReady(item)) && <><strong>{videos.filter(item => !isPlaybackReady(item)).length}</strong><span>Processing</span></>}
          {Boolean(library?.counts.images) && <><strong>{library?.counts.images}</strong><span>Photographs</span></>}
        </div>
      </div>}

      {!library && !failed && <p className="officialLibraryState">Loading the official channel…</p>}
      {failed && <p className="officialLibraryState error">The official media library is temporarily unavailable. <button type="button" onClick={() => { setFailed(false); setLibraryAttempt(value => value + 1); }}>Retry library</button></p>}

      {library && videos.length === 0 && !(view === "channel" && SHOW_ROW_PLACEHOLDERS) && <p className="officialLibraryState" role="status">No published films are available yet.</p>}
      {view === "library" && library && videos.length > 0 && <div className="discoveryFilter">
        <label>Search films<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Film title or topic" /></label>
        <label>Video type<select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}><option value="">All video types</option>{BRAND_VIDEO_CATEGORIES.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
        <label>Section<select value={sectionFilter} onChange={e => setSectionFilter(e.target.value)}><option value="">All sections</option>{[...new Set(videos.map(item => item.channelSection || item.collection || "Official films"))].map(section => <option key={section}>{section}</option>)}</select></label>
        {videoSections.length === 0 && filteredShortFormVideos.length === 0 && <div role="status"><p>No matching films.</p><button onClick={() => { setQuery(""); setSectionFilter(""); setCategoryFilter(""); }}>Clear filters</button></div>}
      </div>}
      {view === "library" && <ShortFormRail items={filteredShortFormVideos} brandName={brandName} />}
      {view === "channel" && (channelFilms.length > 0 || (library && SHOW_ROW_PLACEHOLDERS)) && <FormatRow slug={slug} kind="films" title="Films" items={channelFilms} groupFor={groupFor} openVideo={openVideo} showPlaceholders={SHOW_ROW_PLACEHOLDERS} />}
      {view === "channel" && (channelStories.length > 0 || (library && SHOW_ROW_PLACEHOLDERS)) && <FormatRow slug={slug} kind="stories" title="Stories" items={channelStories} groupFor={groupFor} openVideo={openVideo} showPlaceholders={SHOW_ROW_PLACEHOLDERS} />}
      {view === "channel" && <BrandFlares slug={slug} brandName={brandName} showPlaceholders={SHOW_ROW_PLACEHOLDERS} placeholderTiles={BRAND_ROW_PLACEHOLDER_TILES.flares} />}
      {videoSections.filter(section => section.kind !== "product").map((primary, sectionIndex) => (
        <div key={primary.kind + primary.section} data-video-section={primary.kind} role={primary.kind === "featured" ? "group" : undefined} aria-label={primary.kind === "featured" ? "Featured and Product videos" : undefined}>
        {(primary.kind === "featured" ? videoSections.filter(section => section.kind === "featured" || section.kind === "product") : [primary]).filter(section => section.items.length > 0).map(({section, items, kind}) => (
        <section className="officialFilmSection" id={kind === "library" ? sectionId(section) : `${slug}-${kind}-videos`} key={`${kind}-${section}`}>
          {kind === "library" && (sectionIndex === 0 || videoSections[sectionIndex - 1].kind !== "library") && <div className="officialArchiveHeading"><h2>{browseAll ? "Video library" : "Browse videos"}</h2></div>}
          <header className="officialFilmSectionHead">
            <div>{view === "library" && <span>{String(sectionIndex + 1).padStart(2, "0")}</span>}<h2>{section}</h2></div>
            {view === "library" && <p>{items.filter(isPlaybackReady).length} available now · {items.length} {items.length === 1 ? "film" : "films"}</p>}
          </header>
          <div className="officialVideoGrid">
            {items.map((item) => {
              const group = groupFor(item);
              const displayTitle = cleanTitle(group?.title ?? item.title);
              const artwork = item.cardArtworkPath;
              const playbackReady = isPlaybackReady(item);
              const visual = (
                <>
                  {artwork ? <img src={artwork} srcSet={`${artwork} 1x`} width={1920} height={1080} loading="lazy" alt={`${cleanTitle(item.title)} — ${item.artworkDisclosure ?? "Brand-supplied channel artwork"}`} /> : <span className="officialArtworkPending">Official channel artwork pending</span>}
                  {playbackReady
                    ? <span className="officialPlayCue" aria-hidden="true"><i>▶</i><em>TNGO Play</em></span>
                    : <span className="officialPendingCue" aria-hidden="true"><i>◷</i><em>Processing</em></span>}
                </>
              );
              return (
                <article className={playbackReady ? "officialFilmReady" : "officialFilmPending"} key={item.id}>
                  {playbackReady ? (
                    <button
                      className="officialMediaVisual"
                      type="button"
                      onClick={(event) => openVideo(item, artwork ?? null, event.currentTarget)}
                      aria-label={`Play ${cleanTitle(item.title)} in the TNGO player`}
                    >
                      {visual}
                    </button>
                  ) : (
                    <div className="officialMediaVisual officialMediaVisualPending" aria-label={`${cleanTitle(item.title)} is a video coming soon`}>
                      {visual}
                    </div>
                  )}
                  <div className="officialMediaBody">
                    <h3>{displayTitle}</h3>
                    {brandVideoCategory(item.videoCategory) !== "general" && <span className="officialVideoCategory">{BRAND_VIDEO_CATEGORIES.find(category => category.value === item.videoCategory)?.label}</span>}
                    {item.description && <p>{item.description}</p>}
                    {item.watchPagePath && <a href={item.watchPagePath} aria-label={`Open the film page for ${displayTitle}`}>Film page →</a>}
                    {group && group.variants.length > 1 && <details className="officialFilmVersions">
                      <summary>{group.variants.length} versions</summary>
                      <ul>{group.variants.map(variant => <li key={variant.id}>
                        <button type="button" disabled={!isPlaybackReady(variant)} onClick={event => openVideo(variant, variant.cardArtworkPath, event.currentTarget)}>{cleanTitle(variant.title)}{!isPlaybackReady(variant) ? " — unavailable" : ""}</button>
                      </li>)}</ul>
                    </details>}
                    <small className={`officialPlaybackState ${playbackReady ? "ready" : "pending"}`}>{playbackReady ? "Play in TNGO" : "Processing"}</small>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        ))}
        </div>
      ))}

      {view === "channel" && library && (videos.length > 0 || library.counts.images > 0) && <div className="officialLibraryArchiveLink"><a href={`/brands/${encodeURIComponent(slug)}/library`}>Full media library <span aria-hidden="true">→</span></a></div>}
      {images.length > 0 && (
        <section className="officialStillSection">
          <div className="officialStillIntro">
              <h2>Photographs</h2>
          </div>
          <div className="officialStillGrid">
            {images.map((item) => (
              <article key={item.id}>
                <a className="officialStillVisual" href={item.localPreviewPath!} target="_blank" rel="noopener noreferrer" aria-label={`Open full photograph: ${item.description || cleanTitle(item.title)} (new tab)`}>
                  <img src={item.localPreviewPath!} alt={`${brandName}: ${item.description || cleanTitle(item.title)}`} loading="lazy" width={1080} height={1350} srcSet={`${item.localPreviewPath} 1x`} />
                </a>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeVideo && (
        <div
          className="officialPlayerScrim"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) closePlayer();
          }}
        >
          <section
            className="officialPlayer"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${activeVideo.item.id}-player-title`}
            aria-describedby={`${activeVideo.item.id}-player-status`}
          >
            <header className="officialPlayerHead">
              <div><b>TNGO PLAYER</b><span>Official-channel playback</span></div>
              <button type="button" onClick={closePlayer} aria-label="Close TNGO player" autoFocus>Close <i>×</i></button>
            </header>
            <div
              className={`officialPlayerStage${activeVideo.item.orientation === "portrait" ? " portrait" : ""}`}
            >
              <TngoPlayer
                key={`${activeVideo.item.id}:${playerAttempt}`}
                mode="film"
                title={cleanTitle(activeVideo.item.title)}
                endpoint={activeVideo.item.playbackEndpoint ?? undefined}
                poster={activeVideo.artwork ?? undefined}
                startOnMount
                onMedia={onPlayerMedia}
                onPhaseChange={onPlayerPhase}
              />
            </div>
            <div className="officialPlayerNext">
              {nextFilm ? <>
                <div><span>Up next</span><strong>{cleanTitle(nextFilm.title)}</strong></div>
                <button type="button" onClick={() => openVideo(nextFilm, nextFilm.cardArtworkPath)}>Watch next <span aria-hidden="true">→</span></button>
              </> : <><div><span>{viewingQueue.length > 1 ? "END OF THIS COLLECTION" : "MORE FROM TNGO"}</span><strong>Find your next film.</strong></div><button type="button" onClick={closePlayer}>Back to films <span aria-hidden="true">→</span></button></>}
            </div>
            <footer className="officialPlayerMeta">
              <div>
                <span>{brandName} · Official film</span>
                <h2 id={`${activeVideo.item.id}-player-title`}>{cleanTitle(activeVideo.item.title)}</h2>
              </div>
              <p id={`${activeVideo.item.id}-player-status`}>
                {playerStatus}. {disclosure}
              </p>
            </footer>
          </section>
        </div>
      )}
    </section>
    </>
  );
}

function FormatRow({
  slug,
  kind,
  title,
  items,
  groupFor,
  openVideo,
  showPlaceholders = false,
}: {
  slug: string;
  kind: "films" | "stories";
  title: string;
  items: MediaItem[];
  groupFor: (item: MediaItem) => { title: string; variants: MediaItem[] } | undefined;
  openVideo: (item: MediaItem, artwork: string | null, trigger?: HTMLButtonElement) => void;
  showPlaceholders?: boolean;
}) {
  const placeholders = items.length === 0 && showPlaceholders ? BRAND_ROW_PLACEHOLDER_TILES[kind] : 0;
  return (
    <section className={`officialFilmSection officialFormat-${kind} brandRow brandRow--${kind}`} id={`${slug}-${kind}`} aria-labelledby={`${slug}-${kind}-heading`} data-row-placeholders={placeholders > 0 ? "true" : undefined}>
      <header className="brandRowHead"><h2 id={`${slug}-${kind}-heading`}>{title}</h2></header>
      <div className="brandRowTrack">
        {items.map((item) => {
          const displayTitle = cleanTitle(groupFor(item)?.title ?? item.title);
          const artwork = item.cardArtworkPath;
          return (
            <article className="brandRowTile" key={item.id}>
              <button className="brandRowMedia" type="button" onClick={(event) => openVideo(item, artwork ?? null, event.currentTarget)} aria-label={`Play ${cleanTitle(item.title)} in the TNGO player`}>
                <RowArtwork item={item} ratio={kind === "films" ? 16 / 9 : 9 / 16} alt={`${cleanTitle(item.title)} — ${item.artworkDisclosure ?? "Brand-supplied channel artwork"}`} />
                <span className="brandRowPlay" aria-hidden="true"><i>▶</i></span>
              </button>
              <h3 className="brandRowTitle">{displayTitle}</h3>
            </article>
          );
        })}
        {Array.from({ length: placeholders }, (_, index) => <BrandRowPlaceholder key={`placeholder-${index}`} kind={kind === "films" ? "film" : "story"} />)}
      </div>
    </section>
  );
}

/** How far a source may differ from its tile's aspect ratio and still fill it without a visible crop. */
export const ROW_RATIO_TOLERANCE = 0.08;

export function fitsRowRatio(width: number, height: number, ratio: number) {
  if (!(width > 0 && height > 0)) return false;
  return Math.abs(width / height - ratio) / ratio <= ROW_RATIO_TOLERANCE;
}

function RowArtwork({ item, ratio, alt }: { item: MediaItem; ratio: number; alt: string }) {
  const sources = [item.posterPath, item.cardArtworkPath].filter((path, index, all): path is string => Boolean(path) && all.indexOf(path) === index);
  const [attempt, setAttempt] = useState(0);
  const [fits, setFits] = useState(false);
  if (attempt >= sources.length) return null;
  const next = () => { setFits(false); setAttempt((value) => value + 1); };
  const check = (image: HTMLImageElement | null) => {
    if (!image?.complete || image.naturalWidth === 0) return;
    if (fitsRowRatio(image.naturalWidth, image.naturalHeight, ratio)) setFits(true);
    else next();
  };
  // Hidden until its shape is confirmed, so a wrong-shaped source never shows cropped.
  // An image already in the cache can finish before hydration, so the ref checks it as well as onLoad.
  return <img key={sources[attempt]} ref={check} src={sources[attempt]} srcSet={`${sources[attempt]} 1x`} width={Math.round(1080 * ratio)} height={1080} alt={alt} loading="lazy" data-fits={fits ? "true" : "false"} onLoad={(event) => check(event.currentTarget)} onError={next} />;
}

/** A tile at the row's Figma shape with its Figma label. It stands in for media that has not arrived. */
export function BrandRowPlaceholder({ kind = "film" }: { kind?: "film" | "story" | "flare" }) {
  return <div className="brandRowTile brandRowTile--placeholder"><div className="brandRowMedia" data-placeholder-kind={kind}></div></div>;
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

function isPlaybackReady(item: MediaItem) {
  if (item.playbackStatus !== "ready") return false;
  if (item.playbackKind === "stream_hls") return Boolean(item.playbackEndpoint);
  return false;
}

function playerPhaseLabel(phase: TngoPlayerPhase) {
  if (phase === "loading" || phase === "preroll") return "Loading TNGO playback";
  if (phase === "error") return "TNGO playback could not be loaded";
  if (phase === "locked") return "Join TNGO to keep watching";
  return "TNGO playback ready";
}
