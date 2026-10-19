import Link from "next/link";
import type { Metadata } from "next";
import { listPublishedAcademyCourses, type PublishedAcademyCourse } from "../../lib/server/academy-public";
import { academyChannels, academyChannelPath } from "../../lib/domain/academy-layout";
import { CourseFilmRow, Media, MediaRow, TeachBand } from "./_ui/media";

export const metadata: Metadata = { title: "Academy | TNGO TV", alternates: { canonical: "/academy" } };

export default async function AcademyHomePage() {
  const courses: PublishedAcademyCourse[] = await listPublishedAcademyCourses().catch(() => []);
  return (
    <main className="taPage" data-academy="home">
      <section className="taHero" aria-labelledby="academy-title">
        <Media />
        <div className="taHeroBar">
          <h1 id="academy-title">TNGO Academy</h1>
          <div className="taActions">
            <Link className="taBtn" href="#channels">Browse</Link>
            <Link className="taBtn isGhost" href="/academy/teach">Teach on TNGO</Link>
          </div>
        </div>
      </section>
      <section className="taSection" id="channels" aria-label="Channels">
        <div className="taRow isChannels">
          {academyChannels.map((channel) => (
            <Link key={channel.slug} className="taTile" href={academyChannelPath(channel.slug)}>
              <Media />
              <span className="taTitle">{channel.name}</span>
            </Link>
          ))}
        </div>
      </section>
      {academyChannels.map((channel) => (
        <section key={channel.slug} className="taSection" aria-labelledby={`row-${channel.slug}`}>
          <header className="taHead">
            <h2 id={`row-${channel.slug}`}><Link href={academyChannelPath(channel.slug)}>{channel.name}</Link></h2>
            <Link className="taMore" href={academyChannelPath(channel.slug)}>View all</Link>
          </header>
          <CourseFilmRow courses={courses.filter((course) => course.academyChannelSlug === channel.slug)} />
        </section>
      ))}
      <section className="taSection" aria-labelledby="academy-stories">
        <header className="taHead"><h2 id="academy-stories">Academy Stories</h2></header>
        <MediaRow kind="story" count={6} />
      </section>
      <section className="taSection" aria-labelledby="academy-flares">
        <header className="taHead"><h2 id="academy-flares">Academy Flares</h2></header>
        <MediaRow kind="flare" count={5} />
      </section>
      <TeachBand />
    </main>
  );
}
