import Link from "next/link";
import { CreatorPlaceholderTiles } from "../creator-rows";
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
          {story ? <span className="creatorStoryBar" aria-hidden="true" /> : null}
          <img src={film.artworkPath} alt="" />
          <span className="creatorPlay"><PlayIcon /></span>
        </span>
        <h3><span className="creatorPlayLabel">Play</span> {film.title}</h3>
      </Link>
      {film.seriesTitle ? <p className="creatorSeries">{film.seriesTitle}</p> : null}
    </article>
  );
}

function RowLabel({ id, title }: { id: string; title: string }) {
  return (
    <div className="creatorRowLabel">
      <h2 className="creatorSrOnly" id={id}>{title}</h2>
    </div>
  );
}

export function CreatorFilms({ films }: { films: Film[] }) {
  const widescreen = films.filter((film) => !film.shortForm);
  const stories = films.filter((film) => film.shortForm);
  const upNext = widescreen.slice(1);
  return (
    <>
      <section className="creatorRow" id="creator-films" aria-labelledby="creator-films-title">
        <RowLabel id="creator-films-title" title="Films" />
        <div className="creatorRowBody">
          {widescreen.length > 0 ? (
            <div className="creatorFilmRow">
              {widescreen.map((film) => <FilmCard key={film.id} film={film} />)}
            </div>
          ) : <CreatorPlaceholderTiles kind="film" />}
          {upNext.length > 0 && (
            <aside className="creatorUpNext" aria-label="Up next">
              <h3>Up next</h3>
              <ol>
                {upNext.map((film) => (
                  <li key={film.id}>
                    <Link href={film.watchPagePath}>{film.title}</Link>
                  </li>
                ))}
              </ol>
            </aside>
          )}
        </div>
      </section>
      <section className="creatorRow creatorRow--panel" id="creator-stories" aria-labelledby="creator-stories-title">
        <RowLabel id="creator-stories-title" title="Stories" />
        <div className="creatorRowBody">
          {stories.length > 0 ? (
            <div className="creatorStoryRow">
              {stories.map((film) => <FilmCard key={film.id} film={film} story />)}
            </div>
          ) : <CreatorPlaceholderTiles kind="story" />}
        </div>
      </section>
    </>
  );
}
