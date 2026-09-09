import { PlannedCourses } from "./planned-courses";
import Link from "next/link";
import { listOpenAcademyOpportunities, listPublishedAcademyCourses } from "../../lib/server/academy-public";
import { AcademyFooter, AcademyInstructorCallout, CourseGrid, OpportunitySection } from "./academy-components";

export default async function AcademyPage() {
  let courses: Awaited<ReturnType<typeof listPublishedAcademyCourses>> = [];
  let opportunities: Awaited<ReturnType<typeof listOpenAcademyOpportunities>> = [];
  let catalogueUnavailable = false;
  const [courseResult, opportunityResult] = await Promise.allSettled([
    listPublishedAcademyCourses(),
    listOpenAcademyOpportunities(),
  ]);
  if (courseResult.status === "fulfilled") courses = courseResult.value;
  else catalogueUnavailable = true;
  if (opportunityResult.status === "fulfilled") opportunities = opportunityResult.value;

  return (
    <main className="academyPage">
      <section className="academyHero">
        <div className="academyHeroCopy">
          <p className="academySignal"><span /> TNGO ACADEMY · RESPONSIBLE OWNER EDUCATION</p>
          <p className="eyebrow">LEARN · UNDERSTAND · PRACTISE RESPONSIBLY</p>
          <h1>Knowledge<br /><em>travels with you.</em></h1>
          <p className="academyHeroLead">TNGO’s parent learning channel for responsible firearms knowledge and owner education.</p>
          <div className="academyHeroActions">
            <Link className="primary" href="/academy/firearms-101">Explore Firearms 101</Link>
            <Link className="ghost" href="/academy/library">My library</Link>
          </div>
        </div>
        <aside className="academyHeroPanel" aria-label="Academy publishing standard">
          <span>ACADEMY STANDARD</span><strong>Published learning only.</strong>
          <p>Course information appears here only when its current Academy publishing record is available.</p>
          <div><i /> Clear access status</div><div><i /> Real lesson outlines</div><div><i /> Visible instructor attribution</div>
        </aside>
        <div className="academyHeroFoot"><span>Responsible knowledge.</span><span>First-party learning.</span><span>Built for shooters.</span></div>
      </section>

      <section className="academySection" aria-labelledby="academy-subchannels-heading">
        <div className="academySectionHead">
          <div><p className="eyebrow red">ACADEMY CHANNELS</p><h2 id="academy-subchannels-heading">Start with the foundation.</h2></div>
          <p>Firearms 101 is the first Academy subchannel. Future channels will appear only when they are ready.</p>
        </div>
        <Link className="academySubchannelCard" href="/academy/firearms-101">
          <span className="academySubchannelNumber">01</span>
          <div><small>FIRST SUBCHANNEL</small><h3>Firearms 101</h3><p>A permanent safety, maintenance and responsible-familiarisation library.</p></div>
          <b>Explore <i>→</i></b>
        </Link>
      </section>

      <PlannedCourses />

      <section className="academySection isSage" aria-labelledby="academy-courses-heading">
        <div className="academySectionHead">
          <div><p className="eyebrow red">PUBLISHED COURSES</p><h2 id="academy-courses-heading">Learn at your pace.</h2></div>
          <p>Every card below comes from the live Academy catalogue.</p>
        </div>
        <CourseGrid courses={courses} unavailable={catalogueUnavailable} emptyTitle="Courses are being prepared." emptyCopy="The Academy catalogue will list courses here after their publishing records are approved." />
      </section>

      <OpportunitySection opportunities={opportunities} />
      <AcademyInstructorCallout />
      <AcademyFooter />
    </main>
  );
}
