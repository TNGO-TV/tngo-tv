"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  automaticDriveMigrationRetryDelay,
  driveMigrationAutoRetryCandidate,
} from "../../../lib/domain/drive-migration-auto-retry";
import { launchManufacturerById } from "../../../lib/domain/manufacturer-channels";

type MigrationItem = {
  id: string;
  channel: { id: string; slug: string; name: string };
  title: string;
  byteSize: number;
  status: string;
  phase: string;
  transferredBytes: number;
  attempts: number;
  retryable: boolean;
  errorCode: string | null;
  sourceIdentityRecorded: boolean;
};

type MigrationSnapshot = {
  connection: {
    configured: boolean;
    status: string;
    lastVerifiedAt: string | null;
    needsConnection: boolean;
  };
  run: {
    id: string | null;
    status: string;
    totalItems: number;
    totalBytes: number;
    version: number;
    verifiedItems: number;
    verifiedBytes: number;
    transferredBytes: number;
    retryableFailures: number;
    rightsHeldItems: number;
    startedAt: string | null;
    pausedAt: string | null;
    completedAt: string | null;
    lastCheckpointAt: string | null;
    actions: {
      start: boolean;
      advance: boolean;
      pause: boolean;
      resume: boolean;
      retry: boolean;
    };
  };
  policy: {
    sourceReadOnly: boolean;
    computerDownload: boolean;
    archive: string;
    streamStarted: boolean;
    automaticPublish: boolean;
    automaticSyndication: boolean;
    publicReleaseSeparate: boolean;
  };
  scope: {
    validated: boolean;
    canonicalItems: number;
    transferItems: number;
    transferBytes: number;
    alreadyArchivedItems: number;
    privateArchiveOnly: boolean;
  };
  brands: Array<{
    id: string;
    slug: string;
    name: string;
    total: number;
    libraryTotal: number;
    alreadyArchived: number;
    verified: number;
    verifiedBytes: number;
    copying: number;
    waiting: number;
    rightsHeld: number;
    failed: number;
    outsideRun: boolean;
  }>;
  items: MigrationItem[];
};

type Filter = "all" | "active" | "attention" | "rights";

export default function DriveMigrationPage() {
  const [snapshot, setSnapshot] = useState<MigrationSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [controlBusy, setControlBusy] = useState("");
  const [autoRun, setAutoRun] = useState(false);
  const [advanceDelayMs, setAdvanceDelayMs] = useState(750);
  const [filter, setFilter] = useState<Filter>("all");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const advanceInFlight = useRef(false);
  const automaticRetryTimer = useRef<number | null>(null);
  const automaticRetryState = useRef({ checkpointKey: "", attempts: 0 });

  const clearAutomaticRetry = useCallback((resetBudget = true) => {
    if (automaticRetryTimer.current !== null) {
      window.clearTimeout(automaticRetryTimer.current);
      automaticRetryTimer.current = null;
    }
    if (resetBudget) automaticRetryState.current = { checkpointKey: "", attempts: 0 };
  }, []);

  const load = useCallback(async () => {
    const response = await fetch("/api/studio/drive-migration", {
      headers: { accept: "application/json" },
    });
    const result = (await response.json()) as MigrationSnapshot & { message?: string };
    if (!response.ok) throw new Error(result.message ?? "The private transfer desk is unavailable.");
    setSnapshot(result);
    if (result.run.status === "running") setAutoRun(true);
  }, []);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void load()
        .catch((reason) => setError(reason instanceof Error ? reason.message : "The private transfer desk is unavailable."))
        .finally(() => setLoading(false));
      const status = new URLSearchParams(window.location.search).get("drive");
      if (status === "connected") setNotice("The read-only source is connected. No write permission was granted.");
      if (status && status !== "connected") setError("The read-only source connection was not completed. You can reconnect safely.");
      if (status) window.history.replaceState({}, "", "/studio/migration");
    }, 0);
    const refreshTimer = window.setInterval(() => {
      void load().catch(() => undefined);
    }, 15_000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(refreshTimer);
      clearAutomaticRetry();
    };
  }, [clearAutomaticRetry, load]);

  const postAction = useCallback(async (
    action: "start" | "advance" | "pause" | "resume" | "retry",
    expectedVersion = snapshot?.run.version,
  ) => {
    const response = await fetch("/api/studio/drive-migration", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, expectedVersion }),
    });
    const result = (await response.json()) as MigrationSnapshot & { message?: string; error?: string };
    if (!response.ok) {
      const failure = new Error(result.message ?? "The transfer checkpoint was interrupted.");
      (failure as Error & { code?: string }).code = result.error;
      throw failure;
    }
    setSnapshot(result);
    return result;
  }, [snapshot?.run.version]);

  useEffect(() => {
    if (!snapshot || snapshot.run.status !== "running" || !autoRun || advanceInFlight.current) return;
    const timer = window.setTimeout(() => {
      advanceInFlight.current = true;
      void postAction("advance")
        .then((next) => {
          setAdvanceDelayMs(
            next.run.lastCheckpointAt === snapshot.run.lastCheckpointAt ? 10_000 : 750,
          );
          if (next.run.status === "completed") {
            setAutoRun(false);
            setNotice(`All ${next.run.totalItems} masters are source-pinned and archive-verified in private R2. Nothing was published or syndicated.`);
          }
          if (next.run.status === "completed_with_errors") {
            setAutoRun(false);
            setError("Verified masters remain safe. Review and retry only the films that need attention.");
          }
          if (next.run.status === "paused") {
            const candidate = driveMigrationAutoRetryCandidate({
              runStatus: next.run.status,
              retryActionAllowed: next.run.actions.retry,
              connectionStatus: next.connection.status,
              needsConnection: next.connection.needsConnection,
              items: next.items,
            });
            if (!candidate) {
              setAutoRun(false);
              return;
            }

            const previous = automaticRetryState.current;
            const attemptIndex = previous.checkpointKey === candidate.checkpointKey
              ? previous.attempts
              : 0;
            const delay = automaticDriveMigrationRetryDelay(attemptIndex);
            if (delay === null) {
              setAutoRun(false);
              setError("Automatic retry limit reached; the transfer remains safely paused.");
              return;
            }

            clearAutomaticRetry(false);
            automaticRetryState.current = {
              checkpointKey: candidate.checkpointKey,
              attempts: attemptIndex + 1,
            };
            setError("");
            setNotice(`Temporary cloud interruption—retrying from the verified checkpoint (${attemptIndex + 1}/2).`);
            automaticRetryTimer.current = window.setTimeout(() => {
              automaticRetryTimer.current = null;
              void postAction("retry", next.run.version)
                .then((retried) => {
                  if (retried.run.status !== "running") {
                    setAutoRun(false);
                    setError("The automatic retry did not reopen the run; the checkpoint remains safely paused.");
                    return;
                  }
                  setAdvanceDelayMs(750);
                  setNotice("Temporary interruption cleared. The private transfer resumed from its verified checkpoint.");
                })
                .catch((reason) => {
                  setAutoRun(false);
                  setError(reason instanceof Error ? reason.message : "The automatic retry stopped at the safe checkpoint.");
                });
            }, delay);
          }
        })
        .catch((reason) => {
          setAutoRun(false);
          setError(reason instanceof Error ? reason.message : "The transfer paused at a safe checkpoint.");
        })
        .finally(() => {
          advanceInFlight.current = false;
        });
    }, advanceDelayMs);
    return () => window.clearTimeout(timer);
  }, [snapshot, autoRun, advanceDelayMs, clearAutomaticRetry, postAction]);

  const connect = async () => {
    clearAutomaticRetry();
    setControlBusy("connect");
    setError("");
    try {
      const response = await fetch("/api/studio/drive-migration/oauth/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const result = (await response.json()) as { authorizationUrl?: string; message?: string };
      if (!response.ok || !result.authorizationUrl) {
        throw new Error(result.message ?? "The read-only source connection could not begin.");
      }
      window.location.assign(result.authorizationUrl);
    } catch (reason) {
      setControlBusy("");
      setError(reason instanceof Error ? reason.message : "The read-only source connection could not begin.");
    }
  };

  const control = async (action: "start" | "pause" | "resume" | "retry") => {
    if (
      action === "start" &&
      snapshot &&
      !window.confirm(
        `Start the private archive-only transfer of ${snapshot.scope.transferItems} films (${formatBytes(snapshot.scope.transferBytes)})? This will not publish, release or syndicate anything.`,
      )
    ) return;
    clearAutomaticRetry();
    setControlBusy(action);
    setError("");
    setNotice("");
    if (action === "pause") setAutoRun(false);
    try {
      const next = await postAction(action);
      if (action === "start" || action === "resume" || action === "retry") setAutoRun(true);
      if (action === "pause") setNotice("Paused after the current safe checkpoint. Reopening this desk will preserve every verified part.");
      if (next.run.status === "completed") setNotice("The private R2 transfer is complete.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The transfer control could not be applied.");
    } finally {
      setControlBusy("");
    }
  };

  const visibleItems = useMemo(() => {
    if (!snapshot) return [];
    if (filter === "active") return snapshot.items.filter((item) => new Set(["initializing", "transferring", "completing", "verifying"]).has(item.status));
    if (filter === "attention") return snapshot.items.filter((item) => item.status === "failed");
    if (filter === "rights") return snapshot.items.filter((item) => item.status === "rights_hold");
    return snapshot.items;
  }, [snapshot, filter]);

  const progress = snapshot
    ? Math.min(100, snapshot.run.verifiedBytes / Math.max(1, snapshot.run.totalBytes) * 100)
    : 0;
  const activeItem = snapshot?.items.find((item) => new Set(["initializing", "transferring", "completing", "verifying"]).has(item.status));
  const policySafe = snapshot
    ? snapshot.policy.sourceReadOnly &&
      !snapshot.policy.computerDownload &&
      snapshot.policy.archive === "private_r2" &&
      !snapshot.policy.streamStarted &&
      !snapshot.policy.automaticPublish &&
      !snapshot.policy.automaticSyndication &&
      snapshot.policy.publicReleaseSeparate &&
      snapshot.scope.validated &&
      snapshot.scope.privateArchiveOnly
    : true;

  return (
    <main className="studioShell migrationShell">
      <aside className="studioRail">
        <Link className="studioBrand" href="/" aria-label="Return to TNGO TV">
          <img src="/branding/tngo-white.png" alt="TNGO" /><span>STUDIO</span>
        </Link>
        <nav className="studioNav" aria-label="Studio navigation">
          <Link href="/studio">Control room</Link>
          <Link className="current" href="/studio/migration" aria-current="page">Cloud migration</Link>
          <Link href="/studio/media-review">Media review</Link>
          <Link href="/studio/intake">Media intake</Link>
          <Link href="/channel-studio">Channel Studio</Link>
        </nav>
        <div className="studioRailFoot"><span className="statusDot" /> Owner operations<small>No automatic publishing</small></div>
      </aside>

      <div className="studioMain migrationMain">
        <header className="studioHeader migrationHeader">
          <div><p>TNGO OPERATIONS ROOM · ONE-TIME FOUNDING LIBRARY TRANSFER</p><h1>Private Cloud Migration</h1></div>
          <div className="studioHeaderActions"><Link href="/studio/media-review">Open Media Review</Link></div>
        </header>

        {error && <div className="studioAlert error" role="alert">{error}</div>}
        {notice && <div className="studioAlert success" aria-live="polite">{notice}</div>}
        {!policySafe && <div className="studioAlert error" role="alert">The private-transfer safety policy is not intact. The run is blocked.</div>}

        <section className="migrationHero">
          <div>
            <p>READ-ONLY SOURCE → PRIVATE CLOUDFLARE R2</p>
            <h2>Cloud to cloud.<br />No local downloads.</h2>
            <span>Films are never downloaded to or stored on this computer. Every 8 MiB part is hashed before R2 accepts it and re-read from the same R2 object generation. Before attachment, the archive is bound to Drive&apos;s pinned source SHA-256 and the ordered verified-part manifest.</span>
          </div>
          <div className="migrationControls">
            {loading ? <b>Opening the verified checkpoint ledger…</b> : snapshot && (
              <>
                <span className={`migrationState ${snapshot.run.status}`}>{stateLabel(snapshot.run.status)}</span>
                {!snapshot.connection.configured ? (
                  <button type="button" disabled>Secure source configuration pending</button>
                ) : snapshot.connection.needsConnection ? (
                  <button type="button" disabled={Boolean(controlBusy)} onClick={() => void connect()}>{controlBusy === "connect" ? "Opening secure connection…" : "Connect read-only source"}</button>
                ) : snapshot.run.actions.start ? (
                  <button type="button" disabled={Boolean(controlBusy)} onClick={() => void control("start")}>{controlBusy === "start" ? "Starting…" : "Start private transfer"}</button>
                ) : snapshot.run.actions.pause ? (
                  autoRun ? <button className="secondary" type="button" disabled={Boolean(controlBusy)} onClick={() => void control("pause")}>{controlBusy === "pause" ? "Pausing…" : "Pause safely"}</button>
                    : <div className="migrationControlPair"><button type="button" disabled={Boolean(controlBusy)} onClick={() => { setError(""); setAdvanceDelayMs(750); setAutoRun(true); }}>Continue from checkpoint</button><button className="secondary" type="button" disabled={Boolean(controlBusy)} onClick={() => void control("pause")}>Pause run</button></div>
                ) : snapshot.run.actions.retry ? (
                  <button type="button" disabled={Boolean(controlBusy)} onClick={() => void control("retry")}>{controlBusy === "retry" ? "Scheduling retries…" : `Retry ${snapshot.run.retryableFailures} failed films`}</button>
                ) : snapshot.run.actions.resume ? (
                  <button type="button" disabled={Boolean(controlBusy)} onClick={() => void control("resume")}>{controlBusy === "resume" ? "Resuming…" : "Resume transfer"}</button>
                ) : <button type="button" disabled>{snapshot.run.status === "completed" ? "Private transfer complete" : "Transfer checkpoint held"}</button>}
                <small>{snapshot.connection.status === "connected" ? "Read-only source connected. Account details and credentials are concealed." : "No source credential is exposed to this page."}</small>
              </>
            )}
          </div>
        </section>

        {snapshot && (
          <>
            <section className="migrationSeparation" aria-label="Transfer separation controls">
              <article className={snapshot.run.status === "running" ? "active" : ""}><span>PRIVATE R2 ARCHIVE</span><b>{archiveRailLabel(snapshot.run.status)}</b></article>
              <article><span>PRIVATE STREAM</span><b>RIGHTS GATED</b></article>
              <article><span>PUBLIC RELEASE</span><b>SEPARATE</b></article>
              <article><span>EXTERNAL SYNDICATION</span><b>LOCKED</b></article>
            </section>

            <section className="migrationProgressPanel">
              <div className="migrationProgressHead">
                <div><p>ARCHIVE-VERIFIED PROGRESS</p><h2>{snapshot.run.verifiedItems} of {snapshot.run.totalItems} masters</h2></div>
                <strong>{progress.toFixed(1)}%</strong>
              </div>
              <div className="migrationProgress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-valuetext={`${snapshot.run.verifiedItems} of ${snapshot.run.totalItems} films and ${formatBytes(snapshot.run.verifiedBytes)} of ${formatBytes(snapshot.run.totalBytes)} archive verified`}><i style={{ width: `${progress}%` }} /></div>
              <div className="migrationProgressFacts"><span>{formatBytes(snapshot.run.verifiedBytes)} verified</span><span>{formatBytes(snapshot.run.transferredBytes)} transferred</span><span>{activeItem ? `Active: ${activeItem.title}` : `Last checkpoint: ${formatTime(snapshot.run.lastCheckpointAt)}`}</span></div>
              <p>Keep this owner page open while it is running. Safe pause and reopen are supported within the six-day multipart window; verified cloud checkpoints are not copied again.</p>
            </section>

            <section className="migrationRightsRail">
              <article><span>PRIVATE TRANSFER RECORD</span><b>{snapshot.run.startedAt ? "TRANSFER INITIATED BY OWNER" : "NOT YET STARTED"}</b><small>This records the archive-only action; exploitation, audio and release rights remain separate.</small></article>
              <article><span>AUDIO + STREAM RIGHTS</span><b>{snapshot.run.rightsHeldItems} HELD FOR REVIEW</b><small>Archive copy continues; Stream waits.</small></article>
              <article><span>PUBLIC RELEASE</span><b>NO ACTION HERE</b><small>Curation and release remain separate owner decisions.</small></article>
            </section>

            <section className="migrationBrands" aria-label="Brand transfer progress">
              {snapshot.brands.map((brand) => {
                const channel = launchManufacturerById(brand.id);
                return <article key={brand.id}>
                  <div className={`migrationBrandLogo ${channel?.logo.surface ?? "light"}`}>{channel && <img src={channel.logo.compact} alt={channel.logo.alt} />}</div>
                  <div><b>{brand.name}</b><span>{brand.outsideRun ? `${brand.alreadyArchived} / ${brand.libraryTotal} private masters already archived · outside this run` : `${brand.verified} / ${brand.total} archive verified · ${formatBytes(brand.verifiedBytes)}`}</span></div>
                  <div className="migrationBrandCounts">{brand.outsideRun ? <i>{brand.alreadyArchived} existing</i> : <><i>{brand.copying} copying</i><i>{brand.waiting} waiting</i><i>{brand.rightsHeld} rights hold</i>{brand.failed > 0 && <i className="failed">{brand.failed} attention</i>}</>}</div>
                </article>;
              })}
            </section>

            <section className="migrationItemsPanel">
              <div className="migrationItemsHead"><div><p>PRIVATE MASTER LEDGER</p><h2>Founding films</h2></div><div className="migrationFilters">{([['all','All'],['active','Active'],['attention','Needs attention'],['rights','Rights hold']] as const).map(([value,label]) => <button key={value} className={filter === value ? "active" : ""} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}</div></div>
              <div className="migrationItems" role="region" aria-label="Founding-film migration checkpoints" tabIndex={0}>
                {visibleItems.map((item) => {
                  const percent = Math.min(100, item.transferredBytes / Math.max(1, item.byteSize) * 100);
                  const channel = launchManufacturerById(item.channel.id);
                  return <article key={item.id}>
                    <div className={`migrationItemLogo ${channel?.logo.surface ?? "light"}`}>{channel && <img src={channel.logo.compact} alt="" />}</div>
                    <div className="migrationItemTitle"><small>{item.channel.name}</small><b>{item.title}</b><span>{formatBytes(item.byteSize)} · {phaseLabel(item.phase)}</span></div>
                    <div className="migrationItemProgress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-valuetext={`${item.title}: ${formatBytes(item.transferredBytes)} of ${formatBytes(item.byteSize)} transferred`}><i style={{ width: `${percent}%` }} /></div>
                    <div className={`migrationItemState ${item.status}`}><b>{statusLabel(item)}</b>{item.errorCode && <small>{safeErrorLabel(item.errorCode)}</small>}</div>
                  </article>;
                })}
                {!visibleItems.length && <div className="migrationEmpty">No films match this checkpoint filter.</div>}
              </div>
            </section>
            <p className="migrationFoot">This desk can copy, hash, verify, pause and retry. It contains no publish, release or syndication command.</p>
          </>
        )}
      </div>
    </main>
  );
}

function formatBytes(value: number) {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`;
  return `${Math.max(0, value)} bytes`;
}

function formatTime(value: string | null) {
  if (!value) return "not started";
  const timestamp = new Date(value);
  if (!Number.isFinite(timestamp.getTime())) return "checkpoint time unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(timestamp);
}

function stateLabel(value: string) {
  return ({ not_started: "READY", ready: "READY", running: "RUNNING", paused: "PAUSED", completed: "COMPLETE", completed_with_errors: "ATTENTION", cancelled: "CANCELLED" } as Record<string,string>)[value] ?? "CHECKPOINT HELD";
}

function phaseLabel(value: string) {
  return ({ waiting: "Waiting for source preflight", source_preflighted: "Source revision pinned", copying_privately: "Copying privately", completing_archive: "Completing archive", archive_verification: "Verifying archived parts", source_identity_recording: "Recording source SHA-256", archived_private: "Archived privately", archived_rights_hold: "Archived · rights review", needs_attention: "Needs attention" } as Record<string,string>)[value] ?? "Checkpoint held";
}

function archiveRailLabel(status: string) {
  return ({ not_started: "READY", ready: "READY", running: "TRANSFERRING", paused: "PAUSED", completed: "COMPLETE", completed_with_errors: "ATTENTION", cancelled: "CANCELLED" } as Record<string,string>)[status] ?? "CHECKPOINT HELD";
}

function statusLabel(item: MigrationItem) {
  if (item.status === "failed") return item.retryable ? "NEEDS RETRY" : "OWNER REVIEW";
  if (item.status === "rights_hold") return "ARCHIVED · RIGHTS REVIEW";
  if (item.status === "archived_private") return "ARCHIVED PRIVATELY";
  if (item.status === "waiting") return "WAITING";
  return phaseLabel(item.phase).toUpperCase();
}

function safeErrorLabel(code: string) {
  if (code.includes("SOURCE_CHANGED")) return "Source changed";
  if (code.includes("NOT_FOUND")) return "Source unavailable";
  if (code.includes("QUARANTINED") || code.includes("MISMATCH")) return "Integrity review required";
  if (code.includes("AUTHORIZATION")) return "Reconnect source";
  return "Safe retry checkpoint";
}
