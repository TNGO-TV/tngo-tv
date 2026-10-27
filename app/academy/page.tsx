import type { Metadata } from "next";
import { listPublishedAcademyCourses } from "../../lib/server/academy-source";
import { AcademyCatalogue } from "./_ui/catalogue";
import { TeachBand } from "./_ui/media";

export const metadata: Metadata = { title: "Academy | TNGO TV", alternates: { canonical: "/academy" } };
export default async function AcademyHomePage() {
  const courses = await listPublishedAcademyCourses();
  return <main className="taPage acLight" data-academy="home"><h1>Academy</h1><AcademyCatalogue courses={courses} /><TeachBand /></main>;
}
