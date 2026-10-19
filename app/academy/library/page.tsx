import type { Metadata } from "next";
import Link from "next/link";
import { getLearnerAcademyLibrary, type LearnerAcademyCourse } from "../../../lib/server/academy-public";
import { requireCustomerUser } from "../../customer-auth";
import { EmptyTiles, Media } from "../_ui/media";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "My learning | TNGO Academy" };

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));

export default async function AcademyLibraryPage() {
  const user = await requireCustomerUser("/academy/library");
  const courses: LearnerAcademyCourse[] = await getLearnerAcademyLibrary(user.accountUserId, user.email).catch(() => []);
  return (
    <main className="taPage" data-academy="library">
      <header className="taHeroBar"><h1>My learning</h1><span className="taMeta">{user.displayName}</span></header>
      <section className="taSection" aria-label="My courses">
        <div className="taGrid">
          {courses.map((course) => {
            const progress = clamp(course.progressPercent);
            return (
              <Link key={course.enrollmentId} className="taTile" href={`/academy/learn/${encodeURIComponent(course.id)}`}>
                <Media src={course.coverUrl} />
                <span className="taProgress" role="progressbar" aria-label={course.title} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></span>
                <span className="taTitle">{course.title}</span>
                <span className="taMeta">{progress > 0 ? "Continue" : "Start"}</span>
              </Link>
            );
          })}
          <EmptyTiles count={4 - courses.length} />
        </div>
      </section>
    </main>
  );
}
