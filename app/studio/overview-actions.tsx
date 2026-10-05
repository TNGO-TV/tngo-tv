import Link from "next/link";

export function OverviewActions({ initialized, working, onSync }: { initialized: boolean; working: boolean; onSync: () => void }) {
  return (
    <div className="studioHeaderActions">
      <Link href="/studio/intake">Upload media</Link>
      <Link href="/studio/media-review">Review media</Link>
      {initialized && <button type="button" onClick={onSync} disabled={working}>{working ? "Syncing\u2026" : "Sync official media"}</button>}
      <button form="programme-form" type="submit" disabled={!initialized || working}>Create programme</button>
    </div>
  );
}
