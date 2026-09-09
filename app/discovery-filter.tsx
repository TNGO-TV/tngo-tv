"use client";
import { useState } from "react";
import type { ReactNode } from "react";

export function DiscoveryFilter({ label, items, className }: { label: string; items: { key: string; text: string; content: ReactNode }[]; className: string }) {
  const [query, setQuery] = useState("");
  const visible = items.filter(item => item.text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <div className="discoveryFilter">
    <label>{label}<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={label} /></label>
    <p role="status">{visible.length} {visible.length === 1 ? "result" : "results"}</p>
    {visible.length ? <div className={className}>{visible.map(item => <div key={item.key}>{item.content}</div>)}</div> : <div className="discoveryEmpty"><p>No matches. Try another name or topic.</p><button type="button" onClick={() => setQuery("")}>Clear search</button></div>}
  </div>;
}
