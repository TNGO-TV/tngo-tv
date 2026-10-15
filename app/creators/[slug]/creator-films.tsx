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

function FilmCard({ film, story = false }: { film: Film; story?: boolean }) {
  return (
    <article className={story ? "creatorFilmCard creatorFilmCard--story" : "creatorFilmCard"}>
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
  const widescreen = films.filter((film) => !film.shortForm);
  const stories = films.filter((film) => film.shortForm);
  const featured = widescreen[0];
  const upNext = widescreen.slice(1);
  return (
    <>
      <section className="creatorFilmLibrary" id="creator-films" aria-labelledby="creator-films-title">
        <p className="eyebrow">Widescreen · 16:9</p>
        <h2 id="creator-films-title">Films &amp; series</h2>
        {!widescreen.length && <p>No films have been published on this channel yet.</p>}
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
      {stories.length > 0 && (
        <section className="creatorFilmLibrary" id="creator-stories" aria-labelledby="creator-stories-title">
          <p className="eyebrow">Vertical · 9:16</p>
          <h2 id="creator-stories-title">Stories</h2>
          <div className="creatorStoryRow">
            {stories.map((film) => <FilmCard key={film.id} film={film} story />)}
          </div>
        </section>
      )}
    </>
  );
}
