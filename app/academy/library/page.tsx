import type { Metadata } from "next";
import Link from "next/link";
import { d1Certificates } from "../../../lib/server/academy-d1";
import { getLearnerAcademyLibrary } from "../../../lib/server/academy-source";
import { requireCustomerUser } from "../../customer-auth";
import { CourseGrid } from "../_ui/course-card";
import { PageHead } from "../../ui/page-head";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My learning | TNGO Academy" };

/** The member's enrolled courses with progress, and the certificates they have earned. */
export default async function AcademyLibraryPage() {
  const user = await requireCustomerUser("/academy/library");
  const [courses, certificates] = await Promise.all([
    getLearnerAcademyLibrary(user.accountUserId, user.email),
    d1Certificates(user.accountUserId),
  ]);
  const progress = new Map(courses.map((course) => [course.id, course.progressPercent]));
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        crumbs={[{ label: "Academy", href: "/academy" }, { label: "My learning" }]}
        eyebrow="Academy"
        title="My learning"
        lede="The courses you have joined, where you left off, and the certificates you have earned."
      />
      <section className="tv-section" aria-labelledby="learning-courses">
        <div className="tv-container">
          <h2 id="learning-courses" className="tv-h2">
            My courses
          </h2>
          <div className="mt-6">
            <CourseGrid
              courses={courses}
              progress={(course) => progress.get(course.id) ?? 0}
              empty={
                <>
                  You have not joined a course yet.{" "}
                  <Link href="/academy" className="text-tv-lime">
                    Browse the Academy
                  </Link>
                </>
              }
            />
          </div>
        </div>
      </section>
      <section className="tv-section" aria-labelledby="learning-certificates">
        <div className="tv-container">
          <h2 id="learning-certificates" className="tv-h2">
            Certificates
          </h2>
          {certificates.length ? (
            <ul className="mt-6 grid gap-3">
              {certificates.map((certificate) => (
                <li
                  key={certificate.id}
                  className="tv-panel flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <h3 className="text-base font-bold text-white">{certificate.title}</h3>
                    <time className="tv-mono text-xs text-tv-muted" dateTime={certificate.issuedAt}>
                      Issued {certificate.issuedAt.slice(0, 10)}
                    </time>
                  </div>
                  <Link
                    className="tv-btn-ghost"
                    href={`/academy/certificates/${encodeURIComponent(certificate.id)}`}
                    aria-label={`Certificate for ${certificate.title}`}
                  >
                    View certificate
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tv-empty mt-6">Finish a course to earn its certificate.</p>
          )}
        </div>
      </section>
    </main>
  );
}
