import { AcademyDiscovery } from "./academy-discovery";
import { listOpenAcademyOpportunities, listPublishedAcademyCourses } from "../../lib/server/academy-public";
import { AcademyFooter, AcademyInstructorCallout, OpportunitySection } from "./academy-components";

export default async function AcademyPage({searchParams}:{searchParams?:Promise<{subject?:string}>}) {
  const subject=(await searchParams)?.subject ?? "";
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
    <main className="academyPage academyMarketplace">
      <AcademyDiscovery key={subject} courses={courses} unavailable={catalogueUnavailable} initialSubject={subject} />

      <OpportunitySection opportunities={opportunities} />
      <AcademyInstructorCallout />
      <AcademyFooter />
    </main>
  );
}
