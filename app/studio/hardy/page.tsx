"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import manifest from "../../../data/hardy-drive-manifest.json";
import "./hardy-studio.css";

type IntakeState = "scan_complete" | "copy_rehearsal" | "paused" | "retrying";

const allowedItems = manifest.items;
const sampleAnalytics = [
  ["Channel followers", "12.4K", "+8.2%"],
  ["Qualified views", "186K", "+14.6%"],
  ["Average completion", "68%", "+4.1%"],
  ["Owner-guide saves", "3,481", "+11.9%"],
] as const;

export default function HardyStudioPreview() {
  const [state, setState] = useState<IntakeState>("scan_complete");
  const [cursor, setCursor] = useState(0);
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("Recursive dry-run complete. No Drive files were changed and nothing was published.");

  const visible = useMemo(() => allowedItems.filter((item) => filter === "all" || item.classification === filter).slice(0, 12), [filter]);
  const classifications = Array.from(new Set(allowedItems.map((item) => item.classification)));
  const progress = Math.round(cursor / allowedItems.length * 100);

  const startRehearsal = () => {
    setState("copy_rehearsal");
    setCursor(Math.min(21, allowedItems.length));
    setMessage("Copy rehearsal prepared a resumable cursor only. Archive transfer remains disabled in this private demo.");
  };
  const pause = () => { setState("paused"); setMessage(`Paused safely at item ${cursor}. The cursor and deduplication keys are retained.`); };
  const resume = () => { setState("copy_rehearsal"); setCursor((value) => Math.min(value + 21, allowedItems.length)); setMessage("Resumed from the saved cursor. No source-side Drive operation is permitted."); };
  const retry = () => { setState("retrying"); setMessage("Retry queue rebuilt from failed items only. No successful item would be copied twice."); setTimeout(() => { setState("paused"); setMessage("Retry rehearsal complete: zero failed items in the verified manifest."); }, 700); };

  return <main className="hardyStudioShell">
    <aside className="hardyStudioRail">
      <Link className="studioBrand" href="/"><img src="/tngo-logo.png" alt="TNGO"/><span>TV</span></Link>
      <div className="hardyStudioChannel"><div className="hardyStudioMark">H</div><div><b>HARDY RIFLES</b><small>Verified Brand</small></div></div>
      <nav><a href="/studio">Platform overview</a><a className="current" href="#overview">Channel overview</a><a href="#intake">Drive intake</a><a href="#drafts">Draft library</a><a href="#analytics">Analytics preview</a><a href="#separation">Editorial separation</a></nav>
      <div className="hardyStudioRailFoot"><span>PRIVATE DEMO</span><small>Official channel workspace</small></div>
    </aside>

    <section className="hardyStudioMain">
      <header className="hardyStudioHeader" id="overview"><div><p>MANUFACTURER STUDIO · HARDY RIFLES</p><h1>Official channel control room</h1></div><div><a href="/manufacturers/hardy-rifles">Open channel ↗</a><span className="verifiedPill">✓ Verified Brand</span></div></header>
      <div className="hardyStudioNotice"><b>DEMO ENVIRONMENT</b><span>Analytics are clearly labelled sample data. Drive intake numbers come from the completed read-only manifest.</span></div>

      <section className="hardyStudioMetrics" id="analytics">{sampleAnalytics.map(([label, value, change]) => <article key={label}><span>SAMPLE ANALYTICS</span><p>{label}</p><strong>{value}</strong><small>{change} illustrative change</small></article>)}</section>

      <section className="hardyStudioGrid" id="intake">
        <article className="hardyStudioPanel intakePanel"><header><div><p>GOOGLE DRIVE INTAKE</p><h2>Read-only archive manifest</h2></div><span className={`intakeState ${state}`}>{state.replaceAll("_", " ")}</span></header>
          <div className="sourceBoundary"><div><span>ALLOWLISTED ROOT</span><b>Hardy Rifles</b><small>Recursive · read-only · exact folder ID retained</small></div><div className="excludedBoundary"><span>PERMANENT EXCLUSION</span><b>01. Strategy</b><small>Pruned before recursive listing</small></div></div>
          <div className="manifestNumbers"><div><strong>{manifest.summary.filesDiscovered}</strong><span>Files</span></div><div><strong>{manifest.summary.videos}</strong><span>Videos</span></div><div><strong>{manifest.summary.images}</strong><span>Images</span></div><div><strong>4.09 GB</strong><span>Discovered</span></div><div><strong>{manifest.summary.failures}</strong><span>Failures</span></div></div>
          <div className="rehearsalProgress"><div><span>Archive-copy rehearsal</span><b>{cursor} / {allowedItems.length}</b></div><i><b style={{ width: `${progress}%` }}/></i><small>One-way private archive design · deduplication keys · resumable cursor · draft-only output</small></div>
          <div className="intakeControls">
            {state === "scan_complete" && <button onClick={startRehearsal}>Prepare copy rehearsal</button>}
            {state === "copy_rehearsal" && <button onClick={pause}>Pause</button>}
            {state === "paused" && <button onClick={resume}>Resume</button>}
            <button className="secondary" onClick={retry} disabled={state === "retrying"}>Retry failures</button>
          </div><p className="intakeMessage">{message}</p>
        </article>

        <article className="hardyStudioPanel policyPanel"><header><div><p>IMPORT POLICY</p><h2>Fail closed by default</h2></div></header>{[
          ["Drive mutation", "Blocked"], ["Automatic publishing", "Blocked"], ["External syndication", "Blocked"], ["Imported episodes", "Draft only"], ["Imported artwork", "Draft only"], ["Archive visibility", "Private"],
        ].map(([label, value]) => <div className="policyRow" key={label}><span>{label}</span><b>{value}</b></div>)}<p>Public channel labels stay simple. Source provenance, folder IDs, manifest revisions and relationship disclosures remain available internally.</p></article>
      </section>

      <section className="hardyStudioPanel draftPanel" id="drafts"><header><div><p>DRAFT LIBRARY</p><h2>Classified intake preview</h2></div><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All classifications</option>{classifications.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></header>
        <div className="draftTable"><div className="draftRow draftHead"><span>Source item</span><span>Classification</span><span>Collection</span><span>Models</span><span>Status</span></div>{visible.map((item) => <div className="draftRow" key={item.sourceFileId}><span><b>{item.title}</b><small>{item.path}</small></span><span>{item.classification.replaceAll("_", " ")}</span><span>{item.collection}</span><span>{item.modelTags.join(", ") || "—"}</span><span><i>DRAFT</i></span></div>)}</div>
        <footer><span>Showing {visible.length} of {allowedItems.length} allowlisted files</span><b>MIME + folder classification · exact source IDs retained</b></footer>
      </section>

      <section className="hardyStudioPanel separationPanel" id="separation"><div><p>CHANNEL PROVENANCE</p><h2>Official is not editorial.</h2></div><div><b>Hardy official channel</b><span>Brand-supplied product films, owner education and field stories.</span></div><div><b>TNGO editorial</b><span>Independently commissioned reviews, reporting and field tests with separate controls.</span></div></section>
    </section>
  </main>;
}
