"use client";
import { OutboundLink } from "../../../../../outbound-link";
import { useEffect, useState } from "react";
import { LessonDocument, LessonImage } from "../../../../learn/[courseId]/lesson-document";
import { LessonQuiz, type LessonContent } from "../../../../learn/[courseId]/lesson-player";
export function PreviewContent({
  courseId,
  lessonId,
  lessonType,
  title,
}: {
  courseId: string;
  lessonId: string;
  lessonType: string;
  title: string;
}) {
  const [content, setContent] = useState<LessonContent | null>(null);
  const [error, setError] = useState("");
  const base = `/api/academy/courses/${encodeURIComponent(courseId)}/preview/${encodeURIComponent(lessonId)}`;
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${base}/content`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Lesson unavailable");
        const data = (await response.json()) as LessonContent;
        if (!controller.signal.aborted) setContent(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Lesson unavailable");
      });
    return () => controller.abort();
  }, [base]);
  return (
    <section className="acLessonMain">
      {["document", "slides"].includes(lessonType) && (
        <LessonDocument source={`${base}/file`} title={title} slides={lessonType === "slides"} />
      )}
      {lessonType === "infographic" && <LessonImage source={`${base}/file`} title={title} />}
      {lessonType === "download" && content && (
        <a href={base + "/file"} download>
          {title}
        </a>
      )}
      {lessonType === "quiz" && content && (
        <LessonQuiz
          assessment={content.assessment}
          endpoint={`${base}/content`}
          preview
          onPassed={() => {}}
        />
      )}
      {lessonType === "article" && content?.article && (
        <p className="acArticle">{content.article}</p>
      )}
      {content?.resources.length ? (
        <section>
          <h2>Resources</h2>
          {content.resources.map((resource) => (
            <p key={resource.id}>
              <OutboundLink section="academy" href={resource.href} target="_blank">
                {resource.name}
              </OutboundLink>
            </p>
          ))}
        </section>
      ) : null}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
