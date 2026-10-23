"use client";
import { useEffect, useState } from "react";
import type { studioCourse, studioAnalytics } from "../../lib/server/odoo/studio";
import "./odoo-course-studio.css";
type Course = Awaited<ReturnType<typeof studioCourse>>;
type Analytics = Awaited<ReturnType<typeof studioAnalytics>>;
type Student = { id: number; partner_id: [number, string]; completion: number; member_status: string };
async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`/api/academy-studio/odoo${path}`, { method: body ? "POST" : "GET", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const result = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "Course Studio unavailable");
  return result;
}
export default function OdooCourseStudio({ initialCourseId }: { initialCourseId: string }) {
  const [courses, setCourses] = useState<Array<{ id: number; name: string }>>([]);
  const [selected, setSelected] = useState(Number(initialCourseId.replace("odoo_", "")) || 0);
  const [course, setCourse] = useState<Course | null>(null);
  const [lessonId, setLessonId] = useState(0);
  const [tab, setTab] = useState("Outline");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("video");
  const [price, setPrice] = useState("");
  const [dragging, setDragging] = useState<number | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 7) + "-01");
  useEffect(() => { let active = true; void api<{ courses: Array<{ id: number; name: string }> }>("").then((result) => { if (active) { setCourses(result.courses); setSelected((value) => value || result.courses[0]?.id || 0); } }).catch((reason) => { if (active) setError(reason.message); }); return () => { active = false; }; }, []);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void api<Course>(`?course=${selected}`).then((result) => { if (active) { setCourse(result); setPrice(result.product ? String(result.product.list_price) : ""); setLessonId(result.lessons[0]?.id ?? 0); setError(""); } }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [selected]);
  useEffect(() => {
    if (!selected || !["Students", "Analytics"].includes(tab)) return;
    let active = true;
    if (tab === "Students") void api<{ students: Student[] }>(`?course=${selected}&view=students`).then((result) => { if (active) setStudents(result.students); }).catch((reason) => { if (active) setError(reason.message); });
    else void api<Analytics>(`?course=${selected}&view=analytics&from=${from}`).then((result) => { if (active) setAnalytics(result); }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [selected, tab, from]);
  const mutate = async (body: object) => {
    setWorking(true); setError("");
    try { const result = await api<Course>(`?course=${selected}`, body); setCourse(result); setName(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Save failed"); }
    finally { setWorking(false); }
  };
  const move = (id: number, target: number) => {
    if (!course) return;
    const ids = course.lessons.map((lesson) => lesson.id);
    ids.splice(ids.indexOf(id), 1); ids.splice(Math.max(0, target), 0, id);
    void mutate({ action: "reorder", ids });
  };
  const intro = course?.lessons.find((lesson) => lesson.tags.includes("intro"));
  const first = course?.lessons.find((lesson) => !lesson.is_category && lesson.id !== intro?.id);
  const lesson = course?.lessons.find((item) => item.id === lessonId);
  return <main className="osPage"><header className="osHeader"><h1>Course Studio</h1>{courses.length > 0 && <label>Course<select disabled={working} value={selected} onChange={(event) => { setSelected(Number(event.target.value)); setCourse(null); setStudents([]); setAnalytics(null); }}><option value="" disabled>Course</option>{courses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}{course && <span>{course.channel.is_published ? "Published" : "Draft"}</span>}</header>
    {course && <><nav className="osTabs" aria-label="Course Studio">{["Outline", "Lesson editor", "Pricing", "Students", "Analytics"].map((name) => <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name)}>{name}</button>)}</nav>
    {tab === "Analytics" ? <section className="osAnalytics"><header><h2>Analytics</h2><label>Period<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label></header>{analytics && <><div className="osMetrics">{analytics.currency && <article><h3>Revenue · period</h3><strong>{new Intl.NumberFormat("en", { style: "currency", currency: analytics.currency }).format(analytics.revenue)}</strong></article>}<article><h3>Enrolments · period</h3><strong>{analytics.enrolments}</strong></article><article><h3>Active students</h3><strong>{analytics.activeStudents}</strong></article>{analytics.currency && <article><h3>Refunds · period</h3><strong>{new Intl.NumberFormat("en", { style: "currency", currency: analytics.currency }).format(analytics.refunds)}</strong></article>}{analytics.averageRating !== null && <article><h3>Average rating · period</h3><strong>{analytics.averageRating.toFixed(1)}</strong></article>}</div><section className="osPanel osFunnel"><h2>Funnel · period</h2><div><article><h3>Intro views</h3><strong>{analytics.introViews}</strong></article><article><h3>Free lesson views</h3><strong>{analytics.freeLessonViews}</strong>{analytics.introViews > 0 && <p>{(analytics.freeLessonViews / analytics.introViews * 100).toFixed(1)}% conversion</p>}</article><article><h3>Purchases</h3><strong>{analytics.purchases}</strong>{analytics.freeLessonViews > 0 && <p>{(analytics.purchases / analytics.freeLessonViews * 100).toFixed(1)}% conversion</p>}</article></div></section><div className="osAnalyticsRows"><section className="osPanel"><h2>Drop-off by lesson</h2>{analytics.lessons.map((item) => <div key={item.id} className="osMetricRow"><span>{item.title}</span><progress value={item.completed} max={Math.max(1, item.viewed)} aria-label={item.title} /><span>{item.completed} / {item.viewed}</span></div>)}</section><section className="osPanel"><h2>Quiz pass rate</h2>{analytics.lessons.filter((item) => item.passRate !== null).map((item) => <div className="osMetricRow" key={item.id}><span>{item.title}</span><progress value={item.passRate!} max={100} aria-label={item.title} /><span>{Math.round(item.passRate!)}%</span></div>)}</section></div></>}</section> : <div className="osWorkspace"><aside className="osOutline"><section className="osPanel"><h2>Free access</h2>{intro && <p>{intro.name}</p>}<IntroUpload courseId={selected} lessonId={lesson?.slide_category === "video" ? lesson.id : undefined} onComplete={() => void api<Course>(`?course=${selected}`).then(setCourse)} />{first && <label className="osCheck"><input type="checkbox" checked={Boolean(first.is_preview)} disabled={working} onChange={(event) => void mutate({ action: "preview", lessonId: first.id, free: event.target.checked })} />First lesson free</label>}<label className="osCheck"><input type="checkbox" checked={Boolean(course.lessons.some((item) => item.tags.includes("sign-in-required")))} disabled={working} onChange={(event) => void mutate({ action: "signin", required: event.target.checked })} />Sign-in required</label></section>
      <h2>Outline</h2><ol>{course.lessons.map((item, index) => <li key={item.id} draggable={!working} onDragStart={() => setDragging(item.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (dragging !== null) move(dragging, index); setDragging(null); }}><button aria-current={lessonId === item.id ? "step" : undefined} onClick={() => setLessonId(item.id)}>{item.name}</button><div className="osMove"><button disabled={working || index === 0} aria-label={`Move ${item.name} up`} onClick={() => move(item.id, index - 1)}>↑</button><button disabled={working || index === course.lessons.length - 1} aria-label={`Move ${item.name} down`} onClick={() => move(item.id, index + 1)}>↓</button></div></li>)}</ol>
      <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "add", name, category }); }}><label>Lesson title<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} /></label><label>Lesson type<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="video">Video</option><option value="document">Document</option><option value="quiz">Quiz</option><option value="article">Article</option><option value="infographic">Image</option></select></label><button disabled={working || !name.trim()}>Add lesson</button></form>
    </aside><section className="osPanel osEditor">
      {tab === "Pricing" && course.product && <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "pricing", price: Number(price) }); }}><h2>Pricing</h2><h3>{course.product.name}</h3><label>Price · {course.product.currency_id[1]}<input type="number" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} required /></label><button disabled={working}>Save price</button></form>}
      {tab === "Students" && <><h2>Students</h2>{students.map((student) => <div key={student.id} className="osStudent"><span>{student.partner_id[1]}</span><progress max={100} value={student.completion} aria-label={`${student.partner_id[1]} progress`} /><span>{Math.round(student.completion)}%</span></div>)}</>}
      {["Outline", "Lesson editor"].includes(tab) && lesson && <><h2>{lesson.name}</h2>{!lesson.is_category && <label className="osCheck"><input type="checkbox" checked={Boolean(lesson.is_preview)} disabled={working || lesson.tags.includes("intro")} onChange={(event) => void mutate({ action: "preview", lessonId: lesson.id, free: event.target.checked })} />Free lesson</label>}{lesson.slide_category === "video" && <button disabled={working} onClick={() => void mutate({ action: "intro", lessonId: lesson.id })}>Use as intro</button>}{lesson.slide_category === "quiz" && <QuizBuilder key={lesson.id} quiz={course.quizzes.find((quiz) => quiz.lessonId === lesson.id)} onSave={(input) => mutate({ ...input, action: "question", lessonId: lesson.id })} working={working} />}</>}
    </section></div>}</>}{error && <p role="alert">{error}</p>}</main>;
}
function QuizBuilder({ onSave, working, quiz }: { onSave: (input: object) => Promise<void>; working: boolean; quiz: Course["quizzes"][number] | undefined }) {
  const [questionId, setQuestionId] = useState<number | undefined>();
  const [question, setQuestion] = useState("");
  const [answers, setAnswers] = useState(["", ""]);
  const [correct, setCorrect] = useState(0);
  const edit = (id?: number) => {
    const item = quiz?.questions.find((entry) => entry.id === id);
    const choices = quiz?.answers.filter((answer) => answer.question_id[0] === id) ?? [];
    setQuestionId(item?.id); setQuestion(item?.question ?? "");
    setAnswers(choices.length ? choices.map((answer) => answer.text_value) : ["", ""]);
    setCorrect(Math.max(0, choices.findIndex((answer) => answer.is_correct)));
  };
  return <><nav aria-label="Quiz questions">{quiz?.questions.map((item) => <button key={item.id} disabled={working} aria-current={questionId === item.id ? "step" : undefined} onClick={() => edit(item.id)}>{item.question}</button>)}<button disabled={working} onClick={() => edit()}>Add question</button></nav><form onSubmit={(event) => { event.preventDefault(); void onSave({ questionId, question, answers, correct }); }}><h3>Quiz builder</h3><label>Question<textarea value={question} onChange={(event) => setQuestion(event.target.value)} required maxLength={2000} /></label>{answers.map((answer, index) => <label key={index}>Answer {index + 1}<input value={answer} required maxLength={2000} onChange={(event) => setAnswers(answers.map((item, at) => at === index ? event.target.value : item))} /><span className="osCheck"><input type="radio" name="correct" checked={correct === index} onChange={() => setCorrect(index)} />Correct answer</span></label>)}<button type="button" disabled={answers.length >= 20 || working} onClick={() => setAnswers([...answers, ""])}>Add answer</button><button disabled={working}>Save question</button></form></>;
}
function IntroUpload({ courseId, lessonId, onComplete }: { courseId: number; lessonId?: number; onComplete: () => void }) {
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    setUploading(true); setMessage("");
    try {
      const duration = await new Promise<number>((resolve, reject) => {
        const video = document.createElement("video"); const url = URL.createObjectURL(file);
        video.preload = "metadata"; video.onloadedmetadata = () => { resolve(video.duration); URL.revokeObjectURL(url); }; video.onerror = () => { reject(new Error("Video unavailable")); URL.revokeObjectURL(url); }; video.src = url;
      });
      if (!(duration > 0 && duration <= 120)) throw new Error("Intro must be two minutes or less");
      const created = await api<{ id: string; url: string }>(`/upload?course=${courseId}`, { lessonId });
      const sent = await fetch(created.url, { method: "PUT", body: file });
      if (!sent.ok) throw new Error("Upload failed");
      for (let attempt = 0; attempt < 60; attempt++) {
        const result = await api<{ ready: boolean }>(`/upload?course=${courseId}`, { lessonId, uploadId: created.id });
        if (result.ready) { onComplete(); return; }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      setMessage("Video processing");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "Upload failed"); }
    finally { setUploading(false); }
  };
  return <label>Intro video · max 2:00<input type="file" accept="video/*" disabled={uploading || !lessonId} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />{message && <span role="status">{message}</span>}</label>;
}
