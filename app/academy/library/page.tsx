import { LibraryFrame } from "./library-frame";
import "../_ui/tiles.css";
import Link from "next/link";
import { d1Certificates } from "../../../lib/server/academy-d1";
import type { Metadata } from "next";
import { getLearnerAcademyLibrary } from "../../../lib/server/academy-source";
import { requireCustomerUser } from "../../customer-auth";
import { CourseCard } from "../_ui/course-card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My learning | TNGO Academy" };
export default async function AcademyLibraryPage() {
  const user = await requireCustomerUser("/academy/library");
  const [courses, certificates] = await Promise.all([
    getLearnerAcademyLibrary(user.accountUserId, user.email),
    d1Certificates(user.accountUserId),
  ]);
  return (
    <>
      <LibraryFrame courses={courses} certificates={certificates} />
      {courses.length > 3 && (
        <section className="taSection" aria-labelledby="learning-courses">
          <h2 id="learning-courses">My courses</h2>
          <div
            className="acCourseRow"
            tabIndex={0}
            style={{ "--ac-cards": courses.length } as React.CSSProperties}
          >
            {courses.slice(3).map((course) => (
              <CourseCard
                key={course.enrollmentId}
                course={course}
                progress={course.progressPercent}
              />
            ))}
          </div>
        </section>
      )}
      {certificates.length > 3 && (
        <section className="taSection">
          <h2>Certificates</h2>
          <ul className="acCertificateList">
            {certificates.slice(3).map((certificate) => (
              <li key={certificate.id}>
                <div>
                  <h3>{certificate.title}</h3>
                  <time>{certificate.issuedAt.slice(0, 10)}</time>
                </div>
                <Link className="taBtn" href={`/academy/certificates/${certificate.id}`}>
                  Certificate
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
