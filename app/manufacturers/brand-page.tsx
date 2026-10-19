/**
 * The public brand page, rebuilt to the brief: hero (an empty sized media area, the brand name and two
 * buttons), then Films 16:9, Stories 9:16 and Flares 4:5 rows of sized tiles. The site header and the
 * legal footer come from the layouts.
 *
 * Owner, 19 Oct 2026: brand pages show no photos or videos for now, so every media area is a plain
 * surface. No media is fetched and there are no posters, players, Photographs, descriptions or forms.
 */
export const BRAND_PAGE_ROWS = [
  { kind: "films", title: "Films", tiles: 4 },
  { kind: "stories", title: "Stories", tiles: 6 },
  { kind: "flares", title: "Flares", tiles: 5 },
] as const;

export type BrandPageChannel = { slug: string; name: string; shopUrl: string };

export function BrandPage({ slug, name, shopUrl }: BrandPageChannel) {
  return (
    <main className="officialChannelPage brandPage">
      <section className="brandChannelMasthead" aria-labelledby="brand-channel-title">
        <div className="brandChannelArtwork" data-empty="true" aria-hidden="true" />
        <div className="brandChannelIdentity">
          <div className="brandChannelLogo brandChannelLogo--empty" aria-hidden="true" />
          <div className="brandChannelName"><h1 className="brandChannelTitle" id="brand-channel-title">{name}</h1></div>
        </div>
        <nav className="brandChannelActions" aria-label={name}>
          <a href={`#${slug}-films`}>Watch Videos</a>
          <a href={shopUrl} target="_blank" rel="noopener noreferrer">Shop Now <span aria-hidden="true">↗</span></a>
        </nav>
      </section>
      <div className="brandPageRows">
        {BRAND_PAGE_ROWS.map((row) => (
          <section className={`brandRow brandRow--${row.kind}`} id={`${slug}-${row.kind}`} aria-labelledby={`${slug}-${row.kind}-heading`} key={row.kind}>
            <header className="brandRowHead"><h2 id={`${slug}-${row.kind}-heading`}>{row.title}</h2></header>
            <div className="brandRowTrack">
              {Array.from({ length: row.tiles }, (_, index) => (
                <div className="brandRowTile brandRowTile--placeholder" aria-hidden="true" key={index}><div className="brandRowMedia" /></div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
