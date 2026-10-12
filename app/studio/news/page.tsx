"use client";

import { useCallback, useEffect, useState } from "react";

type Article = { slug: string; headline: string; editionDate: string; series: string; updatedAt: string };
type Workspace = {
  configured: boolean; mode: "live" | "test";
  status: { lastAttemptAt: string | null; lastSuccessAt: string | null; lastError: string | null; lastImported: number } | null;
  articles: Article[];
};
type ImportResult = { imported: string[]; skipped: Array<{ headline: string; reason: string }>; writeBackFailed: string[]; error?: string; message?: string };

const when = (value: string | null | undefined) => value ? new Date(value).toLocaleString() : "never";

export default function NewsStudioPage() {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/studio/news/import", { cache: "no-store" });
    const data = await response.json() as Workspace & { message?: string };
    if (!response.ok) throw new Error(data.message || "News could not load.");
    setWorkspace(data);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/news/import", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const data = await response.json() as Workspace & { message?: string };
        if (!response.ok) throw new Error(data.message || "News could not load.");
        if (!controller.signal.aborted) setWorkspace(data);
      })
      .catch(error => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, []);

  async function importNow() {
    setBusy(true); setMessage("Importing approved articles from the TNGO Newsroom…");
    try {
      const response = await fetch("/api/studio/news/import", { method: "POST" });
      const result = await response.json() as ImportResult;
      if (!response.ok && !result.imported) throw new Error(result.message || result.error || "Import failed.");
      const parts = [
        result.imported.length ? `Published ${result.imported.length}: ${result.imported.join(", ")}.` : "No approved articles were waiting.",
        ...result.skipped.map(s => `Not published (${s.headline}): ${s.reason}.`),
        result.writeBackFailed.length ? `Published on TNGO, but Notion could not be updated for: ${result.writeBackFailed.join(", ")}.` : "",
        result.error ? `Stopped: ${result.error}` : "",
      ].filter(Boolean);
      setMessage(parts.join(" "));
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Import failed.");
    } finally { setBusy(false); }
  }

  return (
    <main className="studioNews" style={{ maxWidth: 960, margin: "0 auto", padding: "40px 24px", color: "var(--text)" }}>
      <a href="/studio">← TNGO Studio</a>
      <h1 style={{ fontFamily: "inherit", fontSize: 34, margin: "16px 0 8px" }}>News</h1>
      <p style={{ color: "var(--muted)", lineHeight: 1.6, maxWidth: 680 }}>
        Articles come from the TNGO Newsroom in Notion. Only rows set to <strong>Approved</strong> are published; Draft and Hold rows are never read.
        Approved articles are imported automatically on Monday mornings and whenever the news pages are visited (at most every 15 minutes).
        {workspace?.mode === "test" && " This is the test site: imports here are read-only and never change Notion."}
      </p>
      {message && <p role="status" style={{ border: "1px solid var(--border)", padding: 14, lineHeight: 1.5 }}>{message}</p>}
      {workspace && !workspace.configured && <p role="alert">The Notion connection is not set up on this site yet (NOTION_TOKEN).</p>}
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", margin: "20px 0" }}>
        <button type="button" className="primary" disabled={busy || !workspace?.configured} onClick={importNow}>{busy ? "Importing…" : "Import now"}</button>
        <span style={{ color: "var(--muted)", fontSize: 14 }}>
          Last import: {when(workspace?.status?.lastSuccessAt)}{workspace?.status?.lastError ? ` · Last problem: ${workspace.status.lastError}` : ""}
        </span>
      </div>
      <h2 style={{ fontSize: 20 }}>Published articles</h2>
      {workspace && workspace.articles.length === 0 && <p style={{ color: "var(--muted)" }}>Nothing published yet.</p>}
      <ul style={{ listStyle: "none", padding: 0 }}>
        {workspace?.articles.map(article => (
          <li key={article.slug} style={{ borderTop: "1px solid var(--border)", padding: "14px 0" }}>
            <a href={`/news/${article.slug}`} target="_blank" rel="noopener">{article.headline}</a>
            <div style={{ color: "var(--muted)", fontSize: 13 }}>{article.editionDate} · /news/{article.slug} · updated {when(article.updatedAt)}</div>
          </li>
        ))}
      </ul>
    </main>
  );
}
