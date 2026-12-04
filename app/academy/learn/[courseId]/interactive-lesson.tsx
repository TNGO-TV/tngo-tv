"use client";
import { useState } from "react";
import { CourseVideo } from "../../course-video";
export type LessonInteraction = {
  id: string;
  kind: string;
  startMs: number;
  endMs: number;
  payload: Record<string, unknown>;
};
export function InteractiveLesson({
  courseId,
  lessonId,
  title,
  base,
  interactions,
  seekTo,
  onTimeChange,
  onSeek,
  chapters,
  frame,
}: {
  courseId: string;
  lessonId: string;
  title: string;
  base: string;
  interactions: LessonInteraction[];
  seekTo?: number;
  onTimeChange: (value: number) => void;
  onSeek: (value: number) => void;
  chapters: Array<{ title: string; seconds: number }>;
  /** Draw the approved frame's player controls (see CourseVideo `frame`). */
  frame?: { notes: number[] };
}) {
  const [seconds, setSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playRequest, setPlayRequest] = useState(0);
  const [incorrect, setIncorrect] = useState<string | null>(null);

  const [dismissed, setDismissed] = useState<string[]>([]);
  const [resume, setResume] = useState(0);
  const [detail, setDetail] = useState<string | null>(null);
  const active = interactions.filter(
    (item) => seconds * 1000 >= item.startMs && seconds * 1000 <= item.endMs,
  );
  const checkpoint = active.find(
    (item) => ["checkpoint", "pause"].includes(item.kind) && !dismissed.includes(item.id),
  );
  const complete = (id: string) => {
    setDismissed([...dismissed, id]);
    setResume((value) => value + 1);
  };
  return (
    <div className="acInteractiveVideo" data-frame-player={frame ? "true" : undefined}>
      <CourseVideo
        title={title}
        endpoint={`/api/academy/learner/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/playback`}
        resumeEndpoint={`/api/academy/learner/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/resume`}
        captionsEndpoint={`${base}/captions?format=vtt`}
        viewEndpoint={`${base}/view`}
        seekTo={seekTo}
        pauseRequested={Boolean(checkpoint)}
        resumeRequest={resume}
        chapters={chapters}
        frame={frame}
        onPlaybackChange={(value) => {
          setPlaying(value);
          if (value) setPlayRequest((request) => request + 1);
        }}
        onTimeChange={(value) => {
          setSeconds(value);
          onTimeChange(value);
        }}
      />
      {active
        .filter((item) => item.kind === "hotspot" && typeof item.payload.title === "string")
        .map((item) => (
          <button
            key={item.id}
            className="acHotspot"
            style={{
              left: `${Math.max(0, Math.min(90, Number(item.payload.x) || 0))}%`,
              top: `${Math.max(0, Math.min(80, Number(item.payload.y) || 0))}%`,
            }}
            onClick={() => {
              if (typeof item.payload.timeMs === "number" && item.payload.timeMs >= 0)
                onSeek(item.payload.timeMs / 1000);
              else if (typeof item.payload.detail === "string") setDetail(item.payload.detail);
              else if (typeof item.payload.href === "string") {
                try {
                  const url = new URL(item.payload.href, window.location.origin);
                  if (
                    !url.username &&
                    !url.password &&
                    (url.protocol === "https:" || url.origin === window.location.origin)
                  )
                    window.location.assign(url.href);
                } catch {
                  /* Invalid author URLs never navigate. */
                }
              }
            }}
          >
            {String(item.payload.title)}
          </button>
        ))}
      {active
        .filter((item) => item.kind === "pip")
        .map((item) => (
          <aside className="acSecondVideo" key={item.id}>
            <CourseVideo
              title={typeof item.payload.title === "string" ? item.payload.title : title}
              endpoint={`${base}/interaction/${encodeURIComponent(item.id)}`}
              autoPlay={playing}
              muted
              seekTo={Math.max(0, seconds - item.startMs / 1000)}
              pauseRequested={!playing || Boolean(checkpoint)}
              resumeRequest={playRequest}
            />
          </aside>
        ))}
      {checkpoint && (
        <section className="acCheckpoint" role="group" aria-label="Checkpoint">
          {typeof checkpoint.payload.question === "string" && (
            <h2>{checkpoint.payload.question}</h2>
          )}
          {Array.isArray(checkpoint.payload.answers) &&
            checkpoint.payload.answers.map((answer, index) =>
              typeof answer === "string" ? (
                <button
                  key={index}
                  onClick={() => {
                    if (index === checkpoint.payload.correctIndex) {
                      setIncorrect(null);
                      complete(checkpoint.id);
                    } else setIncorrect(checkpoint.id);
                  }}
                >
                  {answer}
                </button>
              ) : null,
            )}
          {incorrect === checkpoint.id && <p role="status">Try again</p>}
          {checkpoint.kind === "pause" && (
            <button onClick={() => complete(checkpoint.id)}>Continue</button>
          )}
        </section>
      )}
      {detail && (
        <section className="acCheckpoint" role="dialog" aria-label="Detail">
          <p>{detail}</p>
          <button onClick={() => setDetail(null)}>Close</button>
        </section>
      )}
    </div>
  );
}
