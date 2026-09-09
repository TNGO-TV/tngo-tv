import type { Metadata } from "next";
import { requireCustomerUser } from "../../../customer-auth";
import { AcademyFooter } from "../../academy-components";
import { LearnerCourseExperience } from "./learner-course-experience";

type LearnerCoursePageProps = {
  params: Promise<{ courseId: string }>;
};

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Course learning | TNGO Academy",
  description: "Your protected TNGO Academy course lessons and progress.",
};

export default async function LearnerCoursePage({
  params,
}: LearnerCoursePageProps) {
  const { courseId } = await params;
  const returnTo = `/academy/learn/${encodeURIComponent(courseId)}`;
  const user = await requireCustomerUser(returnTo);

  return (
    <main className="academyPage academyLearnPage">
      <LearnerCourseExperience
        courseId={courseId}
        learnerName={user.displayName}
      />
      <AcademyFooter />
    </main>
  );
}
