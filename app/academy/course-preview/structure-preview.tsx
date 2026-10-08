"use client";

import { useEffect, useRef, useState } from "react";

const classes = [
  { title: "Reloading – Beginner", lessons: ["Lesson 1 — add your title", "Lesson 2 — add your title"] },
  { title: "Get PRS Ready", lessons: ["Lesson 1 — add your title", "Lesson 2 — add your title"] },
  { title: "Be Prepared: Protecting Your Castle", lessons: ["Lesson 1 — add your title", "Lesson 2 — add your title"] },
  { title: "Firearms 101", lessons: ["Safe Storage", "Responsible Ownership", "Critical Gun Care"] },
];
type Media = { url: string; name: string };
type Draft = { cover?: Media; trailer?: Media; videos: Record<number, Media>; essentials: string; tools: string };
const emptyDraft = (): Draft => ({ videos: {}, essentials: "", tools: "" });

export function CourseStructurePreview() {
  const [classIndex, setClassIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [screen, setScreen] = useState<number | "trailer">("trailer");
  const [section, setSection] = useState("outline");
  const [message, setMessage] = useState("");
  const [mediaError, setMediaError] = useState("");
  const urls = useRef(new Set<string>());
  const lessonHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { const current = urls.current; return () => { current.forEach((url) => URL.revokeObjectURL(url)); current.clear(); }; }, []);
  const course = classes[classIndex];
  const draft = drafts[classIndex] ?? emptyDraft();
  const media = screen === "trailer" ? draft.trailer : draft.videos[screen];
  const title = screen === "trailer" ? "Course trailer" : course.lessons[screen];
  const next = screen === "trailer" ? 0 : screen + 1;
  function update(change: Partial<Draft>) { setDrafts((current) => ({ ...current, [classIndex]: { ...(current[classIndex] ?? emptyDraft()), ...change } })); }
  function chooseScreen(value: number | "trailer") { setScreen(value); setMediaError(""); }
  function chooseFile(file: File | undefined, target: "cover" | "trailer" | number) {
    if (!file) return;
    const valid = target === "cover" ? ["image/jpeg", "image/png", "image/webp"].includes(file.type) : file.type.startsWith("video/");
    if (!valid) { setMessage(target === "cover" ? "Choose a JPG, PNG or WebP cover image." : "Choose a video file for this slot."); return; }
    const previous = target === "cover" ? draft.cover : target === "trailer" ? draft.trailer : draft.videos[target];
    if (previous) { URL.revokeObjectURL(previous.url); urls.current.delete(previous.url); }
    const item = { url: URL.createObjectURL(file), name: file.name };
    urls.current.add(item.url);
    if (typeof target === "number") update({ videos: { ...draft.videos, [target]: item } });
    else update({ [target]: item });
    if (target !== "cover") chooseScreen(target);
    setMessage(`${file.name} is available in this preview only. It has not been uploaded.`);
  }
  function fileSlot(target: "cover" | "trailer" | number, label: string, copy: string, file?: Media) {
    return <label className="cpFile"><strong>{label}</strong><span>{copy}</span>
      <input key={`${classIndex}-${target}-${file?.url ?? "empty"}`} type="file" accept={target === "cover" ? "image/jpeg,image/png,image/webp" : "video/*"} onChange={(event) => chooseFile(event.target.files?.[0], target)} />
      <small>{file?.name ?? "Placeholder — no file selected"}</small>
    </label>;
  }
  return <main className="coursePreview">
    <header className="cpHeader"><a href="/academy">TNGO <span>ACADEMY</span></a><a href="/course-studio">Open Course Studio →</a></header>
    <div className="cpNotice"><b>STRUCTURE PREVIEW</b><span>Sample course layout. Selected files stay in this browser session; refreshing clears the preview. Nothing is uploaded, enrolled or published.</span></div>
    <div className="cpWorkspace">
      <aside className="cpSetup"><p className="cpEyebrow">COURSE SETUP</p><h1>A clear place for every file.</h1>
        <label className="cpField">1. Choose your class<select value={classIndex} onChange={(event) => { setClassIndex(Number(event.target.value)); chooseScreen("trailer"); setMessage(""); }}>{classes.map((item, index) => <option key={item.title} value={index}>{item.title}</option>)}</select></label>
        {fileSlot("cover", "2. Course cover", "An image for the course card. Use your real artwork.", draft.cover)}
        {fileSlot("trailer", "3. Course trailer", "A short introduction to the whole course, separate from lessons.", draft.trailer)}
        <section className="cpLessonSlots"><h2>4. Lesson videos</h2><p>Choose the matching file for each named lesson.</p>{course.lessons.map((lesson, index) => <div key={lesson}>{fileSlot(index, `${index + 1}. ${lesson}`, "This video belongs to this lesson only.", draft.videos[index])}</div>)}</section>
        <label className="cpField">5. Essentials<textarea rows={3} maxLength={3000} value={draft.essentials} placeholder="Required materials and preparation" onChange={(event) => update({ essentials: event.target.value })} /></label>
        <label className="cpField">6. Recommended Tools<textarea rows={3} maxLength={3000} value={draft.tools} placeholder="Optional equipment — one item per line" onChange={(event) => update({ tools: event.target.value })} /></label>
        <p className="cpHint">Use Course Studio to save real course information. This page lets us review the layout first.</p>
        {message && <p role="status" className="cpMessage">{message}</p>}
      </aside>
      <section className="cpExperience" aria-label="Learner preview"><p className="cpEyebrow">LEARNER VIEW · PLACEHOLDER</p><h2>{course.title}</h2>
        <div className="cpScreen">
          {media ? <video key={media.url} src={media.url} controls playsInline preload="metadata" poster={draft.cover?.url} onError={() => setMediaError("This browser cannot play the selected file. Try an MP4 compatible with your browser; no upload has occurred.")} aria-label={title} /> : <div className="cpScreenPlaceholder" style={draft.cover ? { backgroundImage: `linear-gradient(0deg,rgba(0,0,0,.85),rgba(0,0,0,.3)),url("${draft.cover.url}")` } : undefined}><span aria-hidden="true">▷</span><b>{title}</b><p>Select its video in Course Setup to preview it here.</p></div>}
        </div>
        {mediaError && <p role="alert" className="cpMessage">{mediaError}</p>}
        <h3 ref={lessonHeading} tabIndex={-1} className="cpCurrentTitle">{title}</h3>
        <div className="cpUpNext"><div><small>{next < course.lessons.length ? "UP NEXT" : "END OF SAMPLE OUTLINE"}</small><h3>{course.lessons[next] ?? "Return to any lesson below."}</h3></div>{next < course.lessons.length && <button onClick={() => { chooseScreen(next); lessonHeading.current?.focus(); }}>Continue →</button>}</div>
        <nav className="cpMenu" aria-label="Course information">{[["outline", "Course Outline"], ["essentials", "Essentials"], ["tools", "Recommended Tools"]].map(([id, label]) => <button key={id} aria-pressed={section === id} aria-controls={`cp-${id}`} onClick={() => setSection(id)}>{label}</button>)}</nav>
        <section id="cp-outline" hidden={section !== "outline"} className="cpOutline"><button aria-pressed={screen === "trailer"} onClick={() => chooseScreen("trailer")}><span>INTRO</span><b>Course trailer</b><small>{draft.trailer ? "Local preview" : "Placeholder"}</small></button>{course.lessons.map((lesson, index) => <button key={lesson} aria-pressed={screen === index} onClick={() => chooseScreen(index)}><span>{String(index + 1).padStart(2, "0")}</span><b>{lesson}</b><small>{draft.videos[index] ? "Local preview" : "Placeholder"}</small></button>)}</section>
        <section id="cp-essentials" hidden={section !== "essentials"} className="cpInformation"><h3>Essentials</h3><p>{draft.essentials || "Required materials and preparation will appear here."}</p></section>
        <section id="cp-tools" hidden={section !== "tools"} className="cpInformation"><h3>Recommended Tools</h3><p>{draft.tools || "Optional equipment recommendations will appear here."}</p></section>
        <p className="cpHint">Course titles were supplied by the owner. Generic lesson titles are placeholders; the Firearms 101 topics use the supplied outline. No progress is recorded.</p>
      </section>
    </div>
  </main>;
}
