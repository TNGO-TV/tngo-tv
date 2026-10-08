"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { useCustomerSessionEnabled } from "../../account/account-panel";
import "./operations-panel.css";

type SourceKind = "distribution_plan" | "editorial_draft" | "partner_message" | "newsletter_audience";
type Target = "social.post" | "marketing.campaign" | "mailing.mailing";
type Workflow = { id: string; label: string; summary: string; audience: string; target: string; version: 1; preparationSupported: boolean; href: "/course-studio" | null };
type Source = { kind: SourceKind; id: string; version: number; sha256: string; label: string; workflowIds: string[]; target: Target; accountReadiness: "ready" | "needs_configuration" | "not_applicable" };
type Receipt = { id: string; workflowId: string; workflowVersion: 1; sourceKind: SourceKind; sourceId: string; sourceVersion: number; sourceSha256: string; target: Target; state: "inactive"; preparedAt: string; remoteConfirmation: "not_requested" };
type Dashboard = {
  organizationId: "org_tngo"; companyId: 1; siteId: 1; preparationScope: string;
  workflows: Workflow[]; sources: Source[]; receipts: Receipt[];
  readiness: { bridge: "configured" | "needs_configuration"; capabilities: { state: "unknown" | "fresh" | "stale" | "failed"; observedAt: string | null; modules: string[] }; remoteConfirmation: "not_requested" };
};
type Command = { action: "prepare"; preparationScope: string; workflowId: string; workflowVersion: 1; sourceKind: SourceKind; sourceId: string; sourceVersion: number; sourceSha256: string; target: Target };
type Attempt = { body: Command; state: "uncertain" | "accepted" | "rejected" };
type Operation = { phase: "load" | "prepare" | "verify"; controller: AbortController; timer: ReturnType<typeof setTimeout> | null };
const endpoint = "/api/studio/odoo-operations";
const kinds = ["distribution_plan", "editorial_draft", "partner_message", "newsletter_audience"];
const targets = ["social.post", "marketing.campaign", "mailing.mailing"];
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const shortText = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 4096;
const id = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/.test(value);
const hash = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const version = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const date = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const sourceKey = (value: Source) => JSON.stringify([value.kind, value.id, value.version, value.sha256]);
function validReceipt(value: unknown): value is Receipt {
  return object(value) && id(value.id) && id(value.workflowId) && value.workflowVersion === 1
    && kinds.includes(String(value.sourceKind)) && id(value.sourceId) && version(value.sourceVersion)
    && hash(value.sourceSha256) && targets.includes(String(value.target)) && value.state === "inactive"
    && date(value.preparedAt) && value.remoteConfirmation === "not_requested";
}
function dashboard(value: unknown): Dashboard | null {
  if (!object(value) || value.organizationId !== "org_tngo" || value.companyId !== 1 || value.siteId !== 1
    || !hash(value.preparationScope) || !Array.isArray(value.workflows) || value.workflows.length > 9
    || !Array.isArray(value.sources) || value.sources.length > 300 || !Array.isArray(value.receipts) || value.receipts.length > 100
    || !object(value.readiness) || !["configured", "needs_configuration"].includes(String(value.readiness.bridge))
    || value.readiness.remoteConfirmation !== "not_requested" || !object(value.readiness.capabilities)) return null;
  const capability = value.readiness.capabilities;
  if (!["unknown", "fresh", "stale", "failed"].includes(String(capability.state))
    || !(capability.observedAt === null || date(capability.observedAt))
    || !Array.isArray(capability.modules) || capability.modules.length > 100 || !capability.modules.every(id)) return null;
  for (const item of value.workflows) {
    if (!object(item) || !id(item.id) || !shortText(item.label) || !shortText(item.summary)
      || !["creator", "brand", "academy"].includes(String(item.audience)) || !shortText(item.target)
      || item.version !== 1 || typeof item.preparationSupported !== "boolean"
      || (item.href !== null && item.href !== "/course-studio")) return null;
  }
  const workflowIds = value.workflows.map(item => item.id);
  if (new Set(workflowIds).size !== workflowIds.length) return null;
  for (const item of value.sources) {
    if (!object(item) || !kinds.includes(String(item.kind)) || !id(item.id) || !version(item.version) || !hash(item.sha256)
      || !shortText(item.label) || !targets.includes(String(item.target))
      || !["ready", "needs_configuration", "not_applicable"].includes(String(item.accountReadiness))
      || !Array.isArray(item.workflowIds) || item.workflowIds.length > 9 || !item.workflowIds.every(key => workflowIds.includes(key))) return null;
  }
  if (new Set((value.sources as Source[]).map(sourceKey)).size !== value.sources.length || !value.receipts.every(validReceipt)) return null;
  return value as Dashboard;
}
const moduleLabels: Record<string, string> = { social: "Social Marketing", marketing_automation: "Marketing Automation", mass_mailing: "Email Marketing", website_slides: "eLearning" };
const capabilityLabels = { unknown: "Module status is not verified", fresh: "Current module evidence is available", stale: "Module evidence needs refreshing", failed: "The latest module check failed" };

export function OdooOperationsPanel() {
  const sessionEnabled = useCustomerSessionEnabled();
  return sessionEnabled ? <ClerkOperationsPanel /> : <OperationsWorkspace />;
}

function ClerkOperationsPanel() {
  const { isLoaded, isSignedIn, userId, sessionId } = useAuth();
  if (!isLoaded) return <p role="status">Checking your account…</p>;
  if (!isSignedIn || !userId || !sessionId) return <p role="status">Owner access is required to prepare workflows.</p>;
  return <OperationsWorkspace key={JSON.stringify([userId, sessionId])} />;
}

function OperationsWorkspace() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [workflowId, setWorkflowId] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [busy, setBusy] = useState<Operation["phase"] | null>("load");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState<Attempt | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const active = useRef<Operation | null>(null);
  const begin = useCallback((phase: Operation["phase"]) => {
    if (active.current) return null;
    const operation: Operation = { phase, controller: new AbortController(), timer: null };
    active.current = operation; setBusy(phase); setError(""); setNotice("");
    operation.timer = setTimeout(() => {
      if (active.current !== operation) return;
      active.current = null; operation.controller.abort(); setBusy(null);
      setError(operation.phase === "prepare" ? "The preparation result is unconfirmed. Retry the same request." : "Workflow status could not be checked in time. Refresh to try again.");
    }, 15000);
    return operation;
  }, []);
  const finish = useCallback((operation: Operation) => {
    if (operation.timer !== null) clearTimeout(operation.timer);
    if (active.current === operation) { active.current = null; setBusy(null); }
  }, []);
  const read = useCallback(async (operation: Operation) => {
    const response = await fetch(endpoint, { cache: "no-store", redirect: "error", signal: operation.controller.signal, headers: { accept: "application/json" } });
    const value = dashboard(await response.json().catch(() => null));
    if (active.current !== operation) return null;
    if (response.status === 401 || response.status === 403) throw new Error("Owner access is required to prepare workflows.");
    if (!response.ok || !value) throw new Error("Workflow status could not be loaded safely. Refresh to try again.");
    return value;
  }, []);
  const apply = useCallback((value: Dashboard) => {
    setData(value);
    if (attempt.current?.state !== "uncertain") { attempt.current = null; setPending(null); }
  }, []);
  const load = useCallback(async () => {
    const operation = begin("load"); if (!operation) return;
    setData(null);
    try { const value = await read(operation); if (value) apply(value); }
    catch (reason) { if (active.current === operation) setError(reason instanceof Error ? reason.message : "Workflow status is unavailable."); }
    finally { finish(operation); }
  }, [begin, read, apply, finish]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => { const operation = active.current; active.current = null; attempt.current = null; if (operation) { operation.controller.abort(); if (operation.timer !== null) clearTimeout(operation.timer); } };
  }, [load]);
  const workflows = data?.workflows.filter(item => item.preparationSupported) ?? [];
  const workflow = workflows.find(item => item.id === workflowId) ?? workflows[0];
  const sources = data?.sources.filter(item => item.workflowIds.includes(workflow?.id ?? "")) ?? [];
  const source = sources.find(item => sourceKey(item) === sourceId) ?? sources[0];
  const prepare = async () => {
    if (busy || (pending && pending.state !== "uncertain")) return;
    let request = attempt.current;
    if (!request) {
      if (!data || !workflow || !source) return;
      request = { state: "uncertain", body: { action: "prepare", preparationScope: data.preparationScope, workflowId: workflow.id, workflowVersion: 1, sourceKind: source.kind, sourceId: source.id, sourceVersion: source.version, sourceSha256: source.sha256, target: source.target } };
    }
    const operation = begin("prepare"); if (!operation) return;
    attempt.current = request; setPending(request);
    try {
      const response = await fetch(endpoint, { method: "POST", cache: "no-store", redirect: "error", signal: operation.controller.signal, headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(request.body) });
      if (active.current !== operation) return;
      if (response.status >= 400 && response.status < 500) {
        attempt.current = { ...request, state: "rejected" }; setPending(attempt.current); setData(null);
        throw new Error(response.status === 409 ? "The source or account changed. Refresh before preparing a new draft." : "This preparation was not accepted. Refresh to check your access and source.");
      }
      const value: unknown = await response.json().catch(() => null);
      if (active.current !== operation) return;
      if (!response.ok || !object(value) || typeof value.replayed !== "boolean" || !validReceipt(value.receipt)) throw new Error("The preparation result is unconfirmed. Retry the same request.");
      const receipt = value.receipt;
      if (["workflowId", "workflowVersion", "sourceKind", "sourceId", "sourceVersion", "sourceSha256", "target"].some(key => receipt[key as keyof Receipt] !== request.body[key as keyof Command])) throw new Error("The preparation result is unconfirmed. Retry the same request.");
      attempt.current = { ...request, state: "accepted" }; setPending(attempt.current); setData(null);
      operation.phase = "verify"; setBusy("verify");
      const current = await read(operation);
      if (current) { apply(current); setNotice("The inactive draft was recorded here. Current workflow status is shown below."); }
    } catch (reason) { if (active.current === operation) setError(reason instanceof Error ? reason.message : "The preparation result could not be confirmed."); }
    finally { finish(operation); }
  };
  return <section className="odooOperations" aria-labelledby="odoo-operations-heading">
    <div className="odooOperationsHeading"><div><h2 id="odoo-operations-heading">Inactive workflow drafts</h2><p>Prepare an existing TNGo source for a workflow. Remote creation has not been requested.</p></div><button type="button" disabled={Boolean(busy)} onClick={() => void load()}>Refresh workflows</button></div>
    {busy && <p role="status">{busy === "prepare" ? "Recording inactive draft…" : busy === "verify" ? "Checking current workflow status…" : "Loading workflow status…"}</p>}
    {error && <p className="odooOperationsNotice" role="alert">{error}</p>}
    {notice && <p className="odooOperationsNotice" role="status">{notice}</p>}
    {data && <>
      <dl className="odooOperationsReadiness"><div><dt>Modules</dt><dd>{capabilityLabels[data.readiness.capabilities.state]}{data.readiness.capabilities.observedAt && <span> · {new Date(data.readiness.capabilities.observedAt).toLocaleString()}</span>}</dd></div><div><dt>Bridge settings</dt><dd>{data.readiness.bridge === "configured" ? "Settings present; remote delivery is unverified" : "Configuration needed"}</dd></div><div><dt>Remote campaign</dt><dd>Not requested</dd></div></dl>
      {data.readiness.capabilities.modules.length > 0 && <p>Reported modules: {data.readiness.capabilities.modules.map(name => moduleLabels[name] ?? name).join(", ")}</p>}
      {!pending && <div className="odooOperationsForm"><label>Workflow<select value={workflow?.id ?? ""} disabled={Boolean(busy || !workflows.length)} onChange={event => { setWorkflowId(event.target.value); setSourceId(""); }}>{workflows.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        {workflow && <p>{workflow.summary}</p>}
        {sources.length > 0 ? <><label>Existing source<select value={source ? sourceKey(source) : ""} disabled={Boolean(busy)} onChange={event => setSourceId(event.target.value)}>{sources.map(item => <option key={sourceKey(item)} value={sourceKey(item)}>{item.label} · version {item.version}</option>)}</select></label><p>{source?.accountReadiness === "needs_configuration" ? "Destination setup needs attention. You can still prepare an inactive draft here." : source?.accountReadiness === "ready" ? "Local destination checks passed. Remote connectivity is unverified." : "This draft does not require a connected social account."}</p><button type="button" className="odooOperationsPrepare" disabled={Boolean(busy)} onClick={() => void prepare()}>Prepare inactive draft</button></> : <p>No eligible existing source is available for this workflow.</p>}
      </div>}
      <div className="odooOperationsReceipts"><h3>Saved inactive drafts</h3>{data.receipts.length ? <ul>{data.receipts.map(item => <li key={item.id}>{data.workflows.find(candidate => candidate.id === item.workflowId)?.label ?? "Workflow draft"} · source version {item.sourceVersion} · inactive <span>{new Date(item.preparedAt).toLocaleString()}</span></li>)}</ul> : <p>No local preparation receipts are available.</p>}</div>
      <div className="odooOperationsAcademy">{data.workflows.filter(item => !item.preparationSupported && item.href).map(item => <a key={item.id} href={item.href!}>{item.label} in Course Studio</a>)}</div>
    </>}
    {pending?.state === "uncertain" && <button type="button" disabled={Boolean(busy)} onClick={() => void prepare()}>Retry same preparation</button>}
  </section>;
}
