"use client";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import { createStudioTemplateDraft, listStudioTemplates } from "../../lib/domain/studio-templates/index.js";

import Link from "next/link";
import { CoursePricingPanel } from "./course-pricing-panel";
import { CourseCoverPanel } from "./course-cover-panel";
import { CourseMediaPanel } from "./course-media-panel";
import { CourseOdooPanel } from "./course-odoo-panel";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type Area = "pricing" | "overview" | "uploads" | "courses" | "curriculum" | "review" | "instructors" | "marketing";
type ChannelRole = "owner" | "brand_admin" | "brand_editor" | "brand_viewer";

type AcademyChannel = { id: string; slug: string; name: string };
type Instructor = {
  channelId: string;
  name: string;
  slug: string;
  verificationStatus: string;
  publishingStatus: string;
  profileStatus: string | null;
  displayName: string | null;
  headline: string | null;
  role: ChannelRole;
};
type Course = {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  outcomes: string[];
  audience: string;
  prerequisites: string;
  essentials: string;
  recommendedTools: string;
  level: string;
  accessModel: "free" | "paid";
  paywallEnabled: boolean;
  priceMinor: number | null;
  currency: string | null;
  estimatedDurationMinutes: number | null;
  status: string;
  rightsConfirmed: boolean;
  academyChannelId: string;
  academyChannelName: string;
  academyChannelSlug: string;
  instructorChannelId: string | null;
  instructorName: string | null;
  instructorProfileStatus: string | null;
  role: ChannelRole;
  moduleCount: number;
  lessonCount: number;
  readyLessonCount: number;
  version: number;
  submittedAt: string | null;
  approvedAt: string | null;
  publishedAt: string | null;
  commerce: null | {
    status: "active" | "suspended";
    priceMinor: number;
    currency: string | null;
    version: number;
    mode: "test";
  };
};
type Module = { id: string; courseId: string; slug: string; title: string; summary: string; position: number; version: number };
type Lesson = {
  id: string;
  courseId: string;
  moduleId: string;
  slug: string;
  title: string;
  description: string;
  lessonType: "video" | "article";
  articleBody: string;
  durationMs: number | null;
  previewAvailable: boolean;
  status: "draft" | "ready";
  position: number;
  videoAssetId: string | null;
  version: number;
};
type Opportunity = {
  id: string;
  title: string;
  description: string;
  opportunityType: string;
  placementKey: string;
  status: string;
  academyChannelId: string | null;
  courseId: string | null;
  brandName: string | null;
  version: number;
};
type Payload = {
  actor: string;
  isOwner: boolean;
  role: ChannelRole;
  academyChannels: AcademyChannel[];
  instructors: Instructor[];
  courses: Course[];
  modules: Module[];
  lessons: Lesson[];
  opportunities: Opportunity[];
  commerce: {
    providerConfigured: boolean;
    webhookConfigured: boolean;
    testCheckoutEnabled: boolean;
    paidPublicationEnabled: boolean;
    mode: "test";
  };
};

const areas: Array<[Area, string, string]> = [
  ["overview", "Overview", "Readiness and workflow"],
  ["courses", "Courses", "Positioning and course details"],
  ["pricing", "Pricing & sales", "Course prices and checkout status"],
  ["curriculum", "Lessons & modules", "Arrange your course outline"],
  ["uploads", "Uploads", "Cover, trailer and lesson videos"],
  ["review", "Review & publish", "Owner-controlled release"],
  ["instructors", "Instructor studios", "Verification and access"],
  ["marketing", "Marketing", "Brand opportunities"],
];

const emptyPayload: Payload = {
  actor: "",
  isOwner: false,
  role: "brand_viewer",
  academyChannels: [],
  instructors: [],
  courses: [],
  modules: [],
  lessons: [],
  opportunities: [],
  commerce: {
    providerConfigured: false,
    webhookConfigured: false,
    testCheckoutEnabled: false,
    paidPublicationEnabled: false,
    mode: "test",
  },
};

function human(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function usdMinor(value: FormDataEntryValue | null) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(raw)) return Number.NaN;
  const [whole, fraction = ""] = raw.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function roleCanEdit(role: ChannelRole) {
  return role === "owner" || role === "brand_admin" || role === "brand_editor";
}

function roleCanSubmit(role: ChannelRole) {
  return role === "owner" || role === "brand_admin";
}

class CourseStudioRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: { accept: "application/json", "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const payload = await response.json().catch(() => null) as { message?: string; error?: { message?: string } } | null;
  if (!response.ok) throw new CourseStudioRequestError(payload?.error?.message || payload?.message || "Course Studio could not complete that action.", response.status);
  return payload;
}

export default function CourseStudio({ previewAvailable = false, initialTemplateId = "", initialCourseId = "" }: { previewAvailable?: boolean; initialTemplateId?: string; initialCourseId?: string }) {
  const [data, setData] = useState<Payload>(emptyPayload);
  const [areaMenuOpen, setAreaMenuOpen] = useState(false);
  const [area, setArea] = useState<Area>(initialTemplateId || initialCourseId ? "courses" : "overview");
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState("");
  const retryKeys = useRef(new Map<string, { fingerprint: string; value: string }>());

  const clearPrivateWorkspace = useCallback(() => {
    setData(emptyPayload);setSelectedCourseId("");setNotice("");setStale(false);
    retryKeys.current.clear();
  }, []);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/academy-studio/session", { cache: "no-store", headers: { accept: "application/json" } });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) clearPrivateWorkspace();
        throw new CourseStudioRequestError(response.status === 401 || response.status === 403
          ? "Course Studio is not available to this account."
          : "Course Studio is temporarily unavailable. Your unsaved fields are still here. Try refreshing again.", response.status);
      }
      const payload = await response.json() as Payload;
      setData(payload);
      setSelectedCourseId((current) => (current && current === initialCourseId) || payload.courses.some(course => course.id === current) ? current : payload.courses[0]?.id || "");
      setError("");setStale(false);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Course Studio could not load.");
      return false;
    } finally {
      setLoading(false);
    }
  }, [clearPrivateWorkspace, initialCourseId]);

  const refreshWorkspace = async () => {
    if (working || refreshing) return;
    setRefreshing(true);
    try { if (await load()) setNotice("Saved workspace refreshed. Your unsaved course fields are retained; compare them with the saved brief before saving."); }
    finally { setRefreshing(false); }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);
  const selected = useMemo(() => data.courses.find((course) => course.id === selectedCourseId) ?? null, [data.courses, selectedCourseId]);
  const modules = data.modules.filter((module) => module.courseId === selectedCourseId);
  const lessons = data.lessons.filter((lesson) => lesson.courseId === selectedCourseId);

  const perform = async (key: string, path: string, body: Record<string, unknown>, success: string, method = "POST") => {
    if (working || refreshing) return false;
    if (stale) { setError("This workspace changed. Refresh the workspace and compare the saved brief before saving again.");return false; }
    setWorking(key); setError(""); setNotice("");
    const fingerprint = JSON.stringify({ path, method, body });
    const priorKey = retryKeys.current.get(key);
    const idempotencyKey = priorKey?.fingerprint === fingerprint
      ? priorKey.value
      : crypto.randomUUID();
    retryKeys.current.set(key, { fingerprint, value: idempotencyKey });
    try {
      await api(path, { method, headers: { "idempotency-key": idempotencyKey }, body: JSON.stringify(body) });
      retryKeys.current.delete(key);
      setNotice(success);
      await load();
      return true;
    } catch (reason) {
      if (reason instanceof CourseStudioRequestError) {
        if (reason.status === 401 || reason.status === 403) clearPrivateWorkspace();
        else if (reason.status === 409) setStale(true);
      }
      setError(reason instanceof Error ? reason.message : "The action could not be completed.");
      return false;
    } finally { setWorking(""); }
  };

  if (loading) return <main className="csLoading"><img src="/branding/tngo-white.png" alt="TNGO" /><b>Opening Course Studio…</b></main>;

  return (
    <main className="csShell">
      <aside className="csRail">
        <Link className="csBrand" href="/"><img src="/branding/tngo-white.png" alt="TNGO" /><span>ACADEMY</span></Link>
        <p className="csRailLabel">COURSE STUDIO</p>
        <button type="button" className="csMenuToggle" aria-expanded={areaMenuOpen} aria-controls="course-studio-areas" onClick={() => setAreaMenuOpen(!areaMenuOpen)}>{areaMenuOpen ? "Close Studio menu" : "Studio menu"}</button>
        <nav id="course-studio-areas" className={areaMenuOpen ? "isOpen" : ""} aria-label="Course Studio areas">
          {areas.map(([id, label, description]) => (
            <button className={area === id ? "current" : ""} key={id} aria-current={area === id ? "page" : undefined} onClick={() => { setArea(id); setAreaMenuOpen(false); }}>
              <b>{label}</b><small>{description}</small>
            </button>
          ))}
        </nav>
        <Link href="/course-studio/bookings">Booking history &amp; data usage ↗</Link>
        <Link href="/studio/academy-layout">Academy banners & media templates ↗</Link><div className="csRailFoot"><i /> Private workspace<br /><small>Nothing publishes automatically.</small></div>
      </aside>

      <section className="csMain">
        <header className="csHeader">
          <div><p>TNGO ACADEMY · PRIVATE WORKSPACE</p><h1>{areas.find(([id]) => id === area)?.[1]}</h1></div>
          <div><span>{data.isOwner ? "TNGO owner" : human(data.role)}</span><b>{data.actor}</b><a href="/academy">View Academy ↗</a></div>
        </header>
        <div className="csForm"><button type="button" disabled={Boolean(working) || refreshing} onClick={() => void refreshWorkspace()}>{refreshing ? "Refreshing workspace..." : "Refresh workspace"}</button></div>
        {error && <div className="csAlert error" role="alert"><b>Action required</b><span>{error}</span></div>}
        {notice && <div className="csAlert success" role="status"><b>Saved</b><span>{notice}</span></div>}
        {initialCourseId && selectedCourseId === initialCourseId && !selected && <p className="csAlert error" role="alert">The requested course is not available in this workspace. Choose a course you can access.</p>}

        {area === "overview" && <Overview data={data} setArea={setArea} />}
        {area === "courses" && <Courses key={data.actor} data={data} selected={selected} setSelected={setSelectedCourseId} perform={perform} working={working} initialTemplateId={initialTemplateId} />}
        {area === "courses" && data.isOwner && selected && <CourseOdooPanel key={`${data.actor}:${selected.id}`} courseId={selected.id} ownerIdentity={data.actor} />}
        {area === "curriculum" && <Curriculum courses={data.courses} selected={selected} setSelected={setSelectedCourseId} modules={modules} lessons={lessons} perform={perform} working={working} />}
        {area === "uploads" && (selected ? <div key={selected.id}><CourseCoverPanel course={selected} onChanged={async () => { await load(); }} /><CourseMediaPanel key={selected.id} course={selected} lessons={lessons} isOwner={data.isOwner} onChanged={async () => { await load(); }} /></div> : <Uploads selected={selected} lessons={lessons} previewAvailable={previewAvailable} setArea={setArea} />)}
        {area === "pricing" && <><div className="csSelectRow"><label>Course<select value={selectedCourseId} onChange={event=>setSelectedCourseId(event.target.value)}><option value="">Choose a course</option>{data.courses.map(course=><option key={course.id} value={course.id}>{course.title}</option>)}</select></label></div>{selected ? <CoursePricingPanel key={`${selected.id}-${selected.version}`} course={selected} onChanged={async () => { await load(); }}/> : <p>Select a course to manage its pricing.</p>}</>}
        {area === "review" && <Review selected={selected} modules={modules} lessons={lessons} isOwner={data.isOwner} commerce={data.commerce} perform={perform} working={working} />}
        {area === "instructors" && <Instructors data={data} perform={perform} working={working} />}
        {area === "marketing" && <Marketing data={data} perform={perform} working={working} />}
      </section>
    </main>
  );
}

function Overview({ data, setArea }: { data: Payload; setArea: (area: Area) => void }) {
  const published = data.courses.filter((course) => course.status === "published").length;
  const review = data.courses.filter((course) => course.status === "pending_review").length;
  return <>
    <section className="csHero"><div><p>CURATED LEARNING · BUILT TO SCALE</p><h2>One professional system.<br />Every approved instructor.</h2></div><span>Firearms 101 begins the Academy. Specialist courses follow only after identity, curriculum and rights review.</span><strong>OWNER REVIEW REQUIRED</strong></section>
    <section className="csMetrics">
      <article><span>Course drafts</span><b>{data.courses.length - published}</b><small>Private until deliberately released</small></article>
      <article><span>Awaiting review</span><b>{review}</b><small>Exact curriculum snapshot locked</small></article>
      <article><span>Published</span><b>{published}</b><small>Visible in the public Academy</small></article>
      <article><span>Open opportunities</span><b>{data.opportunities.filter((item) => item.status === "open").length}</b><small>Visible to prospective partners</small></article>
    </section>
    <section className="csWorkflow">
      {[["01","Create the course","Positioning, outcomes and audience","courses"],["02","Build the curriculum","Ordered modules and real lessons","curriculum"],["03","Submit for review","Rights and exact snapshot locked","review"],["04","Owner release","Publishing is separate and deliberate","review"]].map(([n,title,copy,target]) => <button key={n} onClick={() => setArea(target as Area)}><b>{n}</b><span><strong>{title}</strong><small>{copy}</small></span><i>→</i></button>)}
    </section>
    <section className="csPrinciples"><div><p>EQUAL CREATOR ECONOMICS</p><h2>No tiers. No artificial milestones. No pay-to-reach gates.</h2></div><span>One published commercial framework will apply to approved instructors. Editorial featuring and safety review are never for sale; provider fees will be shown plainly before checkout is enabled.</span></section>
  </>;
}

type Perform = (key: string, path: string, body: Record<string, unknown>, success: string, method?: string) => Promise<boolean>;

function Courses({ data, selected, setSelected, perform, working, initialTemplateId }: { data: Payload; selected: Course | null; setSelected: (id: string) => void; perform: Perform; working: string; initialTemplateId: string }) {
  const [templateId, setTemplateId] = useState(initialTemplateId);
  const template = templateId ? createStudioTemplateDraft(templateId) : null;
  const assignableInstructors = data.instructors.filter(
    (item) => item.profileStatus === "approved" && roleCanEdit(item.role),
  );
  const canCreate = roleCanEdit(data.role) && (data.isOwner || assignableInstructors.length > 0);
  const canEdit = selected ? roleCanEdit(selected.role) : false;
  const submitNew = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement);
    const succeeded = await perform("create-course", "/api/academy-studio/courses", {
      academyChannelId: form.get("academyChannelId"), instructorChannelId: form.get("instructorChannelId") || null,
      title: form.get("title"), shortDescription: form.get("shortDescription"), level: form.get("level"), accessModel: form.get("accessModel"),
      priceMinor: form.get("accessModel") === "paid" ? usdMinor(form.get("price")) : null, currency: form.get("currency"),
      ...(templateId ? { templateId } : {}),
    }, template ? "A private course and its empty outline were created. Add your teaching materials next." : "A private course studio was created. Add the full course brief and curriculum next.");
    if (succeeded) { formElement.reset(); setTemplateId(""); }
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!selected) return; const form = new FormData(event.currentTarget);
    await perform(`save-${selected.id}`, `/api/academy-studio/courses/${encodeURIComponent(selected.id)}`, {
      expectedVersion: selected.version, title: form.get("title"), shortDescription: form.get("shortDescription"), description: form.get("description"),
      outcomes: String(form.get("outcomes") ?? "").split("\n").map((v) => v.trim()).filter(Boolean), audience: form.get("audience"), prerequisites: form.get("prerequisites"), essentials: form.get("essentials"), recommendedTools: form.get("recommendedTools"),
      level: form.get("level"), accessModel: selected.accessModel, priceMinor: selected.priceMinor,
      currency: selected.currency, estimatedDurationMinutes: Number(form.get("duration")) || null, instructorChannelId: form.get("instructorChannelId") || null,
    }, "Course details were saved privately.", "PATCH");
  };
  return <div className="csCourseLayout">
    <section className="csPanel csCourseList"><header><div><p>COURSE PORTFOLIO</p><h2>Your Academy studios</h2></div><span>{data.courses.length} total</span></header>
      {data.courses.length === 0 ? <Empty title="No course studios yet" copy="Create the first private course brief. It will not appear publicly." /> : data.courses.map((course) => <button className={selected?.id === course.id ? "selected" : ""} key={course.id} onClick={() => setSelected(course.id)}><span><b>{course.title}</b><small>{course.academyChannelName} · {course.instructorName || "Instructor assignment pending"}</small></span><i className={`csPill ${course.status}`}>{human(course.status)}</i></button>)}
    </section>
    <div>
      {canCreate && <form className="csPanel csForm" onSubmit={submitNew}><header><div><p>NEW PRIVATE STUDIO</p><h2>Create a course</h2></div><span>Nothing public</span></header><div className="csFormGrid">
        <label className="wide">Learning structure<select value={templateId} disabled={working === "create-course"} onChange={event => setTemplateId(event.target.value)}><option value="">Start with an empty curriculum</option>{listStudioTemplates({ audience: "academy" }).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        {template && <div className="wide csTemplatePreview" aria-live="polite"><p>{template.guidancePrompt}</p><strong>Your starting outline</strong><ol>{template.sections.map(section => <li key={section.title}>{section.title}</li>)}</ol><p>Creating the course adds these empty modules. Add your own lessons and materials afterwards.</p></div>}
        <label className="wide">Start from an announced course (optional)<select defaultValue="" onChange={event=>{const planned=plannedAcademyCourses.find(c=>c.slug===event.target.value);const form=event.currentTarget.form;if(planned&&form){(form.elements.namedItem('title') as HTMLInputElement).value=planned.title;(form.elements.namedItem('shortDescription') as HTMLTextAreaElement).value=`${planned.title}. ${planned.topics.length?planned.topics.join(', '):'Course details and learning outcomes in preparation.'}`;const category=planned.slug==='reloading-beginner'?'reloading':planned.slug==='get-prs-ready'?'precision-rifle':planned.slug==='firearms-101'?'firearms-101':'tactical-training';const channel=data.academyChannels.find(c=>c.slug===category);if(channel)(form.elements.namedItem('academyChannelId') as unknown as {value:string}).value=channel.id;}}}><option value="">Choose a course template</option>{plannedAcademyCourses.map(c=><option value={c.slug} key={c.slug}>{c.title}</option>)}</select></label>
        <label className="wide">Course title<input name="title" required minLength={4} maxLength={140} placeholder="Real course title" /></label>
        <label className="wide">Short description<textarea name="shortDescription" required minLength={20} maxLength={240} rows={2} /></label>
        <label>Academy channel<select name="academyChannelId" required>{data.academyChannels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}</select></label>
        <label>Instructor<select name="instructorChannelId" defaultValue=""><option value="">Assign later</option>{assignableInstructors.map((item) => <option key={item.channelId} value={item.channelId}>{item.displayName || item.name}</option>)}</select></label>
        <label>Level<select name="level" defaultValue="all_levels"><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="all_levels">All levels</option></select></label>
        <label>Access<select name="accessModel" defaultValue="free"><option value="free">Free course</option><option value="paid">Paid course</option></select></label>
        <label>Price<input name="price" type="number" min="0" step="0.01" placeholder="0.00" /></label><label>Currency<input name="currency" defaultValue="USD" pattern="USD" maxLength={3} readOnly /></label>
      </div><button disabled={working === "create-course"}>{working === "create-course" ? "Creating…" : "Create private course studio"}</button></form>}
      {selected && <form key={selected.id} className="csPanel csForm csEditor" onSubmit={save}><header><div><p>COURSE BRIEF</p><h2>{selected.title}</h2></div><i className={`csPill ${selected.status}`}>{human(selected.status)}</i></header>
        <details><summary>Compare with saved course brief (version {selected.version})</summary><h3>{selected.title}</h3><p>{selected.shortDescription}</p><p>{selected.description}</p><ul>{selected.outcomes.map((outcome, index) => <li key={index}>{outcome}</li>)}</ul><p>{selected.audience}</p><p>{selected.prerequisites}</p><p>{selected.essentials}</p><p>{selected.recommendedTools}</p></details>
        {selected.status !== "draft" && <p className="csLocked">This reviewed version is locked. Request changes before editing it.</p>}
        <fieldset disabled={!canEdit || selected.status !== "draft"}><div className="csFormGrid">
          <label className="wide">Title<input name="title" defaultValue={selected.title} required maxLength={140} /></label>
          <label className="wide">One-line promise<textarea name="shortDescription" defaultValue={selected.shortDescription} required maxLength={240} rows={2} /></label>
          <label className="wide">Full description<textarea name="description" defaultValue={selected.description} required maxLength={5000} rows={6} /></label>
          <label className="wide">Learning outcomes <small>One outcome per line</small><textarea name="outcomes" defaultValue={selected.outcomes.join("\n")} maxLength={3000} rows={5} /></label>
          <label className="wide">Who this is for<textarea name="audience" defaultValue={selected.audience} maxLength={1200} rows={3} /></label>
          <label className="wide">Essentials <small>Required materials and preparation</small><textarea name="essentials" defaultValue={selected.essentials} maxLength={3000} rows={5} /></label>
          <label className="wide">Recommended Tools <small>Optional equipment; one recommendation per line</small><textarea name="recommendedTools" defaultValue={selected.recommendedTools} maxLength={3000} rows={5} /></label>
          <label className="wide">Prerequisites<textarea name="prerequisites" defaultValue={selected.prerequisites} maxLength={1200} rows={3} /></label>
          <label>Instructor<select name="instructorChannelId" defaultValue={selected.instructorChannelId ?? ""}><option value="">Assign later</option>{assignableInstructors.map((item) => <option key={item.channelId} value={item.channelId}>{item.displayName || item.name}</option>)}</select></label>
          <label>Level<select name="level" defaultValue={selected.level}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option><option value="all_levels">All levels</option></select></label>
          <p className="wide">Manage free or paid access in Pricing &amp; sales.</p>
          <label>Estimated minutes<input name="duration" type="number" min="1" max="10000" defaultValue={selected.estimatedDurationMinutes ?? ""} /></label>
        </div><button disabled={working === `save-${selected.id}`}>{working === `save-${selected.id}` ? "Saving…" : "Save course brief"}</button></fieldset>
      </form>}
    </div>
  </div>;
}

function Curriculum({ courses, selected, setSelected, modules, lessons, perform, working }: { courses: Course[]; selected: Course | null; setSelected: (id: string) => void; modules: Module[]; lessons: Lesson[]; perform: Perform; working: string }) {
  const canEdit = selected ? roleCanEdit(selected.role) : false;
  const addModule = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!selected) return; const formElement = event.currentTarget; const form = new FormData(formElement); const succeeded = await perform("module", `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/modules`, { title: form.get("title"), summary: form.get("summary"), expectedCourseVersion: selected.version }, "The module was added to the private curriculum."); if (succeeded) formElement.reset(); };
  const addLesson = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!selected) return; const formElement = event.currentTarget; const form = new FormData(formElement); const succeeded = await perform("lesson", `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/lessons`, { moduleId: form.get("moduleId"), title: form.get("title"), description: form.get("description"), lessonType: form.get("lessonType"), articleBody: form.get("articleBody"), durationMinutes: Number(form.get("durationMinutes")) || null, previewAvailable: form.get("previewAvailable") === "on", expectedCourseVersion: selected.version }, "The lesson was added. It remains private until ready and reviewed."); if (succeeded) formElement.reset(); };
  return <>
    <div className="csSelectRow"><label>Course<select value={selectedCourseId(selected)} onChange={(event) => setSelected(event.target.value)}><option value="">Choose a course</option>{courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label><span>Course structure is reusable; content and instructor identity remain specific.</span></div>
    {!selected ? <Empty title="Choose or create a course" copy="A curriculum belongs to one private course studio." /> : <div className="csCurriculumGrid">
      <section className="csPanel"><header><div><p>COURSE OUTLINE</p><h2>{selected.title}</h2></div><span>{modules.length} modules · {lessons.length} lessons</span></header>
        {modules.length === 0 ? <Empty title="No modules yet" copy="Create the first stage of this course." /> : modules.map((module, index) => <article className="csModule" key={module.id}><div><b>{String(index + 1).padStart(2,"0")}</b><span><strong>{module.title}</strong><small>{module.summary || "No module summary yet"}</small></span></div>{lessons.filter((lesson) => lesson.moduleId === module.id).map((lesson) => <div className="csLesson" key={lesson.id}><i>{lesson.lessonType === "video" ? "▶" : "◇"}</i><span><b>{lesson.title}</b><small>{human(lesson.lessonType)} · {human(lesson.status)}{lesson.previewAvailable ? " · Preview" : ""}</small></span><em>{lesson.durationMs ? `${Math.ceil(lesson.durationMs / 60000)} min` : "—"}</em>{canEdit && lesson.status === "draft" && <button className="csReadyLesson" type="button" disabled={Boolean(working) || (lesson.lessonType === "video" && !lesson.videoAssetId)} onClick={() => void perform(`ready-${lesson.id}`, `/api/academy-studio/lessons/${encodeURIComponent(lesson.id)}`, { expectedVersion: lesson.version, expectedCourseVersion: selected.version, title: lesson.title, description: lesson.description, lessonType: lesson.lessonType, articleBody: lesson.articleBody, durationMinutes: lesson.durationMs ? Math.ceil(lesson.durationMs / 60000) : 0, previewAvailable: lesson.previewAvailable, status: "ready" }, "The lesson is ready for course review.", "PATCH")}>{lesson.lessonType === "video" && !lesson.videoAssetId ? "Protected video required" : "Mark ready"}</button>}</div>)}</article>)}
      </section>
      {selected.status === "draft" && canEdit ? <div><form className="csPanel csForm" onSubmit={addModule}><header><div><p>STRUCTURE</p><h2>Add a module</h2></div></header><label>Module title<input name="title" required maxLength={140} /></label><label>Summary<textarea name="summary" maxLength={600} rows={2} /></label><button disabled={working === "module"}>Add module</button></form>
        <form className="csPanel csForm" onSubmit={addLesson}><header><div><p>LESSON BUILDER</p><h2>Add a lesson</h2></div></header><label>Module<select name="moduleId" required><option value="">Choose a module</option>{modules.map((module) => <option key={module.id} value={module.id}>{module.title}</option>)}</select></label><label>Lesson title<input name="title" required maxLength={140} /></label><label>Description<textarea name="description" maxLength={1200} rows={3} /></label><div className="csFormGrid"><label>Format<select name="lessonType" defaultValue="video"><option value="video">Video</option><option value="article">Article</option></select></label><label>Minutes<input name="durationMinutes" type="number" min="1" max="600" /></label></div><label>Article text <small>For article lessons only</small><textarea name="articleBody" maxLength={20000} rows={4} /></label><label className="csCheck"><input name="previewAvailable" type="checkbox" /> Make this an explicitly approved free preview</label><button disabled={working === "lesson" || modules.length === 0}>Add private lesson</button><p className="csFootnote">Dedicated protected lesson-video intake is kept separate from public official-channel media. No video is exposed by creating this lesson.</p></form></div> : <p className="csLocked">{selected.status === "draft" ? "Your role has read-only access to this curriculum." : "The curriculum is locked while it is in review or published."}</p>}
    </div>}
  </>;
}

function selectedCourseId(course: Course | null) { return course?.id ?? ""; }

function Review({ selected, modules, lessons, isOwner, commerce, perform, working }: { selected: Course | null; modules: Module[]; lessons: Lesson[]; isOwner: boolean; commerce: Payload["commerce"]; perform: Perform; working: string }) {
  if (!selected) return <Empty title="Choose a course to review" copy="The review gate applies to one exact curriculum at a time." />;
  const canSubmit = roleCanSubmit(selected.role);
  const checks = [
    ["Instructor assigned and approved", Boolean(selected.instructorChannelId && selected.instructorProfileStatus === "approved")],
    ["Course promise and full description", selected.shortDescription.length >= 20 && selected.description.length >= 40],
    ["Learning outcomes and audience", selected.outcomes.length > 0 && selected.audience.length >= 10],
    ["At least one module and lesson", modules.length > 0 && lessons.length > 0],
    ["Every lesson marked ready", lessons.length > 0 && lessons.every((lesson) => lesson.status === "ready")],
    ["Paid price configured", selected.accessModel === "free" || Boolean(selected.priceMinor && selected.currency)],
  ] as const;
  const ready = checks.every(([, pass]) => pass);
  const exactTestCheckout = selected.accessModel === "paid"
    && commerce.paidPublicationEnabled
    && selected.commerce?.status === "active"
    && selected.commerce.mode === "test"
    && selected.commerce.currency === "USD"
    && selected.commerce.priceMinor === selected.priceMinor;
  const submit = async (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); const form = new FormData(event.currentTarget); await perform("submit", `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/submit`, { expectedVersion: selected.version, rightsConfirmed: form.get("rightsConfirmed") === "on" }, "The exact course snapshot is now awaiting TNGO owner review."); };
  return <div className="csReviewGrid"><section className="csPanel"><header><div><p>RELEASE READINESS</p><h2>{selected.title}</h2></div><i className={`csPill ${selected.status}`}>{human(selected.status)}</i></header>{checks.map(([label, pass]) => <div className={`csCheckRow ${pass ? "pass" : ""}`} key={label}><span>{label}</span><b>{pass ? "READY" : "NEEDED"}</b></div>)}
    <div className="csCommerce"><b>STRIPE TEST CHECKOUT</b><span>{selected.accessModel === "free" ? "Not required for this free course" : exactTestCheckout ? "Active for this exact course price" : commerce.paidPublicationEnabled ? "Ready for owner activation" : "Test credentials or webhook switch required"}</span><p>Test mode only. It uses Stripe-hosted checkout and cannot make a real charge. Course publication and checkout activation remain separate owner decisions.</p>
      {isOwner && selected.accessModel === "paid" && selected.commerce?.status === "active" && <button className="quiet" type="button" disabled={Boolean(working)} onClick={() => void perform(`commerce-${selected.id}`, `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/commerce`, { action: "suspend", expectedCourseVersion: selected.version, expectedCommerceVersion: selected.commerce?.version ?? null }, "Stripe test checkout is suspended for this course.")}>Suspend test checkout</button>}
      {isOwner && selected.accessModel === "paid" && selected.commerce?.status !== "active" && <button type="button" disabled={Boolean(working) || !commerce.paidPublicationEnabled} onClick={() => void perform(`commerce-${selected.id}`, `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/commerce`, { action: "activate", expectedCourseVersion: selected.version, expectedCommerceVersion: selected.commerce?.version ?? null }, "Stripe test checkout is active for this exact USD course price.")}>Activate test checkout</button>}
    </div>
  </section><section className="csPanel csRelease"><header><div><p>EDITORIAL CONTROL</p><h2>Exact review. Deliberate release.</h2></div></header>
    {selected.status === "draft" && (canSubmit ? <form onSubmit={submit}><p>Submitting locks a tamper-evident snapshot of the brief, modules and lessons. Any requested change returns the course to draft.</p><label className="csCheck"><input name="rightsConfirmed" type="checkbox" required /> I confirm TNGO has the rights and permissions required to review this course material.</label><button disabled={!ready || working === "submit"}>{working === "submit" ? "Submitting…" : "Submit exact course for review"}</button></form> : <p>Your role can review this draft but cannot submit it for owner approval.</p>)}
    {selected.status === "pending_review" && <><p>The course is locked while the TNGO owner reviews the submitted snapshot.</p>{isOwner && <div className="csActionGrid"><button className="approve" disabled={Boolean(working)} onClick={() => void perform("approve", `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/review`, { action: "approve", expectedVersion: selected.version }, "The reviewed course is approved but not yet public.")}>Approve course</button><button className="quiet" disabled={Boolean(working)} onClick={() => void perform("changes", `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/review`, { action: "request_changes", expectedVersion: selected.version }, "The course is back in draft for requested changes.")}>Request changes</button></div>}</>}
    {selected.status === "approved" && <>{selected.accessModel === "paid" && !exactTestCheckout ? <div className="csHold"><b>APPROVED · RELEASE HELD</b><span>Activate the exact Stripe test checkout terms before publishing. The course remains private.</span></div> : isOwner ? <button className="publish" disabled={Boolean(working)} onClick={() => void perform("publish", `/api/academy-studio/courses/${encodeURIComponent(selected.id)}/review`, { action: "publish", expectedVersion: selected.version }, "The approved course is now published in TNGO Academy.")}>Publish approved course</button> : <p>Owner publication is required.</p>}</>}
    {selected.status === "published" && <div className="csHold live"><b>LIVE IN ACADEMY</b><span>Published from the approved snapshot. Automatic syndication remains off.</span></div>}
  </section></div>;
}

function Instructors({ data, perform, working }: { data: Payload; perform: Perform; working: string }) {
  return <><section className="csInstructorLead"><div><p>STANDARD INSTRUCTOR TEMPLATE</p><h2>Professional on day one.</h2><span>Every approved instructor receives the same course structure, artwork specifications, private review path and economic standard.</span></div>{data.isOwner && <a href="/studio/brand-access">Create or invite an instructor ↗</a>}</section>
    <section className="csPanel"><header><div><p>VERIFIED INSTRUCTOR PIPELINE</p><h2>Instructor studios</h2></div><span>{data.instructors.length} workspaces</span></header>
      {data.instructors.length === 0 ? <Empty title="No instructor studios yet" copy="Create an Instructor workspace from Channel Access, then verify the real person and credentials here." /> : <div className="csInstructorGrid">{data.instructors.map((item) => <article key={item.channelId}>
        <div className="csAvatar">{item.name.slice(0,2).toUpperCase()}</div>
        <span><b>{item.displayName || item.name}</b><small>{item.headline || "Profile awaiting detail"}</small></span>
        <i className={`csPill ${item.profileStatus || "pending"}`}>{human(item.profileStatus || item.verificationStatus)}</i>
        {item.profileStatus === "approved" && <a href={`/instructors/${encodeURIComponent(item.slug)}`}>View public teaching profile ↗</a>}
        {data.isOwner && item.profileStatus !== "approved" && <form className="csForm" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void perform(`instructor-${item.channelId}`, `/api/academy-studio/instructors/${encodeURIComponent(item.channelId)}/review`, {
            action: "approve", displayName: form.get("displayName"), headline: form.get("headline"),
          }, `${item.name}'s reviewed teaching profile is approved. Course publication remains a separate review.`);
        }}>
          <label>Public display name<input name="displayName" defaultValue={item.displayName || item.name} minLength={2} maxLength={120} required /></label>
          <label>Teaching introduction<input name="headline" defaultValue={item.headline || ""} maxLength={240} /></label>
          <label><input type="checkbox" required /> I reviewed this instructor&#39;s identity, credentials and public profile details.</label>
          <button disabled={Boolean(working)}>Approve reviewed instructor</button>
        </form>}
      </article>)}</div>}
    </section></>;
}

function Marketing({ data, perform, working }: { data: Payload; perform: Perform; working: string }) {
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const succeeded = await perform(
      "opportunity",
      "/api/academy-studio/opportunities",
      {
        title: form.get("title"),
        description: form.get("description"),
        opportunityType: form.get("opportunityType"),
        placementKey: form.get("placementKey"),
        academyChannelId: form.get("academyChannelId") || null,
        courseId: form.get("courseId") || null,
      },
      "The opportunity was saved as a private draft. No brand was assigned or activated.",
    );
    if (succeeded) formElement.reset();
  };

  return <div className="csMarketingGrid">
    <section className="csPanel">
      <header><div><p>ACADEMY PARTNERSHIPS</p><h2>Visible opportunity, separate influence.</h2></div><span>{data.opportunities.length} placements</span></header>
      <p className="csIntro">Brands can see where support and equipment integrations are available. Sponsorship never purchases curriculum approval, a rating or editorial featuring.</p>
      {data.opportunities.length === 0 ? <Empty title="No opportunities created" copy="Create a real availability only when TNGO intends to offer it." /> : data.opportunities.map((item) => {
        const workingKey = `open-opportunity-${item.id}`;
        return <article className="csOpportunity" key={item.id}>
          <div><span>{human(item.opportunityType)}</span><h3>{item.title}</h3><p>{item.description}</p><small>{item.brandName ? `Reserved for ${item.brandName}` : "No brand assigned"}</small></div>
          <div className="csOpportunityActions">
            <i className={`csPill ${item.status}`}>{human(item.status)}</i>
            {data.isOwner && item.status === "draft" && <button className="csReadyLesson" type="button" disabled={Boolean(working)} onClick={() => void perform(workingKey, `/api/academy-studio/opportunities/${encodeURIComponent(item.id)}`, { action: "open", expectedVersion: item.version }, "The opportunity is now open to brands. No brand was assigned, reserved or activated.", "PATCH")}>{working === workingKey ? "Opening…" : "Open to brands"}</button>}
          </div>
        </article>;
      })}
    </section>
    {data.isOwner && <form className="csPanel csForm" onSubmit={create}>
      <header><div><p>OWNER CONTROLLED</p><h2>Add an opportunity</h2></div><span>No auto-activation</span></header>
      <label>Title<input name="title" required maxLength={140} /></label>
      <label>Description<textarea name="description" required maxLength={1200} rows={5} /></label>
      <div className="csFormGrid">
        <label>Type<select name="opportunityType"><option value="presented_by">Presenting partner</option><option value="sponsorship">Supporting partner</option><option value="resource_offer">Equipment or range integration</option></select></label>
        <label>Placement key<input name="placementKey" required pattern="[a-z0-9_\-]{3,80}" placeholder="academy_launch_partner" /></label>
        <label>Academy channel<select name="academyChannelId" defaultValue=""><option value="">Academy-wide</option>{data.academyChannels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}</select></label>
        <label>Course<select name="courseId" defaultValue=""><option value="">Not course-specific</option>{data.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}</select></label>
      </div>
      <p className="csFootnote">Every new opportunity starts as a private draft. Opening it to brands is a separate owner action and never assigns or activates a brand.</p>
      <button disabled={working === "opportunity"}>{working === "opportunity" ? "Saving…" : "Save private draft"}</button>
    </form>}
  </div>;
}

function Empty({ title, copy }: { title: string; copy: string }) { return <div className="csEmpty"><b>◇</b><span><strong>{title}</strong><small>{copy}</small></span></div>; }

function Uploads({ selected, lessons, previewAvailable, setArea }: { selected: Course | null; lessons: Lesson[]; previewAvailable: boolean; setArea: (area: Area) => void }) {
  return <section className="csPanel csForm">
    <header><div><p>COURSE MEDIA</p><h2>{selected?.title ?? "Choose a course first"}</h2></div></header>
    <p>Each file has one destination. Course covers, trailers and lesson videos stay separate.</p>
    {!selected && <button type="button" onClick={() => setArea("courses")}>Choose or create a course →</button>}
    <div className="csFormGrid">
      <article><h3>Course cover</h3><p>The image shown on the course card and introduction.</p><p className="csFootnote">Placeholder · course artwork upload is awaiting integration.</p></article>
      <article><h3>Course trailer</h3><p>The introduction viewers watch before starting the lessons.</p><p className="csFootnote">Placeholder · trailer attachment and playback are awaiting integration.</p></article>
    </div>
    <article><h3>Lesson videos</h3><p>One video per lesson. Create and name the lessons before adding their media.</p>
      {lessons.length ? <ol>{lessons.map((lesson) => <li key={lesson.id}>{lesson.title} · {lesson.lessonType === "video" ? "Video upload awaiting integration" : "Article — edit its text in Lessons & modules"}</li>)}</ol> : <p>No lessons have been added to this course.</p>}
      <button type="button" onClick={() => setArea("curriculum")}>Open Lessons & modules →</button>
    </article>
    <article><h3>Essentials & Recommended Tools</h3><p>Add required preparation and optional equipment in your course details. These sections save with the course and populate its pages automatically.</p><button type="button" onClick={() => setArea("courses")}>Edit course details →</button></article>
    {previewAvailable && <Link href="/academy/course-preview">Try the course layout with files from your computer →</Link>}
    <p className="csFootnote">Live course-media upload is not enabled by these placeholders. A local preview does not upload, approve or publish a file.</p>
  </section>;
}
