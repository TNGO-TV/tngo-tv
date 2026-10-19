import type { Metadata } from "next";
import Link from "next/link";
import { getLearnerAcademyLibrary } from "../../../lib/server/academy-public";
import { requireCustomerUser } from "../../customer-auth";
import { AcademyEmptyState, AcademyFooter, LearnerCourseGrid } from "../academy-components";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Library | TNGO Academy",
  description: "Your signed-in TNGO Academy courses and learning progress.",
};

export default async function AcademyLibraryPage() {
  const user = await requireCustomerUser("/academy/library");
  let courses: Awaited<ReturnType<typeof getLearnerAcademyLibrary>> = [];
  let libraryUnavailable = false;
  try {
    courses = await getLearnerAcademyLibrary(user.accountUserId, user.email);
  } catch {
    libraryUnavailable = true;
  }

  return (
    <main className="academyPage">
      <section className="academyLibraryHero">
        <div><p className="eyebrow red">LEARNER LIBRARY</p><h1>Your learning.<br /><em>One place.</em></h1></div>
        <div className="academySignedIn"><small>Signed in</small><b>{user.displayName}</b><span>{libraryUnavailable ? "Library status unavailable" : courses.length + " course" + (courses.length === 1 ? "" : "s")}</span></div>
      </section>
      <section className="academySection" aria-labelledby="learner-courses-heading">
        <div className="academySectionHead">
          <div><p className="eyebrow red">MY COURSES</p><h2 id="learner-courses-heading">Continue learning.</h2></div>
          <Link className="academyTextLink" href="/academy/firearms-101">Browse Firearms 101 <b>→</b></Link>
        </div>
        {libraryUnavailable ? (
          <AcademyEmptyState title="Your library is temporarily unavailable." />
        ) : courses.length === 0 ? (
          <AcademyEmptyState title="Your learning library is empty." action={{ href: "/academy/firearms-101", label: "Explore Firearms 101" }} />
        ) : <LearnerCourseGrid courses={courses} />}
      </section>
      <section className="academyLibraryStudio">
        <div><h2 className="eyebrow red">TEACHING ON TNGO?</h2></div>
        <Link href="/course-studio">Open Course Studio <b>↗</b></Link>
      </section>
      <AcademyFooter />
    </main>
  );
}
