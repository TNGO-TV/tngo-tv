import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublishedInstructorProfile } from "../../../lib/server/instructor-public-profiles";
import { CourseGrid } from "../../academy/_ui/course-card";
import { PageHead } from "../../ui/page-head";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await getPublishedInstructorProfile((await params).slug);
  return profile
    ? {
        title: `${profile.displayName} | Instructor | TNGO Academy`,
        alternates: { canonical: profile.profilePath },
      }
    : {};
}

/** A published instructor: name, headline, booking and their published courses. */
export default async function InstructorPage({ params }: Props) {
  const profile = await getPublishedInstructorProfile((await params).slug);
  if (!profile) notFound();
  return (
    <main id="main-content" className="tv-surface">
      <PageHead
        crumbs={[{ label: "Academy", href: "/academy" }, { label: profile.displayName }]}
        eyebrow="Instructor"
        title={profile.displayName}
        lede={profile.headline || undefined}
      >
        <div className="tv-actions mt-6">
          <Link
            className="tv-btn-lime"
            href={`/instructors/book?instructor=${encodeURIComponent(profile.slug)}`}
          >
            Book {profile.displayName}
          </Link>
        </div>
      </PageHead>
      <section className="tv-section" aria-labelledby="instructor-courses">
        <div className="tv-container">
          <h2 id="instructor-courses" className="tv-h2">
            Courses
          </h2>
          <div className="mt-6">
            <CourseGrid
              courses={profile.courses}
              empty={`${profile.displayName} has no published courses yet.`}
            />
          </div>
        </div>
      </section>
    </main>
  );
}
