import Link from "next/link";
import type { getPublicCreatorFilms } from "../../../lib/server/public-creator-film";
type Film=Awaited<ReturnType<typeof getPublicCreatorFilms>>[number];
function FilmCard({film}:{film:Film}) {
 return <article className="creatorFilmCard"><Link href={film.watchPagePath}><img src={film.artworkPath} alt="" /><h3>{film.title}</h3></Link>{film.description&&<p>{film.description}</p>}</article>;
}
export function CreatorFilms({films}:{films:Film[]}) {
 const long=films.filter(f=>!f.shortForm),flares=films.filter(f=>f.shortForm),series=[...new Set(long.map(f=>f.seriesTitle).filter(Boolean))];
 return <>
  <section className="creatorFilmLibrary" id="creator-films" aria-labelledby="creator-films-title"><h2 id="creator-films-title">Films &amp; series</h2>
   {!long.length&&<p>No films have been published on this channel yet.</p>}
   {long.some(f=>!f.seriesTitle)&&<div className="creatorFilmGrid">{long.filter(f=>!f.seriesTitle).map(f=><FilmCard key={f.id} film={f}/>)}</div>}
   {series.map(name=><section key={name} aria-label={name}><h3>{name}</h3><div className="creatorFilmGrid">{long.filter(f=>f.seriesTitle===name).map(f=><FilmCard key={f.id} film={f}/>)}</div></section>)}
  </section>
  <section className="creatorFilmLibrary" id="creator-flares" aria-labelledby="creator-flares-title"><h2 id="creator-flares-title">Flares</h2>
   {flares.length?<div className="creatorFilmGrid creatorFlaresGrid">{flares.map(f=><FilmCard key={f.id} film={f}/>)}</div>:<p>No Flares have been published on this channel yet.</p>}
  </section>
 </>;
}
