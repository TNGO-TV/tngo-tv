import Link from "next/link";
import type { getPublicCreatorFilms } from "../../../lib/server/public-creator-film";

type Film = Awaited<ReturnType<typeof getPublicCreatorFilms>>[number];

function PlayIcon() {
  return (
    <svg className="creatorPlayIcon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

function FilmCard({ film, flare = false }: { film: Film; flare?: boolean }) {
  return (
    <article className={flare ? "creatorFilmCard creatorFilmCard--flare" : "creatorFilmCard"}>
      <Link href={film.watchPagePath}>
        <span className="creatorFilmArt">
          <img src={film.artworkPath} alt="" />
          <span className="creatorPlay"><PlayIcon /></span>
        </span>
        <h3><span className="creatorPlayLabel">Play</span> {film.title}</h3>
      </Link>
      {film.seriesTitle ? <p className="creatorSeries">{film.seriesTitle}</p> : null}
      {film.description ? <p>{film.description}</p> : null}
    </article>
  );
}

export function CreatorFilms({ films }: { films: Film[] }) {
  const long = films.filter((film) => !film.shortForm);
  const flares = films.filter((film) => film.shortForm);
  const featured = long[0];
  const upNext = long.slice(1);
  return (
    <>
      <section className="creatorFilmLibrary" id="creator-films" aria-labelledby="creator-films-title">
        <h2 id="creator-films-title">Films &amp; series</h2>
        {!long.length && <p>No films have been published on this channel yet.</p>}
        {featured ? (
          <div className="creatorFeaturedRow">
            <FilmCard film={featured} />
            {upNext.length > 0 ? (
              <aside className="creatorUpNext" aria-label="Up next">
                <h3>Up next</h3>
                <ol>
                  {upNext.map((film) => (
                    <li key={film.id}>
                      <Link href={film.watchPagePath}>
                        <PlayIcon />
                        <span>
                          <span className="creatorPlayLabel">Play</span>
                          {film.title}
                          {film.seriesTitle ? <small>{film.seriesTitle}</small> : null}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </aside>
            ) : null}
          </div>
        ) : null}
      </section>
      <section className="creatorFilmLibrary" id="creator-flares" aria-labelledby="creator-flares-title">
        <h2 id="creator-flares-title">Flares</h2>
        {flares.length ? (
          <div className="creatorFilmGrid creatorFlaresGrid">
            {flares.map((film) => <FilmCard key={film.id} film={film} flare />)}
          </div>
        ) : <p>No Flares have been published on this channel yet.</p>}
      </section>
    </>
  );
}
