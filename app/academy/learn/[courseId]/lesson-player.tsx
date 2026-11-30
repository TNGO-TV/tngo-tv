"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { InteractiveLesson } from "./interactive-lesson";
import { LessonDocument, LessonImage } from "./lesson-document";
import { LessonQuiz } from "./lesson-quiz";
import type { QuizDefinition } from "../../../../lib/domain/academy-assessment";
export { LessonQuiz } from "./lesson-quiz";
import type { d1LearnerCourse } from "../../../../lib/server/academy-d1";
import { FigmaLayoutView, type Device, type RouteLayouts } from "../../../figma-layouts/figma-layout-view";
import { learnerBindings, learnerSlot, learnerState, type LearnerResult, type LearnerState, type SaveState } from "./learner-frames";
import { DEVICES } from "../../../figma-layouts/bind";
import { useViewport } from "../../../device-hint";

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

// Each approved state frame loads when the lesson first enters that state.
const frames: Record<LearnerState, () => Promise<{ default: unknown }>> = {
  video: () => import("../../../figma-layouts/data/academy--learn--_courseId.json"),
  slides: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-slides.json"),
  quiz: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-quiz.json"),
  quizPassed: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-quizPassed.json"),
  quizFailed: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-quizFailed.json"),
  resultSaveRetry: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-resultSaveRetry.json"),
  slidesComplete: () => import("../../../figma-layouts/data/academy--learn--_courseId--learner-slidesComplete.json"),
};
const lengthOf = (lesson: { lessonType: string; durationMs?: number | null }) => lesson.lessonType === "video" ? (lesson.durationMs ? timeLabel(lesson.durationMs / 1000) : "Video")
  : lesson.lessonType === "document" ? "PDF" : lesson.lessonType === "slides" ? "Slides" : lesson.lessonType === "quiz" ? "Questions" : lesson.lessonType === "infographic" ? "Image" : "Article";

export function LessonPlayer({ initial, initialLessonId, initialFrames, initialState }: { initial: Course; initialLessonId?: string; initialFrames: RouteLayouts; initialState: LearnerState }) {
  const { device } = useViewport();
  const [course, setCourse] = useState(initial);
  const lessons = course.course.modules.flatMap((module) => module.lessons);
  const [selected, setSelected] = useState(initialLessonId || lessons.find((lesson) => lesson.progress.status !== "completed")?.id || lessons[0]?.id);
  const lesson = lessons.find((item) => item.id === selected) || lessons[0];
  const [tab, setTab] = useState("Notes");
  const [sheet, setSheet] = useState<string | null>(null);
  const [content, setContent] = useState<LessonContent | null>(null);
  const [forum, setForum] = useState<{ available: boolean; posts: Array<{ id: number; title: string; text: string }> } | null>(null);
  const [question, setQuestion] = useState("");
  const [questionSent, setQuestionSent] = useState(false);
  const [cues, setCues] = useState<Array<{ start: number; end: number; text: string }>>([]);
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<Note | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [seek, setSeek] = useState<number | undefined>();
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [player, setPlayer] = useState<{ save: SaveState; result: LearnerResult | null; lastSlide: boolean; message: string }>({ save: "idle", result: null, lastSlide: false, message: "" });
  const [loaded, setLoaded] = useState<Partial<Record<LearnerState, RouteLayouts>>>({ [initialState]: initialFrames });
  const [looping, setLooping] = useState<{ a: number; b: number } | null>(null);
  const [slow, setSlow] = useState(false);
  const h5pFrame = () => document.querySelector<HTMLIFrameElement>('iframe[title="TNGO interactive lesson"]');
  const liveVideo = () => document.querySelector<HTMLVideoElement>(".figmaLessonLive video");
  const base = `/api/academy/learner/courses/${encodeURIComponent(course.course.id)}/lessons/${encodeURIComponent(lesson?.id ?? "")}`;
  const completed = lesson?.progress.status === "completed";
  const state = lesson ? learnerState({ lessonType: lesson.lessonType, h5p: lesson.h5p, completed }, player) : initialState;
  const [shown, setShown] = useState<LearnerState>(initialState);
  useEffect(() => {
    let active = true;
    if (loaded[state]) return;
    void frames[state]().then(module => { if (!active) return; setLoaded(value => ({ ...value, [state]: module.default as RouteLayouts })); setShown(state); });
    return () => { active = false; };
  }, [state, loaded]);
  // Until a state's frame has loaded, the last frame shown stays on screen.
  const layouts = loaded[state] ?? loaded[shown] ?? initialFrames;

  useEffect(() => {
    let active = true;
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== h5pFrame()?.contentWindow) return;
      if (event.data?.type === "tngo-lesson-state") {
        const data = event.data as { save?: SaveState; result?: LearnerResult; lastSlide?: boolean; message?: string };
        setPlayer(value => ({
          save: data.save ?? value.save,
          result: data.save === "idle" || data.save === "saving" ? null : data.result ?? value.result,
          lastSlide: typeof data.lastSlide === "boolean" ? data.lastSlide : value.lastSlide,
          message: typeof data.message === "string" ? data.message : data.save === "failed" ? value.message : "",
        }));
        return;
      }
      if (event.data?.type !== "tngo-lesson-result") return;
      // The frame's message is a notification, never completion authority.
      void read<Course>(`/api/academy/learner/courses/${encodeURIComponent(course.course.id)}`).then(value => { if (active) setCourse(value); })
        .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Progress unavailable"); });
    };
    window.addEventListener("message", receive);
    return () => { active = false; window.removeEventListener("message", receive); };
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
  // "Loop this part" repeats ten seconds from where the learner pressed it.
  useEffect(() => {
    const video = liveVideo();
    if (!video || !looping) return;
    const repeat = () => { if (video.currentTime >= looping.b) video.currentTime = looping.a; };
    video.addEventListener("timeupdate", repeat);
    return () => video.removeEventListener("timeupdate", repeat);
  }, [looping]);

  const command = (name: "retry" | "complete" | "retake") => h5pFrame()?.contentWindow?.postMessage({ type: "tngo-lesson-command", command: name }, window.location.origin);
  const ask = async () => {
    setWorking(true); setError("");
    try { const result = await read<NonNullable<typeof forum>>(`${base}/forum`, { question, timestampMs: Math.round(seconds * 1000) }); setForum(result); setQuestion(""); setQuestionSent(true); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Question unavailable"); }
    finally { setWorking(false); }
  };
  const select = (id: string) => {
    setSelected(id); setContent(null); setCues([]); setForum(null); setQuestionSent(false); setNotes([]); setSeconds(0); setSeek(undefined); setText(""); setEditing(null);
    setPlayer({ save: "idle", result: null, lastSlide: false, message: "" }); setLooping(null); setSlow(false); setSheet(null);
  };
  const save = async (kind: "note" | "bookmark") => {
    setWorking(true); setError("");
    try {
      const target = kind === "note" ? editing : null;
      const result = await read<{ notes: Note[] }>(`${base}/notes`, { id: target?.id ?? crypto.randomUUID(), kind, timestampMs: target?.timestampMs ?? Math.round(seconds * 1000), body: kind === "note" ? text : "", version: target?.version ?? 0 });
      setNotes(result.notes); if (kind === "note") { setText(""); setEditing(null); }
    }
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
  const index = lessons.findIndex((item) => item.id === lesson?.id);
  const previous = lessons[index - 1], next = lessons[index + 1];
  const chapters = content?.interactions.filter((item) => item.kind === "chapter" && typeof item.payload.title === "string").map((item) => ({ title: String(item.payload.title), seconds: item.startMs / 1000 })) ?? [];
  const available: Record<string, boolean> = { Overview: true, Notes: true, Transcript: cues.length > 0, Resources: Boolean(content?.resources.length), "Q&A": Boolean(forum?.available), Reviews: true };
  const focusNote = () => window.setTimeout(() => document.getElementById("lesson-note")?.focus(), 0);
  const video = liveVideo;

  const panel = (name: string) => <div className="figmaPanel" role="tabpanel" aria-label={name}>
    {name === "Overview" && <>{lesson?.description ? <p>{lesson.description}</p> : <p>{lesson?.title}</p>}{course.course.instructorName && <h2>{course.course.instructorName}</h2>}</>}
    {name === "Notes" && <>
      <label htmlFor="lesson-note-sheet">Note at {timeLabel(seconds)}</label>
      <textarea id="lesson-note-sheet" value={text} maxLength={10000} onChange={(event) => setText(event.target.value)} />
      <button type="button" disabled={working || !text.trim()} onClick={() => void save("note")}>Save note</button>
      {notes.map((note) => <article key={note.id}><button type="button" onClick={() => setSeek(note.timestampMs / 1000)}>{timeLabel(note.timestampMs / 1000)}</button>{note.body ? <p>{note.body}</p> : <p>Bookmark</p>}</article>)}
    </>}
    {name === "Transcript" && <><label>Search transcript<input value={query} onChange={(event) => setQuery(event.target.value)} /></label>{cues.filter((cue) => cue.text.toLowerCase().includes(query.toLowerCase())).map((cue) => <p key={`${cue.start}:${cue.end}`}><button type="button" aria-current={seconds >= cue.start && seconds < cue.end ? "true" : undefined} onClick={() => setSeek(cue.start)}>{timeLabel(cue.start)}</button> {cue.text}</p>)}</>}
    {name === "Resources" && content?.resources.map((resource) => <p key={resource.id}><a href={resource.href} rel="noopener noreferrer" target="_blank">{resource.name}</a></p>)}
    {name === "Q&A" && forum?.available && <><label>Ask at {timeLabel(seconds)}<textarea id="lesson-question" value={question} maxLength={10000} onChange={(event) => setQuestion(event.target.value)} /></label><button type="button" disabled={working || !question.trim()} onClick={() => void ask()}>Ask instructor</button>{questionSent && <p role="status">Submitted</p>}{forum.posts.map((post) => <article key={post.id}><h3>{post.title}</h3><p>{post.text}</p></article>)}</>}
    {name === "Reviews" && (course.enrollment.status === "completed" ? <CompletedCourseReview courseId={course.course.id} /> : <p>Reviews open when you complete the course.</p>)}
  </div>;

  const bindings = useMemo(() => !lesson ? {} : learnerBindings(layouts, {
    courseTitle: course.course.title, courseHref: `/academy/courses/${encodeURIComponent(course.course.slug)}`, certificateHref: course.enrollment.certificateId ? `/academy/certificates/${encodeURIComponent(course.enrollment.certificateId)}` : null,
    progressPercent: course.enrollment.progressPercent, lessonsDone: lessons.filter(item => item.progress.status === "completed").length, lessonsTotal: lessons.length,
    lessonTitle: lesson.title, lessonCompleted: completed, canMarkComplete: !lesson.h5p && lesson.lessonType !== "quiz", time: timeLabel(seconds),
    hasPrevious: Boolean(previous), hasNext: Boolean(next), working,
    sections: course.course.modules.map(module => ({ id: module.id, title: module.title, summary: `${module.lessons.filter(item => item.progress.status === "completed").length} of ${module.lessons.length} lessons · ${Math.max(1, Math.round(module.lessons.reduce((total, item) => total + (item.durationMs ?? 0), 0) / 60000))} min`,
      lessons: module.lessons.map(item => ({ id: item.id, title: item.title, length: lengthOf(item), kind: item.lessonType === "document" ? "document" : item.lessonType, current: item.id === lesson.id, completed: item.progress.status === "completed" })) })),
    notes: notes.map(note => ({ id: note.id, time: timeLabel(note.timestampMs / 1000), label: note.kind === "bookmark" ? "Bookmark" : lesson.title, body: note.body || "Bookmark" })),
    tab, available, result: player.result, saveMessage: player.message || error, video: lesson.lessonType === "video", looping: Boolean(looping), slow, forum: Boolean(forum?.available),
  }, {
    select, previous: () => previous && select(previous.id), next: () => next && select(next.id), markComplete: () => void complete(),
    tab: (name: string, device: Device) => { if (device === "phone") setSheet(name); else setTab(name); },
    note: () => { setTab("Notes"); focusNote(); }, bookmark: () => void save("bookmark"),
    ask: () => { setTab("Q&A"); window.setTimeout(() => document.getElementById("lesson-question")?.focus(), 0); },
    loop: () => { const element = video(); if (!element) return; setLooping(looping ? null : { a: element.currentTime, b: element.currentTime + 10 }); },
    slow: () => { const element = video(); if (!element) return; element.playbackRate = slow ? 1 : 0.25; setSlow(!slow); },
    report: () => { setTab("Q&A"); setQuestion(`Problem with this lesson at ${timeLabel(seconds)}: `); window.setTimeout(() => document.getElementById("lesson-question")?.focus(), 0); },
    retrySave: () => command("retry"), completeSlides: () => command("complete"),
    retake: () => { command("retake"); setPlayer({ save: "idle", result: null, lastSlide: false, message: "" }); },
    saveNote: () => void save("note"),
    jump: (id: string) => { const note = notes.find(item => item.id === id); if (note) setSeek(note.timestampMs / 1000); },
    edit: (id: string) => { const note = notes.find(item => item.id === id); if (!note) return; setEditing(note); setText(note.body); setTab("Notes"); focusNote(); },
  }, {
    noteInput: <textarea id="lesson-note" className="figmaBoundNote" aria-label={editing ? "Edit note" : `Note at ${timeLabel(seconds)}`} placeholder={editing ? "Edit note" : "Write a note"} value={text} maxLength={10000} onChange={(event) => setText(event.target.value)} />,
    panel: tab === "Notes" ? null : panel(tab),
    edit: (id: string) => <button type="button" className="figmaBoundButton" aria-label="Edit note" onClick={() => { const note = notes.find(item => item.id === id); if (!note) return; setEditing(note); setText(note.body); focusNote(); }}>Edit</button>,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [layouts, course, lesson, notes, tab, text, editing, seconds, working, player, forum, content, cues, question, questionSent, query, looping, slow, error]);

  if (!lesson) return null;
  const nodes = Object.fromEntries(DEVICES.map(device => [device, learnerSlot(layouts, device)])) as Partial<Record<Device, string>>;
  return <>
    <FigmaLayoutView layouts={layouts} bindings={bindings} overlay={{ nodes, label: lesson.title, element: <div className="figmaLessonLive">
      {lesson.h5p && <iframe key={lesson.id} title="TNGO interactive lesson" src={`${base}/h5p/player`} allow="fullscreen; picture-in-picture" />}
      {!lesson.h5p && lesson.lessonType === "video" && <InteractiveLesson key={lesson.id} title={lesson.title} courseId={course.course.id} lessonId={lesson.id} base={base} interactions={content?.interactions ?? []} onTimeChange={setSeconds} onSeek={setSeek} seekTo={seek} chapters={chapters} frame={device === "phone" ? undefined : { notes: notes.map(note => note.timestampMs / 1000) }} />}
      {!lesson.h5p && ["document", "slides"].includes(lesson.lessonType) && <LessonDocument key={lesson.id} source={`${base}/file`} title={lesson.title} slides={lesson.lessonType === "slides"} />}
      {lesson.lessonType === "infographic" && <LessonImage key={lesson.id} source={`${base}/file`} title={lesson.title} />}
      {lesson.lessonType === "article" && content?.article && <div className="figmaPanel"><p className="acArticle">{content.article}</p></div>}
      {!lesson.h5p && lesson.lessonType === "quiz" && content && <LessonQuiz key={lesson.id} assessment={content.assessment} endpoint={`${base}/content`} onPassed={() => void refresh()} />}
    </div> }} />
    {sheet && <div className="figmaSheet" role="dialog" aria-modal="false" aria-label={sheet}>
      <header><h2>{sheet}</h2><button type="button" onClick={() => setSheet(null)}>Close</button></header>
      {panel(sheet)}{sheet === "Overview" && panel("Notes")}
    </div>}
    {error && state !== "resultSaveRetry" && <p className="figmaExactStatus" role="alert">{error}</p>}
  </>;
}

function CompletedCourseReview({courseId}:{courseId:string}) {
 const [rating,setRating]=useState(5),[body,setBody]=useState(''),[message,setMessage]=useState('');
 return <form className="acCheckoutPanel" onSubmit={event=>{event.preventDefault();void read(`/api/academy/courses/${encodeURIComponent(courseId)}/reviews`,{rating,body}).then(()=>setMessage('Saved')).catch(e=>setMessage(e.message));}}><Link href="/academy/library">Certificate</Link><label>Rating<select value={rating} onChange={e=>setRating(Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label><label>Review<textarea value={body} maxLength={2000} onChange={e=>setBody(e.target.value)}/></label><button>Save review</button>{message&&<p role="status">{message}</p>}</form>;
}
