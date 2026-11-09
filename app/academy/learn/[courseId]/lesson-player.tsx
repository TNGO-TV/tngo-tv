"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { InteractiveLesson } from "./interactive-lesson";
import { LessonDocument, LessonImage } from "./lesson-document";
import { LessonQuiz } from "./lesson-quiz";
import type { QuizDefinition } from "../../../../lib/domain/academy-assessment";
export { LessonQuiz } from "./lesson-quiz";
import type { d1LearnerCourse } from "../../../../lib/server/academy-d1";

type Course = NonNullable<Awaited<ReturnType<typeof d1LearnerCourse>>>;
export type LessonContent = { h5p?: boolean; h5pPublicationId?: string | null; assessment: QuizDefinition | null; resources: Array<{ id: string | number; name: string; href: string }>; questions: Array<{ id: number; title: string; answers: Array<{ id: number; title: string }> }>; article: string | null; interactions: Array<{ id: string; kind: string; startMs: number; endMs: number; payload: Record<string, unknown> }> };
type Note = { id: string; kind: "note" | "bookmark"; timestampMs: number; body: string; version: number };
const timeLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
async function read<T>(url: string, body?: object): Promise<T> {
  const response = await fetch(url, { method: body ? "POST" : "GET", cache: "no-store", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "Lesson unavailable");
  return result;
}

export function LessonPlayer({ initial, initialLessonId }: { initial: Course; initialLessonId?: string }) {
  const [course, setCourse] = useState(initial);
  const lessons = course.course.modules.flatMap((module) => module.lessons);
  const [selected, setSelected] = useState(initialLessonId || lessons.find((lesson) => lesson.progress.status !== "completed")?.id || lessons[0]?.id);
  const lesson = lessons.find((item) => item.id === selected) || lessons[0];
  const [tab, setTab] = useState("Overview");
  const [content, setContent] = useState<LessonContent | null>(null);
  const [forum, setForum] = useState<{ available: boolean; posts: Array<{ id: number; title: string; text: string }> } | null>(null);
  const [question, setQuestion] = useState("");
  const [questionSent, setQuestionSent] = useState(false);
  const [cues, setCues] = useState<Array<{ start: number; end: number; text: string }>>([]);
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [seek, setSeek] = useState<number | undefined>();
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const h5pFrame = useRef<HTMLIFrameElement>(null);
  const [h5pHeight, setH5pHeight] = useState(680);
  const base = `/api/academy/learner/courses/${encodeURIComponent(course.course.id)}/lessons/${encodeURIComponent(lesson?.id ?? "")}`;
  useEffect(() => {
    let active = true;
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== h5pFrame.current?.contentWindow) return;
      if (event.data?.type === 'tngo-lesson-player-size') {
        const value = event.data.height;
        if (typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 20000) setH5pHeight(value);
        return;
      }
      if (event.data?.type !== 'tngo-lesson-result') return;
      // The frame's message is a notification, never completion authority.
      void read<Course>(`/api/academy/learner/courses/${encodeURIComponent(course.course.id)}`).then(value => { if (active) setCourse(value); })
        .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Progress unavailable'); });
    };
    window.addEventListener('message', receive);
    return () => { active = false; window.removeEventListener('message', receive); };
  }, [course.course.id]);
  useEffect(() => {
    let active = true;
    void Promise.all([read<LessonContent>(`${base}/content`), read<{ notes: Note[] }>(`${base}/notes`)]).then(([details, annotations]) => {
      if (active) { setContent(details); setNotes(annotations.notes); setError(""); }
    }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Lesson unavailable"); });
    return () => { active = false; };
  }, [base]);
  useEffect(() => {
    let active = true;
    if (lesson?.lessonType === "video") void read<{ cues: Array<{ start: number; end: number; text: string }> }>(`${base}/captions`).then((result) => { if (active) setCues(result.cues); }).catch(() => { if (active) setCues([]); });
    return () => { active = false; };
  }, [base, lesson?.lessonType]);
  useEffect(() => { let active = true; void read<NonNullable<typeof forum>>(`${base}/forum`).then((value) => { if (active) setForum(value); }).catch(() => { if (active) setForum(null); }); return () => { active = false; }; }, [base]);
  const ask = async () => {
    setWorking(true); setError("");
    try { const result = await read<NonNullable<typeof forum>>(`${base}/forum`, { question, timestampMs: Math.round(seconds * 1000) }); setForum(result); setQuestion(""); setQuestionSent(true); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Question unavailable"); }
    finally { setWorking(false); }
  };
  const select = (id: string) => { setSelected(id); setContent(null); setCues([]); setForum(null); setQuestionSent(false); setNotes([]); setSeconds(0); setSeek(undefined); setText(""); setTab("Overview"); };
  const save = async (kind: "note" | "bookmark") => {
    setWorking(true); setError("");
    try { const result = await read<{ notes: Note[] }>(`${base}/notes`, { id: crypto.randomUUID(), kind, timestampMs: Math.round(seconds * 1000), body: kind === "note" ? text : "", version: 0 }); setNotes(result.notes); if (kind === "note") setText(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Save failed"); }
    finally { setWorking(false); }
  };
  const refresh = async () => setCourse(await read<Course>(`/api/academy/learner/courses/${encodeURIComponent(course.course.id)}`));
  const complete = async () => {
    setWorking(true); setError("");
    try { await read(`/api/academy/learner/courses/${encodeURIComponent(course.course.id)}/progress`, { lessonId: lesson.id }); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Save failed"); }
    finally { setWorking(false); }
  };
  if (!lesson) return null;
  const next = lessons[lessons.findIndex((item) => item.id === lesson.id) + 1];
  const tabs = ["Overview", "My notes", ...(cues.length ? ["Transcript"] : []), ...(forum?.available ? ["Q&A"] : []), ...(content?.resources.length ? ["Resources"] : [])];
  const chapters = content?.interactions.filter((item) => item.kind === "chapter" && typeof item.payload.title === "string").map((item) => ({ title: String(item.payload.title), seconds: item.startMs / 1000 })) ?? [];
  return <div className="acLesson">
    <header className="acLessonHeader"><Link href={`/academy/courses/${encodeURIComponent(course.course.slug)}`}>{course.course.title}</Link><progress aria-label="Course progress" max={100} value={course.enrollment.progressPercent} />{next && <button onClick={() => select(next.id)}>Next lesson</button>}</header>
    {course.enrollment.status==="completed"&&<CompletedCourseReview courseId={course.course.id}/>}
    <div className="acLessonGrid"><article className="acLessonMain">
      {!lesson.h5p && lesson.lessonType === "video" && <InteractiveLesson key={lesson.id} title={lesson.title} courseId={course.course.id} lessonId={lesson.id} base={base} interactions={content?.interactions ?? []} onTimeChange={setSeconds} onSeek={setSeek} seekTo={seek} chapters={chapters} />}
      {!lesson.h5p && ["document", "slides"].includes(lesson.lessonType) && <LessonDocument key={lesson.id} source={`${base}/file`} title={lesson.title} slides={lesson.lessonType === "slides"} />}
      {lesson.lessonType === "infographic" && <LessonImage key={lesson.id} source={`${base}/file`} title={lesson.title} />}
      {lesson.lessonType === "article" && content?.article && <p className="acArticle">{content.article}</p>}
      {!lesson.h5p && lesson.lessonType === "quiz" && content && <LessonQuiz key={lesson.id} assessment={content.assessment} endpoint={`${base}/content`} onPassed={() => void refresh()} />}
      {lesson.h5p && <iframe key={lesson.id} ref={h5pFrame} title="TNGO interactive lesson" src={`${base}/h5p/player`} style={{width:"100%",height:h5pHeight,border:0}} allow="fullscreen; picture-in-picture" />}
      <div className="acLessonTitle"><h1>{lesson.title}</h1>{!lesson.h5p && lesson.lessonType !== "quiz" && <button disabled={working || lesson.progress.status === "completed"} onClick={() => void complete()}>{lesson.progress.status === "completed" ? "Completed" : "Mark complete"}</button>}</div>
      {lesson.lessonType === "video" && <div className="acPlayerControls"><button disabled={working} onClick={() => { setTab("My notes"); document.getElementById("lesson-note")?.focus(); }}>Note at {timeLabel(seconds)}</button><button disabled={working} onClick={() => void save("bookmark")}>Bookmark</button></div>}
      <div className="acLessonTabs" role="tablist" aria-label="Lesson details">{tabs.map((name) => <button key={name} role="tab" id={`ac-tab-${name.replaceAll(" ", "-")}`} aria-selected={tab === name} tabIndex={tab === name ? 0 : -1} onKeyDown={(event) => {
        const at = tabs.indexOf(name);
        const index = event.key === "ArrowRight" ? (at + 1) % tabs.length : event.key === "ArrowLeft" ? (at + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
        if (index < 0) return;
        event.preventDefault(); setTab(tabs[index]); document.getElementById(`ac-tab-${tabs[index].replaceAll(" ", "-")}`)?.focus();
      }} aria-controls="ac-lesson-panel" onClick={() => setTab(name)}>{name}</button>)}</div>
      <section id="ac-lesson-panel" role="tabpanel" aria-labelledby={`ac-tab-${tab.replaceAll(" ", "-")}`}>
        {tab === "Overview" && <>{lesson.description && <p>{lesson.description}</p>}{course.course.instructorName && <h2>{course.course.instructorName}</h2>}</>}
        {tab === "My notes" && <div className="acNotes"><label htmlFor="lesson-note">My notes · {timeLabel(seconds)}</label><textarea id="lesson-note" value={text} maxLength={10000} onChange={(event) => setText(event.target.value)} /><button disabled={working || !text.trim()} onClick={() => void save("note")}>Save note</button>{notes.map((note) => <article key={note.id}><button onClick={() => setSeek(note.timestampMs / 1000)}>{timeLabel(note.timestampMs / 1000)}</button>{note.body && <p>{note.body}</p>}{note.kind === "bookmark" && <span>Bookmark</span>}</article>)}</div>}
        {tab === "Transcript" && <div className="acTranscript"><label>Search transcript<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>{cues.filter((cue) => cue.text.toLowerCase().includes(query.toLowerCase())).map((cue) => <p key={`${cue.start}:${cue.end}`}><button aria-current={seconds >= cue.start && seconds < cue.end ? "true" : undefined} onClick={() => setSeek(cue.start)}>{timeLabel(cue.start)}</button> {cue.text}</p>)}</div>}
        {tab === "Q&A" && forum?.available && <div className="acNotes"><label>Ask at {timeLabel(seconds)}<textarea value={question} maxLength={10000} onChange={(event) => setQuestion(event.target.value)} /></label><button disabled={working || !question.trim()} onClick={() => void ask()}>Ask instructor</button>{questionSent && <p role="status">Submitted</p>}{forum.posts.map((post) => <article key={post.id}><h3>{post.title}</h3><p>{post.text}</p></article>)}</div>}
        {tab === "Resources" && content?.resources.map((resource) => <p key={resource.id}><a href={resource.href} rel="noopener noreferrer" target="_blank">{resource.name}</a></p>)}
      </section>
      {error && <p role="alert">{error}</p>}
    </article><aside className="acLessonOutline"><h2>Course content</h2>{course.course.modules.map((module) => <section key={module.id}><h3>{module.title}</h3>{module.lessons.map((item) => <button key={item.id} aria-current={item.id === lesson.id ? "step" : undefined} onClick={() => select(item.id)}><span>{item.title}</span><small>{item.progress.status === "completed" ? "Completed" : item.lessonType === "video" && item.durationMs ? timeLabel(item.durationMs / 1000) : item.lessonType}</small></button>)}</section>)}</aside></div>
  </div>;
}

function CompletedCourseReview({courseId}:{courseId:string}) {
 const [rating,setRating]=useState(5),[body,setBody]=useState(''),[message,setMessage]=useState('');
 return <form className="acCheckoutPanel" onSubmit={event=>{event.preventDefault();void read(`/api/academy/courses/${encodeURIComponent(courseId)}/reviews`,{rating,body}).then(()=>setMessage('Saved')).catch(e=>setMessage(e.message));}}><Link href="/academy/library">Certificate</Link><label>Rating<select value={rating} onChange={e=>setRating(Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label><label>Review<textarea value={body} maxLength={2000} onChange={e=>setBody(e.target.value)}/></label><button>Save review</button>{message&&<p role="status">{message}</p>}</form>;
}
