"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import "./course-odoo-panel.css";

type CatalogStatus = "fresh" | "missing" | "stale" | "refresh_failed" | "invalid" | "unavailable";
type AttachmentStatus = "current" | "source_missing" | "restricted" | "catalog_unavailable" | "mapping_conflict";
type Attachment = { odooCourseId: number; origin: "owner" | "catalog"; linkedSequence: number | null; linkedAt: string | null; status: AttachmentStatus };
type CourseRecord = {
  course: { id: string; title: string; slug: string; status: string; version: number; studioPath: string; publicPath: string | null };
  catalog: { status: CatalogStatus; sequence: number | null; updatedAt: string | null; moduleReadiness: "unknown" };
  attachment: Attachment | null;
  sourceCourses: Array<{ id: number; title: string; courseType: "training" | "documentation" }>;
  sourceCoursesTruncated: boolean;
  sourceCourseCount: number;
  externalRecordPath: null;
};
class RecordPanelError extends Error {}

type AttachInput = { odooCourseId: number; expectedSequence: number };
type Operation = { kind: "load" | "attach"; controller: AbortController; timer: ReturnType<typeof setTimeout> | null };

const catalogLabels: Record<CatalogStatus, string> = {
  fresh: "Catalogue up to date", missing: "No Odoo catalogue received", stale: "Catalogue update needed",
  refresh_failed: "Latest catalogue update failed", invalid: "Catalogue needs attention", unavailable: "Catalogue unavailable",
};
const attachmentLabels: Record<AttachmentStatus, string> = {
  current: "Attached record available", source_missing: "Attached record is missing from the catalogue",
  restricted: "Attached record details are restricted", catalog_unavailable: "Attached record cannot be checked right now",
  mapping_conflict: "Course attachment needs review",
};
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 4096 && !/[\u0000-\u001f\u007f]/.test(value);
const timestamp = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
function nativePath(value: unknown, kind: "studio" | "public"): value is string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value, "https://tngotv.com");
    return url.origin === "https://tngotv.com" && (kind === "studio" ? url.pathname === "/course-studio" : /^\/academy\/courses\/[a-z0-9_-]+$/i.test(url.pathname) && !url.search && !url.hash);
  } catch { return false; }
}
function readRecord(value: unknown, courseId: string): CourseRecord | null {
  if (!object(value) || !object(value.course) || !object(value.catalog)) return null;
  const { course, catalog, attachment, sourceCourses } = value;
  if (course.id !== courseId || !nonempty(course.title) || !nonempty(course.slug) || !nonempty(course.status) || !positive(course.version)
    || !nativePath(course.studioPath, "studio") || course.studioPath !== `/course-studio?course=${encodeURIComponent(courseId)}`
    || !(course.publicPath === null || (nativePath(course.publicPath, "public") && course.publicPath === `/academy/courses/${encodeURIComponent(course.slug)}`))
    || typeof catalog.status !== "string" || !Object.hasOwn(catalogLabels, catalog.status)
    || !(catalog.sequence === null || positive(catalog.sequence)) || !(catalog.updatedAt === null || timestamp(catalog.updatedAt))
    || catalog.moduleReadiness !== "unknown" || value.externalRecordPath !== null
    || (catalog.status === "fresh" && (!positive(catalog.sequence) || !timestamp(catalog.updatedAt)))
    || !Array.isArray(sourceCourses) || sourceCourses.length > 100 || typeof value.sourceCoursesTruncated !== "boolean"
    || !Number.isSafeInteger(value.sourceCourseCount) || Number(value.sourceCourseCount) < sourceCourses.length) return null;
  const ids = new Set<number>();
  for (const row of sourceCourses) {
    if (!object(row) || !positive(row.id) || ids.has(row.id) || !nonempty(row.title) || (row.courseType !== "training" && row.courseType !== "documentation")) return null;
    ids.add(row.id);
  }
  if (catalog.status !== "fresh" && sourceCourses.length > 0) return null;
  if (attachment !== null) {
    if (!object(attachment) || !positive(attachment.odooCourseId) || (attachment.origin !== "owner" && attachment.origin !== "catalog")
      || typeof attachment.status !== "string" || !Object.hasOwn(attachmentLabels, attachment.status)) return null;
    if (attachment.origin === "owner" ? !positive(attachment.linkedSequence) || !timestamp(attachment.linkedAt) : attachment.linkedSequence !== null || attachment.linkedAt !== null) return null;
  }
  return value as CourseRecord;
}

/** Parent supplies the verified current owner identity; the API enforces ownership. */
export function CourseOdooPanel({ courseId, ownerIdentity }: { courseId: string; ownerIdentity: string }) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/.test(courseId) || !ownerIdentity.trim()) return <section className="csPanel csOdoo"><h2>Odoo course record</h2><p role="alert">Select a course using an owner account to view its Odoo record.</p></section>;
  return <OdooAttachment key={`${ownerIdentity}:${courseId}`} courseId={courseId} />;
}

function OdooAttachment({ courseId }: { courseId: string }) {
  const [data, setData] = useState<CourseRecord | null>(null);
  const [busy, setBusy] = useState<Operation["kind"] | null>("load");
  const [selection, setSelection] = useState("");
  const [pending, setPending] = useState<AttachInput | null>(null);
  const [mustReload, setMustReload] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = useRef<Operation | null>(null);
  const endpoint = `/api/academy-studio/courses/${encodeURIComponent(courseId)}/odoo`;

  const begin = useCallback((kind: Operation["kind"]) => {
    if (current.current) return null;
    const operation: Operation = { kind, controller: new AbortController(), timer: null };
    current.current = operation;
    setBusy(kind); setError(""); setNotice("");
    operation.timer = setTimeout(() => {
      if (current.current !== operation) return;
      current.current = null; operation.controller.abort(); setBusy(null);
      setError(kind === "attach" ? "The attachment request timed out. Its result is unconfirmed. Retry the same attachment or reload the catalogue to check." : "The catalogue request timed out. Retry to check the latest course records.");
    }, 15000);
    return operation;
  }, []);
  const finish = useCallback((operation: Operation) => {
    if (operation.timer !== null) clearTimeout(operation.timer);
    if (current.current === operation) { current.current = null; setBusy(null); }
  }, []);
  const load = useCallback(async () => {
    const operation = begin("load");
    if (!operation) return;
    setData(null); setPending(null); setSelection(""); setMustReload(false);
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: operation.controller.signal, headers: { accept: "application/json" } });
      const record = readRecord(await response.json().catch(() => null), courseId);
      if (current.current !== operation) return;
      if (response.status === 401 || response.status === 403) throw new RecordPanelError("An authorized owner account is required. Sign in with that account, then reload the catalogue.");
      if (!response.ok || !record) throw new RecordPanelError("Course records could not be loaded safely. Retry the catalogue.");
      setData(record);
    } catch (reason) {
      if (current.current === operation) setError(reason instanceof RecordPanelError ? reason.message : "Course records could not be loaded. Retry the catalogue.");
    } finally { finish(operation); }
  }, [begin, courseId, endpoint, finish]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => {
      const operation = current.current;
      current.current = null;
      if (operation) { operation.controller.abort(); if (operation.timer !== null) clearTimeout(operation.timer); }
    };
  }, [load]);

  const cancel = () => {
    const operation = current.current;
    if (!operation) return;
    current.current = null; operation.controller.abort();
    if (operation.timer !== null) clearTimeout(operation.timer);
    setBusy(null);
    setError(operation.kind === "attach" ? "The request was cancelled. The attachment result is unconfirmed. Retry the same attachment or reload the catalogue to check." : "Loading cancelled. Retry the catalogue when ready.");
  };
  const attach = async () => {
    if (!data || busy || mustReload) return;
    const sourceId = data.attachment?.origin === "catalog" ? data.attachment.odooCourseId : Number(selection);
    const input = pending ?? (data.catalog.status === "fresh" && positive(data.catalog.sequence) && (data.sourceCourses.some(row => row.id === sourceId) || (data.attachment?.origin === "catalog" && data.attachment.status === "current"))
      ? { odooCourseId: sourceId, expectedSequence: data.catalog.sequence } : null);
    if (!input || (data.attachment && (data.attachment.origin !== "catalog" || data.attachment.status !== "current"))) return;
    const operation = begin("attach");
    if (!operation) return;
    setPending(input);
    try {
      const response = await fetch(endpoint, { method: "PUT", cache: "no-store", signal: operation.controller.signal, headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(input) });
      const record = readRecord(await response.json().catch(() => null), courseId);
      if (current.current !== operation) return;
      if (response.status === 409) { setMustReload(true); throw new RecordPanelError("The catalogue or course attachment changed. Reload the catalogue to review the current record before continuing."); }
      if (response.status === 401 || response.status === 403) { setMustReload(true); setData(null); throw new RecordPanelError("Owner access could not be confirmed. Sign in with an authorized owner account, then reload the catalogue."); }
      if (response.status >= 400 && response.status < 500) { setMustReload(true); throw new RecordPanelError("This attachment could not be accepted. Reload the catalogue to check the course and source record."); }
      if (!response.ok || !record || record.attachment?.odooCourseId !== input.odooCourseId || record.attachment.origin !== "owner") throw new RecordPanelError("The attachment result could not be confirmed. Retry the same attachment or reload the catalogue to check.");
      setData(record); setPending(null); setNotice("Odoo course record attached. Course publication and learner access are unchanged.");
    } catch (reason) {
      if (current.current === operation) setError(reason instanceof RecordPanelError ? reason.message : "The attachment result is unconfirmed. Retry the same attachment or reload the catalogue.");
    } finally { finish(operation); }
  };
  const available = data?.catalog.status === "fresh" && !data.attachment && data.sourceCourses.length > 0;
  const adoption = data?.attachment?.origin === "catalog" && data.attachment.status === "current" && data.catalog.status === "fresh";
  const headingId = `odoo-record-${courseId}`;
  return <section className="csPanel csOdoo" aria-labelledby={headingId}>
    <header><div><p>Owner connection</p><h2 id={headingId}>Odoo course record</h2></div><span>Private attachment</span></header>
    <p>Connect this TNGo course to its existing Odoo course record. Choose the exact record before attaching it.</p>
    {busy && <p role="status">{busy === "load" ? "Loading Odoo course records…" : "Attaching the selected Odoo record…"}</p>}
    {error && <p className="csOdooNotice" role="alert">{error}</p>}
    {notice && <p className="csOdooNotice" role="status">{notice}</p>}
    {data && <>
      <dl className="csOdooStatus"><div><dt>TNGo course</dt><dd>{data.course.title}</dd></div><div><dt>Catalogue</dt><dd>{catalogLabels[data.catalog.status]}</dd></div><div><dt>Last catalogue update</dt><dd>{data.catalog.updatedAt ? new Date(data.catalog.updatedAt).toLocaleString() : "Not available"}</dd></div></dl>
      {data.attachment ? <div className="csOdooAttachment"><h3>{attachmentLabels[data.attachment.status]}</h3><p>Odoo course #{data.attachment.odooCourseId} · {data.attachment.origin === "owner" ? "Attached by an owner" : "Linked in the Odoo catalogue"}</p>{data.attachment.status === "mapping_conflict" && <p>The owner attachment and catalogue mapping disagree. The existing attachment is preserved; review the mapping before continuing.</p>}<p>Existing attachments cannot be replaced or removed here.</p></div>
        : <p>No Odoo course record is attached to this TNGo course.</p>}
      {data.catalog.status !== "fresh" && <p>Record selection is unavailable until a current catalogue arrives. Reload to check again.</p>}
      {data.catalog.status === "fresh" && !data.attachment && !data.sourceCourses.length && <p>No eligible Odoo course records are available to attach.</p>}
      {available && <div className="csOdooChoice"><label htmlFor={`${headingId}-source`}>Odoo course record</label><select id={`${headingId}-source`} value={selection} disabled={Boolean(busy || pending)} onChange={event => setSelection(event.target.value)}><option value="">Choose an existing record</option>{data.sourceCourses.map(source => <option key={source.id} value={String(source.id)}>{source.title} · #{source.id} · {source.courseType === "training" ? "Course" : "Documentation"}</option>)}</select><p>Attaching does not copy lessons, publish the course or grant enrollment.</p></div>}
      {data.sourceCoursesTruncated && <p>Showing {data.sourceCourses.length} of {data.sourceCourseCount} eligible records. If the intended record is not listed, do not select another record.</p>}
      {adoption && <p>Confirm this existing catalogue link to save an owner attachment to the same record.</p>}
      <nav className="csOdooLinks" aria-label="TNGo course links"><a href={data.course.studioPath}>Open in Course Studio</a>{data.course.publicPath && <a href={data.course.publicPath}>View published TNGo course</a>}</nav>
    </>}
    <div className="csOdooActions">
      {(available || adoption || pending) && <button type="button" className="csOdooPrimary" disabled={Boolean(busy || mustReload || (!pending && !adoption && !selection))} onClick={() => void attach()}>{pending ? "Retry same attachment" : adoption ? "Confirm catalogue attachment" : "Attach selected record"}</button>}
      <button type="button" disabled={Boolean(busy)} onClick={() => void load()}>{data || pending ? "Reload catalogue" : "Retry catalogue"}</button>
      {busy && <button type="button" onClick={cancel}>Cancel request</button>}
    </div>
    <p className="csOdooFootnote">Odoo app availability is not confirmed by this catalogue. Your TNGo lessons, payments, learner access and progress keep their existing controls.</p>
  </section>;
}
