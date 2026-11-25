import { d1LearnerCourse } from "../../../../lib/server/academy-d1";
import { LessonPlayer } from "./lesson-player";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import { AcademyCoursePaywall } from "../../course-paywall";
import { requireCustomerUser } from "../../../customer-auth";
import { Media } from "../../_ui/media";
import type { RouteLayouts } from "../../../figma-layouts/figma-layout-view";
import { learnerState, type LearnerState } from "./learner-frames";

// The approved frame for the lesson's opening state is rendered on the server; the player
// loads the other state frames as the lesson enters them.
const stateFrames: Record<LearnerState, () => Promise<{ default: unknown }>> = {
  video: () => import("../../../figma-layouts/data/academy--learn--_courseId.json"),
  slides: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-slides.json"),
  quiz: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-quiz.json"),
  quizPassed: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-quizPassed.json"),
  quizFailed: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-quizFailed.json"),
  resultSaveRetry: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-resultSaveRetry.json"),
  slidesComplete: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-slidesComplete.json"),
};


type LearnerCoursePageProps = {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ lesson?: string }>;
};

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Course | TNGO Academy" };

export default async function LearnerCoursePage({
  params,
  searchParams,
}: LearnerCoursePageProps) {
  const { courseId } = await params;
  const { lesson } = await searchParams;
  const returnTo = `/academy/learn/${encodeURIComponent(courseId)}${lesson ? `?lesson=${encodeURIComponent(lesson)}` : ""}`;
  const user = await requireCustomerUser(returnTo);

  const access = await getAcademyCourseAccess(courseId, user.accountUserId, user.email);
  if (!access) {
    const course = await getPublishedAcademyCourse(courseId, "id");
    if (!course) notFound();
    return (
      <main className="taPage" data-academy="locked">
        <section className="taCourseHero">
          <Media src={course.coverUrl} />
          <div className="taCourseSide"><h1>{course.title}</h1><AcademyCoursePaywall course={course} signedIn /></div>
        </section>
      </main>
    );
  }

  const initial = await d1LearnerCourse(courseId, user.accountUserId);
  if (!initial) notFound();
  const lessons = initial.course.modules.flatMap((module) => module.lessons);
  const opening = lessons.find((item) => item.id === lesson) ?? lessons.find((item) => item.progress.status !== "completed") ?? lessons[0];
  const initialState = opening ? learnerState({ lessonType: opening.lessonType, h5p: opening.h5p, completed: opening.progress.status === "completed" }, { save: "idle", result: null, lastSlide: false }) : "video";
  const initialFrames = (await stateFrames[initialState]()).default as RouteLayouts;
  return <LessonPlayer initial={initial} initialLessonId={lesson} initialFrames={initialFrames} initialState={initialState} />;
}
