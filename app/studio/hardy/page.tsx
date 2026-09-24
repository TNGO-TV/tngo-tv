"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import "./hardy-studio.css";

type IntakeState = "loading" | "unconfigured" | "queued" | "running" | "paused" | "failed" | "completed";
type IntakeOverview = {
  configured: boolean;
  run: null | {
    id: string;
    status: Exclude<IntakeState, "loading" | "unconfigured">;
    cursor: number;
    failedItems: number;
  };
  itemStats: { total: number; copied: number; failed: number };
  items: Array<{
    sourceFileId: string;
    path: string;
    title: string;
    mimeType: string;
    byteSize: number;
    classification: string;
    collection: string;
    modelTags: string[];
    status: string;
  }>;
  manifest: {
    summary: {
      filesDiscovered: number;
      videos: number;
      images: number;
      failures: number;
      bytesDiscovered: number;
    };
  };
};

const sampleAnalytics = [
  ["Channel followers", "12.4K", "+8.2%"],
  ["Qualified views", "186K", "+14.6%"],
  ["Average completion", "68%", "+4.1%"],
  ["Owner-guide saves", "3,481", "+11.9%"],
] as const;

export default function HardyStudioPreview() {
  const [state, setState] = useState<IntakeState>("loading");
  const [runId, setRunId] = useState("");
  const [cursor, setCursor] = useState(0);
  const [working, setWorking] = useState(false);
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("Loading the durable Drive-intake state…");
  const [items, setItems] = useState<IntakeOverview["items"]>([]);
  const [manifestSummary, setManifestSummary] = useState<IntakeOverview["manifest"]["summary"]>({
    filesDiscovered: 0,
    videos: 0,
    images: 0,
    failures: 0,
    bytesDiscovered: 0,
  });

  const visible = useMemo(() => items.filter((item) => filter === "all" || item.classification === filter).slice(0, 12), [filter, items]);
  const classifications = useMemo(() => Array.from(new Set(items.map((item) => item.classification))), [items]);
  const progress = Math.round(cursor / Math.max(1, manifestSummary.filesDiscovered) * 100);

  const applyOverview = useCallback((overview: IntakeOverview) => {
    setItems(overview.items);
    setManifestSummary(overview.manifest.summary);
    if (!overview.configured || !overview.run) {
      setState("unconfigured");
      setRunId("");
      setCursor(0);
      setMessage("The verified manifest is ready to install as a private, persistent dry-run. No Drive mutation or publication is possible.");
      return;
    }
    setState(overview.run.status);
    setRunId(overview.run.id);
    setCursor(overview.run.cursor);
    const messages: Record<Exclude<IntakeState, "loading" | "unconfigured">, string> = {
      queued: "The durable run is prepared and waiting to start.",
      running: `Manifest classification is active at item ${overview.run.cursor}. The cursor survives page reloads.`,
      paused: `Paused safely at item ${overview.run.cursor}; the persistent cursor and deduplication keys are retained.`,
      failed: `The run stopped safely with ${overview.run.failedItems} failed item(s). Only failed work is eligible for retry.`,
      completed: `Persistent dry-run complete: ${overview.itemStats.total} items classified, zero Drive mutations and zero publications.`,
    };
    setMessage(messages[overview.run.status]);
  }, []);

  useEffect(() => {
    fetch("/api/studio/hardy-intake", { headers: { accept: "application/json" } })
      .then(async (response) => {
        const body = await response.json() as IntakeOverview & { message?: string };
        if (!response.ok) throw new Error(body.message ?? "The intake state is unavailable.");
        applyOverview(body);
      })
      .catch((error) => {
        setState("unconfigured");
        setMessage(error instanceof Error ? error.message : "The intake state is unavailable.");
      });
  }, [applyOverview]);

  const runAction = async (action: "prepare" | "start" | "advance" | "pause" | "resume" | "retry") => {
    setWorking(true);
    try {
      const response = await fetch("/api/studio/hardy-intake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, runId }),
      });
      const body = await response.json() as { overview?: IntakeOverview; message?: string };
      if (!response.ok || !body.overview) throw new Error(body.message ?? "The intake action failed safely.");
      applyOverview(body.overview);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The intake action failed safely.");
    } finally {
      setWorking(false);
    }
  };

  return <main className="hardyStudioShell">
    <aside className="hardyStudioRail">
      <Link className="studioBrand" href="/"><img src="/tngo-logo.png" alt="TNGo"/><span>TV</span></Link>
      <div className="hardyStudioChannel"><div className="hardyStudioMark"><img src="/hardy/hardy-logo-white.png" alt="Hardy — No Compromise"/></div><div><b>HARDY RIFLES</b><small>Verified Brand</small></div></div>
      <nav><a href="/studio">Platform overview</a><a className="current" href="#overview">Channel overview</a><a href="#intake">Drive intake</a><a href="#drafts">Draft library</a><a href="#analytics">Analytics preview</a><a href="#separation">Editorial separation</a></nav>
      <div className="hardyStudioRailFoot"><span>PRIVATE DEMO</span><small>Official channel workspace</small></div>
    </aside>

    <section className="hardyStudioMain">
      <header className="hardyStudioHeader" id="overview"><div><p>MANUFACTURER STUDIO · HARDY RIFLES</p><h1>Official channel control room</h1></div><div><Link href="/manufacturers/hardy-rifles">Open channel ↗</Link><span className="verifiedPill">✓ Verified Brand</span></div></header>
      <div className="hardyStudioNotice"><b>DEMO ENVIRONMENT</b><span>Analytics are clearly labelled sample data. Drive intake numbers come from the completed read-only manifest.</span></div>

      <section className="hardyStudioMetrics" id="analytics">{sampleAnalytics.map(([label, value, change]) => <article key={label}><span>SAMPLE ANALYTICS</span><p>{label}</p><strong>{value}</strong><small>{change} illustrative change</small></article>)}</section>

      <section className="hardyStudioGrid" id="intake">
        <article className="hardyStudioPanel intakePanel"><header><div><p>GOOGLE DRIVE INTAKE</p><h2>Read-only archive manifest</h2></div><span className={`intakeState ${state}`}>{state.replaceAll("_", " ")}</span></header>
          <div className="sourceBoundary"><div><span>ALLOWLISTED ROOT</span><b>Hardy Rifles</b><small>Recursive · read-only · exact folder ID retained</small></div><div className="excludedBoundary"><span>PERMANENT EXCLUSIONS</span><b>Protected records</b><small>Private strategy and legal material is pruned before recursive listing.</small></div></div>
          <div className="manifestNumbers"><div><strong>{manifestSummary.filesDiscovered}</strong><span>Files</span></div><div><strong>{manifestSummary.videos}</strong><span>Videos</span></div><div><strong>{manifestSummary.images}</strong><span>Images</span></div><div><strong>{(manifestSummary.bytesDiscovered / 1_000_000_000).toFixed(2)} GB</strong><span>Discovered</span></div><div><strong>{manifestSummary.failures}</strong><span>Failures</span></div></div>
          <div className="rehearsalProgress"><div><span>Persistent manifest classification</span><b>{cursor} / {manifestSummary.filesDiscovered}</b></div><i><b style={{ width: `${progress}%` }}/></i><small>D1-backed run · deduplication keys · resumable cursor · draft-only output</small></div>
          <div className="intakeControls">
            {state === "unconfigured" && <button onClick={() => runAction("prepare")} disabled={working}>Prepare durable run</button>}
            {state === "queued" && <button onClick={() => runAction("start")} disabled={working}>Start dry-run scan</button>}
            {state === "running" && <button onClick={() => runAction("advance")} disabled={working}>Process next 25</button>}
            {state === "running" && <button className="secondary" onClick={() => runAction("pause")} disabled={working}>Pause</button>}
            {state === "paused" && <button onClick={() => runAction("resume")} disabled={working}>Resume</button>}
            {state === "failed" && <button className="secondary" onClick={() => runAction("retry")} disabled={working}>Retry failures</button>}
            {state === "completed" && <button className="secondary" disabled>Manifest complete</button>}
          </div><p className="intakeMessage">{message}</p>
        </article>

        <article className="hardyStudioPanel policyPanel"><header><div><p>IMPORT POLICY</p><h2>Fail closed by default</h2></div></header>{[
          ["Drive mutation", "Blocked"], ["Automatic publishing", "Blocked"], ["External syndication", "Blocked"], ["Imported episodes", "Draft only"], ["Imported artwork", "Draft only"], ["Archive visibility", "Private"],
        ].map(([label, value]) => <div className="policyRow" key={label}><span>{label}</span><b>{value}</b></div>)}<p>Public channel labels stay simple. Source provenance, folder IDs, manifest revisions and relationship disclosures remain available internally. Completed resumable media uploads can be attached to exact Drive manifest items as private, unverified drafts.</p></article>
      </section>

      <section className="hardyStudioPanel draftPanel" id="drafts"><header><div><p>DRAFT LIBRARY</p><h2>Classified intake preview</h2></div><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All classifications</option>{classifications.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></header>
        <div className="draftTable"><div className="draftRow draftHead"><span>Source item</span><span>Classification</span><span>Collection</span><span>Models</span><span>Status</span></div>{visible.map((item) => <div className="draftRow" key={item.sourceFileId}><span><b>{item.title}</b><small>{item.path}</small></span><span>{item.classification.replaceAll("_", " ")}</span><span>{item.collection}</span><span>{item.modelTags.join(", ") || "—"}</span><span><i>DRAFT</i></span></div>)}</div>
        <footer><span>Showing {visible.length} of {items.length} classified files</span><b>MIME + folder classification · exact source IDs retained</b></footer>
      </section>

      <section className="hardyStudioPanel separationPanel" id="separation"><div><p>CHANNEL PROVENANCE</p><h2>Official is not editorial.</h2></div><div><b>Hardy official channel</b><span>Brand-supplied product films, owner education and field stories.</span></div><div><b>TNGo editorial</b><span>Independently commissioned reviews, reporting and field tests with separate controls.</span></div></section>
    </section>
  </main>;
}
