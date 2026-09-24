import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import { AcademyCoursePaywall } from "../../course-paywall";
import { requireCustomerUser } from "../../../customer-auth";
import { AcademyFooter } from "../../academy-components";
import { LearnerCourseExperience } from "./learner-course-experience";

type LearnerCoursePageProps = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ lesson?: string }>;
};

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Course learning | TNGo Academy",
  description: "Your protected TNGo Academy course lessons and progress.",
};

export default async function LearnerCoursePage({
  params,
  searchParams,
}: LearnerCoursePageProps) {
  const { courseId } = await params;
  const { lesson } = await searchParams;
  const returnTo = `/academy/learn/${encodeURIComponent(courseId)}`;
  const user = await requireCustomerUser(returnTo);

  const access = await getAcademyCourseAccess(courseId, user.accountUserId, user.email);
  if (!access) {
    const course = await getPublishedAcademyCourse(courseId, "id");
    if (!course) notFound();
    return <main className="academyPage academyLearnPage">
      <div className="academyLockedClass"><p className="eyebrow red">TNGo ACADEMY</p><h1>{course.title}</h1>
        <AcademyCoursePaywall course={course} signedIn />
      </div><AcademyFooter />
    </main>;
  }

  return (
    <main className="academyPage academyLearnPage">
      <LearnerCourseExperience
        courseId={courseId}
        initialLessonId={lesson}
        learnerName={user.displayName}
      />
      <AcademyFooter />
    </main>
  );
}
