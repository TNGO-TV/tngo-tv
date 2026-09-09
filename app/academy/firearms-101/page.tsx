import { PlannedCourses } from "../planned-courses";
import type { Metadata } from "next";
import Link from "next/link";
import { listOpenAcademyOpportunities, listPublishedAcademyCourses } from "../../../lib/server/academy-public";
import { AcademyFooter, AcademyInstructorCallout, CourseGrid, OpportunitySection } from "../academy-components";

const FIREARMS_101_SLUG = "firearms-101";

export const metadata: Metadata = {
  title: "Firearms 101 | TNGO Academy",
  description: "A permanent safety, maintenance and responsible-familiarisation library.",
};

export default async function Firearms101Page() {
  let courses: Awaited<ReturnType<typeof listPublishedAcademyCourses>> = [];
  let opportunities: Awaited<ReturnType<typeof listOpenAcademyOpportunities>> = [];
  let catalogueUnavailable = false;
  const [courseResult, opportunityResult] = await Promise.allSettled([
    listPublishedAcademyCourses(FIREARMS_101_SLUG),
    listOpenAcademyOpportunities(FIREARMS_101_SLUG),
  ]);
  if (courseResult.status === "fulfilled") courses = courseResult.value;
  else catalogueUnavailable = true;
  if (opportunityResult.status === "fulfilled") opportunities = opportunityResult.value;

  return (
    <main className="academyPage">
      <section className="academyChannelHero">
        <div className="academyBreadcrumbs"><Link href="/academy">Academy</Link><span>→</span><b>Firearms 101</b></div>
        <div className="academyChannelHeroGrid">
          <div><p className="eyebrow red">ACADEMY · FIRST SUBCHANNEL</p><h1>Firearms<br /><em>101.</em></h1></div>
          <div className="academyChannelIntro">
            <p>A permanent safety, maintenance and responsible-familiarisation library.</p>
            <div className="academyScopeList" aria-label="Firearms 101 subject scope">
              <span>Safe handling</span><span>Familiarisation</span><span>Storage</span><span>Cleaning</span><span>Maintenance</span>
            </div>
            <Link href="/academy/library">Open my library <b>→</b></Link>
          </div>
        </div>
      </section>

      <PlannedCourses firearmsOnly />

      <section className="academySection" aria-labelledby="firearms-101-courses-heading">
        <div className="academySectionHead">
          <div><p className="eyebrow red">COURSE CATALOGUE</p><h2 id="firearms-101-courses-heading">Published in Firearms 101.</h2></div>
          {!catalogueUnavailable && <p>{courses.length} published course{courses.length === 1 ? "" : "s"}</p>}
        </div>
        <CourseGrid courses={courses} unavailable={catalogueUnavailable} emptyTitle="No Firearms 101 courses are published yet." emptyCopy="Approved courses will appear here automatically. No placeholder curriculum is being presented as released learning." />
      </section>

      <OpportunitySection opportunities={opportunities} />
      <AcademyInstructorCallout />
      <AcademyFooter />
    </main>
  );
}
