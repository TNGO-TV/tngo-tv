import { d1LearnerCourse } from "../../../../lib/server/academy-d1";
import { LessonPlayer } from "./lesson-player";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import { AcademyCoursePaywall } from "../../course-paywall";
import { requireCustomerUser } from "../../../customer-auth";

type LearnerCoursePageProps = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ lesson?: string }>;
};

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Course | TNGO Academy" };

export default async function LearnerCoursePage({ params, searchParams }: LearnerCoursePageProps) {
  const { courseId } = await params;
  const { lesson } = await searchParams;
  const returnTo = `/academy/learn/${encodeURIComponent(courseId)}${lesson ? `?lesson=${encodeURIComponent(lesson)}` : ""}`;
  const user = await requireCustomerUser(returnTo);

  const access = await getAcademyCourseAccess(courseId, user.accountUserId, user.email);
  if (!access) {
    const course = await getPublishedAcademyCourse(courseId, "id");
    if (!course) notFound();
    return (
      <main className="tv-surface" id="main-content" data-academy="locked">
        <section className="tv-container grid gap-8 py-10 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          {course.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={course.coverUrl}
              alt=""
              className="aspect-video w-full border border-tv-line object-cover"
            />
          ) : (
            <div className="tv-neutral-box aspect-video border border-tv-line" aria-hidden="true" />
          )}
          <div className="grid content-start gap-4">
            <p className="tv-mono text-[11px] font-semibold uppercase tracking-wider text-tv-lime">
              {course.academyChannelName}
            </p>
            <h1 className="m-0 text-3xl font-extrabold leading-tight">{course.title}</h1>
            <AcademyCoursePaywall course={course} signedIn />
          </div>
        </section>
      </main>
    );
  }

  const initial = await d1LearnerCourse(courseId, user.accountUserId);
  if (!initial) notFound();
  return <LessonPlayer initial={initial} initialLessonId={lesson} />;
}
