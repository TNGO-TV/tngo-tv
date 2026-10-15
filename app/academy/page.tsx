import { AcademyDiscovery } from "./academy-discovery";
import { listPublishedElearningCourses } from "../../lib/server/academy-elearning";
import { listOpenAcademyOpportunities, listPublishedAcademyCourses } from "../../lib/server/academy-public";
import { AcademyFooter, AcademyInstructorCallout, OpportunitySection } from "./academy-components";

export default async function AcademyPage({searchParams}:{searchParams?:Promise<{subject?:string}>}) {
  const subject=(await searchParams)?.subject ?? "";
  let courses: Awaited<ReturnType<typeof listPublishedAcademyCourses>> = [];
  let opportunities: Awaited<ReturnType<typeof listOpenAcademyOpportunities>> = [];
  let elearningIds: string[] = [];
  let catalogueUnavailable = false;
  const [courseResult, opportunityResult, elearningResult] = await Promise.allSettled([
    listPublishedAcademyCourses(),
    listOpenAcademyOpportunities(),
    listPublishedElearningCourses(),
  ]);
  if (courseResult.status === "fulfilled") courses = courseResult.value;
  else catalogueUnavailable = true;
  if (opportunityResult.status === "fulfilled") opportunities = opportunityResult.value;
  if (elearningResult.status === "fulfilled") elearningIds = elearningResult.value.map((course) => course.id);

  return (
    <main className="academyPage academyMarketplace">
      <AcademyDiscovery key={subject} courses={courses} unavailable={catalogueUnavailable} initialSubject={subject} elearningIds={elearningIds} />

      <OpportunitySection opportunities={opportunities} />
      <AcademyInstructorCallout />
      <AcademyFooter />
    </main>
  );
}
