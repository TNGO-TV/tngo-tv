"use client";
import { useEffect, useState } from "react";
import type { studioCourse, studioAnalytics } from "../../lib/server/academy-d1-studio";
import "./course-workspace.css";
import { H5pReview } from "./h5p-review";
import { H5pLessonEditor } from "./h5p-editor";
type Course = Awaited<ReturnType<typeof studioCourse>>;
type Analytics = Awaited<ReturnType<typeof studioAnalytics>>;
type Student = { id: string; partner_id: [string, string]; completion: number; member_status: string };
async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`/api/academy-studio/workspace${path}`, { method: body ? "POST" : "GET", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const result = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(result.message || "Course Studio unavailable");
  return result;
}
export default function CourseWorkspace({ initialCourseId }: { initialCourseId: string }) {
  const [courses, setCourses] = useState<Array<{ id: string; name: string }>>([]);
  const [selected, setSelected] = useState(initialCourseId || "");
  const [course, setCourse] = useState<Course | null>(null);
  const [lessonId, setLessonId] = useState("");
  const [tab, setTab] = useState("Outline");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("video");
  const [price, setPrice] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 7) + "-01");
  useEffect(() => { let active = true; void api<{ courses: Array<{ id: string; name: string }> }>("").then((result) => { if (active) { setCourses(result.courses); setSelected((value) => value || result.courses[0]?.id || ""); } }).catch((reason) => { if (active) setError(reason.message); }); return () => { active = false; }; }, []);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    void api<Course>(`?course=${encodeURIComponent(selected)}`).then((result) => { if (active) { setCourse(result); setPrice(result.product ? String(result.product.list_price) : ""); setLessonId(result.lessons[0]?.id ?? ""); setError(""); } }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [selected]);
  useEffect(() => {
    if (!selected || !["Students", "Analytics"].includes(tab)) return;
    let active = true;
    if (tab === "Students") void api<{ students: Student[] }>(`?course=${encodeURIComponent(selected)}&view=students`).then((result) => { if (active) setStudents(result.students); }).catch((reason) => { if (active) setError(reason.message); });
    else void api<Analytics>(`?course=${encodeURIComponent(selected)}&view=analytics&from=${from}`).then((result) => { if (active) setAnalytics(result); }).catch((reason) => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [selected, tab, from]);
  const mutate = async (body: object) => {
    setWorking(true); setError("");
    try { const result = await api<Course>(`?course=${encodeURIComponent(selected)}`, body); setCourse(result); setName(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Save failed"); }
    finally { setWorking(false); }
  };
  const move = (id: string, target: number) => {
    if (!course) return;
    const ids = course.lessons.map((lesson) => lesson.id);
    ids.splice(ids.indexOf(id), 1); ids.splice(Math.max(0, target), 0, id);
    void mutate({ action: "reorder", ids });
  };
  const intro = course?.lessons.find((lesson) => lesson.tags.includes("intro"));
  const first = course?.lessons.find((lesson) => !lesson.is_category && lesson.id !== intro?.id);
  const lesson = course?.lessons.find((item) => item.id === lessonId);
  return <main className="osPage"><header className="osHeader"><h1>Course Studio</h1>{courses.length > 0 && <label>Course<select disabled={working} value={selected} onChange={(event) => { setSelected(event.target.value); setCourse(null); setStudents([]); setAnalytics(null); }}><option value="" disabled>Course</option>{courses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}{course && <><span>{course.channel.is_published ? "Published" : "Draft"}</span><button disabled={working} onClick={()=>void mutate({action:course.channel.is_published?"unpublish":"publish"})}>{course.channel.is_published?"Unpublish":"Publish"}</button></>}</header>
    <nav className="osTabs" aria-label="Booking management"><a href="/course-studio/bookings">Bookings</a></nav>
    {!course && <CreateCourse onCreate={(id) => {setSelected(id);void api<{courses:Array<{id:string;name:string}>}>("").then(r=>setCourses(r.courses));}} />}
    {course && <>{course.pendingH5pReviews.map(review=><H5pReview key={review.id} draftId={review.id} lessonTitle={review.title}/>)}<nav className="osTabs" aria-label="Course Studio">{["Outline", "Lesson editor", "Pricing", "Students", "Analytics"].map((name) => <button key={name} aria-current={tab === name ? "page" : undefined} onClick={() => setTab(name)}>{name}</button>)}</nav>
    {tab === "Analytics" ? <section className="osAnalytics"><header><h2>Analytics</h2><label>Period<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label></header>{analytics && <><div className="osMetrics">{analytics.currency && <article><h3>Revenue · period</h3><strong>{new Intl.NumberFormat("en", { style: "currency", currency: analytics.currency }).format(analytics.revenue)}</strong></article>}<article><h3>Enrolments · period</h3><strong>{analytics.enrolments}</strong></article><article><h3>Active students</h3><strong>{analytics.activeStudents}</strong></article>{analytics.currency && <article><h3>Refunds · period</h3><strong>{new Intl.NumberFormat("en", { style: "currency", currency: analytics.currency }).format(analytics.refunds)}</strong></article>}{analytics.averageRating !== null && <article><h3>Average rating · period</h3><strong>{analytics.averageRating.toFixed(1)}</strong></article>}</div><section className="osPanel osFunnel"><h2>Funnel · period</h2><div><article><h3>Intro views</h3><strong>{analytics.introViews}</strong></article><article><h3>Free lesson views</h3><strong>{analytics.freeLessonViews}</strong>{analytics.introViews > 0 && <p>{(analytics.freeLessonViews / analytics.introViews * 100).toFixed(1)}% conversion</p>}</article><article><h3>Purchases</h3><strong>{analytics.purchases}</strong>{analytics.freeLessonViews > 0 && <p>{(analytics.purchases / analytics.freeLessonViews * 100).toFixed(1)}% conversion</p>}</article></div></section><div className="osAnalyticsRows"><section className="osPanel"><h2>Drop-off by lesson</h2>{analytics.lessons.map((item) => <div key={item.id} className="osMetricRow"><span>{item.title}</span><progress value={item.completed} max={Math.max(1, item.viewed)} aria-label={item.title} /><span>{item.completed} / {item.viewed}</span></div>)}</section><section className="osPanel"><h2>Quiz pass rate</h2>{analytics.lessons.filter((item) => item.passRate !== null).map((item) => <div className="osMetricRow" key={item.id}><span>{item.title}</span><progress value={item.passRate!} max={100} aria-label={item.title} /><span>{Math.round(item.passRate!)}%</span></div>)}</section></div></>}</section> : <div className="osWorkspace"><aside className="osOutline"><section className="osPanel"><h2>Free access</h2>{intro && <p>{intro.name}</p>}<IntroUpload courseId={selected} lessonId={lesson?.slide_category === "video" ? lesson.id : undefined} onComplete={() => void api<Course>(`?course=${encodeURIComponent(selected)}`).then(setCourse)} />{first && <label className="osCheck"><input type="checkbox" checked={Boolean(first.is_preview)} disabled={working} onChange={(event) => void mutate({ action: "preview", lessonId: first.id, free: event.target.checked })} />First lesson free</label>}<label className="osCheck"><input type="checkbox" checked={Boolean(course.lessons.some((item) => item.tags.includes("sign-in-required")))} disabled={working} onChange={(event) => void mutate({ action: "signin", required: event.target.checked })} />Sign-in required</label></section>
      <h2>Outline</h2><form onSubmit={event=>{event.preventDefault();void mutate({action:"section",name});}}><label>Section title<input value={name} onChange={event=>setName(event.target.value)} required maxLength={200}/></label><button disabled={working}>Add section</button></form><ol>{course.lessons.map((item, index) => <li key={item.id} draggable={!working} onDragStart={() => setDragging(item.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (dragging !== null) move(dragging, index); setDragging(null); }}><button aria-current={lessonId === item.id ? "step" : undefined} onClick={() => setLessonId(item.id)}>{item.name}</button><div className="osMove"><button disabled={working || index === 0} aria-label={`Move ${item.name} up`} onClick={() => move(item.id, index - 1)}>↑</button><button disabled={working || index === course.lessons.length - 1} aria-label={`Move ${item.name} down`} onClick={() => move(item.id, index + 1)}>↓</button></div></li>)}</ol>
      <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "add", name, category }); }}><label>Lesson title<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} /></label><label>Lesson type<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="video">Video</option><option value="document">Document</option><option value="quiz">Quiz</option><option value="slides">Slides</option><option value="download">Download</option></select></label><button disabled={working || !name.trim()}>Add lesson</button></form>
    </aside><section className="osPanel osEditor">
      {tab === "Pricing" && course.product && <form onSubmit={(event) => { event.preventDefault(); void mutate({ action: "pricing", price: Number(price) }); }}><h2>Pricing</h2><h3>{course.product.name}</h3><label>Price · USD<input type="number" min={0} step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} required /></label><button disabled={working}>Save price</button></form>}
      {tab === "Students" && <><h2>Students</h2>{students.map((student) => <div key={student.id} className="osStudent"><span>{student.partner_id[1]}</span><progress max={100} value={student.completion} aria-label={`${student.partner_id[1]} progress`} /><span>{Math.round(student.completion)}%</span></div>)}</>}
      {["Outline", "Lesson editor"].includes(tab) && lesson && <><h2>{lesson.name}</h2>{course.sections.length>0&&<label>Section<select value={lesson.sectionId??""} onChange={e=>void mutate({action:"assign-section",lessonId:lesson.id,sectionId:e.target.value})}><option value="" disabled>Section</option>{course.sections.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}{["document","download"].includes(lesson.slide_category)&&<LessonFileUpload courseId={selected} lessonId={lesson.id} onComplete={()=>void api<Course>(`?course=${encodeURIComponent(selected)}`).then(setCourse)}/>}{!lesson.is_category && <label className="osCheck"><input type="checkbox" checked={Boolean(lesson.is_preview)} disabled={working || lesson.tags.includes("intro")} onChange={(event) => void mutate({ action: "preview", lessonId: lesson.id, free: event.target.checked })} />Free lesson</label>}{lesson.slide_category === "video" && <IntroUpload asIntro={false} courseId={selected} lessonId={lesson.id} onComplete={()=>void api<Course>(`?course=${encodeURIComponent(selected)}`).then(setCourse)}/>}{lesson.slide_category === "video" && <button disabled={working} onClick={() => void mutate({ action: "intro", lessonId: lesson.id })}>Use as intro</button>}{["slides","quiz","video"].includes(lesson.slide_category) && (lesson.slide_category!=="video" || lesson.videoReady) && !lesson.tags.includes("intro") && <H5pLessonEditor key={lesson.id} courseId={selected} lessonId={lesson.id} />}</>}
    </section></div>}</>}{error && <p role="alert">{error}</p>}</main>;
}
function IntroUpload({ courseId, lessonId, onComplete, asIntro=true }: { courseId: string; lessonId?: string; onComplete: () => void; asIntro?:boolean }) {
  const [message, setMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    setUploading(true); setMessage("");
    try {
      const duration = await new Promise<number>((resolve, reject) => {
        const video = document.createElement("video"); const url = URL.createObjectURL(file);
        video.preload = "metadata"; video.onloadedmetadata = () => { resolve(video.duration); URL.revokeObjectURL(url); }; video.onerror = () => { reject(new Error("Video unavailable")); URL.revokeObjectURL(url); }; video.src = url;
      });
      if (!(duration > 0 && (!asIntro || duration <= 120))) throw new Error("Intro must be two minutes or less");
      const created = await api<{ id: string; url: string }>(`/upload?course=${courseId}`, { lessonId, asIntro });
      const sent = await fetch(created.url, { method: "PUT", body: file });
      if (!sent.ok) throw new Error("Upload failed");
      for (let attempt = 0; attempt < 60; attempt++) {
        const result = await api<{ ready: boolean }>(`/upload?course=${courseId}`, { lessonId, uploadId: created.id, asIntro });
        if (result.ready) { onComplete(); return; }
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
      setMessage("Video processing");
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "Upload failed"); }
    finally { setUploading(false); }
  };
  return <label>{asIntro?"Intro video · max 2:00":"Upload video"}<input type="file" accept="video/*" disabled={uploading || !lessonId} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />{message && <span role="status">{message}</span>}</label>;
}

function CreateCourse({onCreate}:{onCreate:(id:string)=>void}) {
 const [name,setName]=useState(''),[channel,setChannel]=useState('firearms-101'),[error,setError]=useState('');
 return <form className="osPanel" onSubmit={e=>{e.preventDefault();void api<Course>('',{action:'create',name,channel}).then(c=>onCreate(c.channel.id)).catch(e=>setError(e.message));}}><label>Course title<input required maxLength={200} value={name} onChange={e=>setName(e.target.value)}/></label><label>Channel<select value={channel} onChange={e=>setChannel(e.target.value)}>{[['firearms-101','Firearms 101'],['skills-and-training','Skills and Training'],['gunsmith','Gunsmith'],['sport-shooting','Sport Shooting'],['advanced-skills','Advanced Skills']].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button>Create course</button>{error&&<p role="alert">{error}</p>}</form>;
}
function LessonFileUpload({courseId,lessonId,onComplete}:{courseId:string;lessonId:string;onComplete:()=>void}) {
 const [message,setMessage]=useState('');
 return <label>Upload file<input type="file" accept=".pdf,.txt,.zip" onChange={e=>{const file=e.target.files?.[0];if(!file)return;const body=new FormData();body.set('file',file);body.set('lessonId',lessonId);void fetch(`/api/academy-studio/files?course=${encodeURIComponent(courseId)}`,{method:'POST',body}).then(async r=>{if(!r.ok)throw Error('Upload failed');setMessage('Saved');onComplete();}).catch(e=>setMessage(e.message));}}/>{message&&<span role="status">{message}</span>}</label>;
}
