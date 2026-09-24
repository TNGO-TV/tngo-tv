import type { Metadata } from "next";
import Link from "next/link";
import { getLearnerAcademyLibrary } from "../../../lib/server/academy-public";
import { requireCustomerUser } from "../../customer-auth";
import { AcademyEmptyState, AcademyFooter, LearnerCourseGrid } from "../academy-components";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Library | TNGo Academy",
  description: "Your signed-in TNGo Academy courses and learning progress.",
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
        <div><p className="eyebrow red">LEARNER LIBRARY</p><h1>Your learning.<br /><em>One place.</em></h1><p>Courses and progress shown here belong to the signed-in account.</p></div>
        <div className="academySignedIn"><small>Signed in</small><b>{user.displayName}</b><span>{libraryUnavailable ? "Library status unavailable" : courses.length + " course" + (courses.length === 1 ? "" : "s")}</span></div>
      </section>
      <section className="academySection" aria-labelledby="learner-courses-heading">
        <div className="academySectionHead">
          <div><p className="eyebrow red">MY COURSES</p><h2 id="learner-courses-heading">Continue learning.</h2></div>
          <Link className="academyTextLink" href="/academy/firearms-101">Browse Firearms 101 <b>→</b></Link>
        </div>
        {libraryUnavailable ? (
          <AcademyEmptyState eyebrow="LIBRARY STATUS" title="Your library is temporarily unavailable." copy="Please return soon. Course access and progress are not shown unless the current account records can be verified." />
        ) : courses.length === 0 ? (
          <AcademyEmptyState eyebrow="YOUR LIBRARY" title="Your learning library is empty." copy="Courses associated with this account will appear here with their real access and progress status." action={{ href: "/academy/firearms-101", label: "Explore Firearms 101" }} />
        ) : <LearnerCourseGrid courses={courses} />}
      </section>
      <section className="academyLibraryStudio">
        <div><p className="eyebrow red">TEACHING ON TNGo?</p><h2>Course work lives in Course Studio.</h2></div>
        <Link href="/course-studio">Open Course Studio <b>↗</b></Link>
      </section>
      <AcademyFooter />
    </main>
  );
}
