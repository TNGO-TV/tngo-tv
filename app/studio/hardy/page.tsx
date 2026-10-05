"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import "./hardy-studio.css";

type IntakeState = "loading" | "unconfigured" | "queued" | "running" | "paused" | "failed" | "completed";
type IntakeOverview = {
  configured: boolean;
  run: null | { id: string; status: Exclude<IntakeState, "loading" | "unconfigured">; cursor: number; failedItems: number };
  itemStats: { total: number; copied: number; failed: number };
  items: Array<{ sourceFileId: string; path: string; title: string; mimeType: string; byteSize: number; classification: string; collection: string; modelTags: string[]; status: string }>;
  manifest: { summary: { filesDiscovered: number; videos: number; images: number; failures: number; bytesDiscovered: number } };
};

export default function HardyStudioPreview() {
  const [state, setState] = useState<IntakeState>("loading");
  const [runId, setRunId] = useState("");
  const [cursor, setCursor] = useState(0);
  const [working, setWorking] = useState(false);
  const [filter, setFilter] = useState("all");
  const [message, setMessage] = useState("Loading the durable Drive-intake state\u2026");
  const [items, setItems] = useState<IntakeOverview["items"]>([]);
  const [manifestSummary, setManifestSummary] = useState<IntakeOverview["manifest"]["summary"]>({ filesDiscovered: 0, videos: 0, images: 0, failures: 0, bytesDiscovered: 0 });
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
    setMessage(`Operations Studio intake is ${overview.run.status} at item ${overview.run.cursor}.`);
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
      const response = await fetch("/api/studio/hardy-intake", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, runId }) });
      const body = await response.json() as { overview?: IntakeOverview; message?: string };
      if (!response.ok || !body.overview) throw new Error(body.message ?? "The intake action failed safely.");
      applyOverview(body.overview);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The intake action failed safely.");
    } finally {
      setWorking(false);
    }
  };
  return (
    <main className="hardyStudioShell">
      <section className="hardyStudioMain">
        <header className="hardyStudioHeader"><div><p>Operations Studio</p><h1>Hardy archive</h1></div></header>
        <p>{message}</p>
        <p>{state} · {cursor} / {manifestSummary.filesDiscovered} · {progress}%</p>
        <div>
          {state === "unconfigured" && <button onClick={() => runAction("prepare")} disabled={working}>Prepare durable run</button>}
          {state === "queued" && <button onClick={() => runAction("start")} disabled={working}>Start dry-run scan</button>}
          {state === "running" && <button onClick={() => runAction("advance")} disabled={working}>Process next 25</button>}
          {state === "running" && <button onClick={() => runAction("pause")} disabled={working}>Pause</button>}
          {state === "paused" && <button onClick={() => runAction("resume")} disabled={working}>Resume</button>}
          {state === "failed" && <button onClick={() => runAction("retry")} disabled={working}>Retry failures</button>}
        </div>
        <label>Classification <select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All classifications</option>{classifications.map((value) => <option value={value} key={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
        <ul>{visible.map((item) => <li key={item.sourceFileId}>{item.title}</li>)}</ul>
      </section>
    </main>
  );
}
