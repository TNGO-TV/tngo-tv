import Link from "next/link";
import type { Metadata } from "next";
import { academyChannels, academyChannelPath } from "../../lib/domain/academy-layout";
import { AcademyReviewHero, CoursePlaceholder } from "./_ui/review-layout";
import { Media } from "./_ui/media";

export const metadata: Metadata = { title: "Academy | TNGO TV", alternates: { canonical: "/academy" } };

export default function AcademyHomePage() {
  return (
    <main className="taPage taReviewPage" data-academy="home">
      <AcademyReviewHero title="TNGO Academy" home />
      <section className="taSection" id="channels" aria-labelledby="academy-channels">
        <header className="taHead"><h2 id="academy-channels">Channels</h2></header>
        <div className="taRow isChannels" tabIndex={0} aria-label="Academy channels">
          {academyChannels.map((channel) => (
            <Link key={channel.slug} className="taTile" href={academyChannelPath(channel.slug)}>
              <Media /><span className="taTitle">{channel.name}</span>
            </Link>
          ))}
        </div>
      </section>
      <section className="taSection" aria-labelledby="academy-courses">
        <header className="taHead"><h2 id="academy-courses">Courses</h2></header>
        <CoursePlaceholder />
      </section>
    </main>
  );
}
