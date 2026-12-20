"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { parseAtfFflText, type FflDealerRecord } from "../../../lib/domain/ffl-directory";

type DirectoryStats = {
  totalActive: number;
  onFileCount: number;
  preferredCount: number;
  stateCount: number;
  lastUpdatedAt: string | null;
};

const BATCH_SIZE = 300;

export function FflImporterPanel() {
  const [stats, setStats] = useState<DirectoryStats | null>(null);
  const [parsed, setParsed] = useState<{
    fileName: string;
    dealers: FflDealerRecord[];
    skippedNonRetail: number;
    skippedInvalid: number;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [statusNote, setStatusNote] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/shop/cms/dealers", { cache: "no-store", signal: controller.signal })
      .then((res) => (res.ok ? (res.json() as Promise<{ stats: DirectoryStats }>) : null))
      .then((data) => {
        if (!controller.signal.aborted && data?.stats) {
          setStats(data.stats);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [reloadTick]);

  async function handleFileSelect(file: File) {
    setStatusNote(`Parsing ${file.name}…`);
    try {
      const text = await file.text();
      const result = parseAtfFflText(text);
      setParsed({
        fileName: file.name,
        dealers: result.dealers,
        skippedNonRetail: result.skippedNonRetail,
        skippedInvalid: result.skippedInvalid,
      });
      setStatusNote(
        `Ready to import ${result.dealers.length.toLocaleString()} retail FFL dealers (skipped ${result.skippedNonRetail.toLocaleString()} non-retail / C&R, ${result.skippedInvalid.toLocaleString()} incomplete rows).`,
      );
    } catch (err) {
      setStatusNote(`Could not parse file: ${(err as Error).message}`);
    }
  }

  async function runImport() {
    if (!parsed || parsed.dealers.length === 0) return;
    setImporting(true);
    setProgress({ done: 0, total: parsed.dealers.length });
    setStatusNote("Uploading FFL dealers in batches to D1…");
    let imported = 0;
    try {
      for (let i = 0; i < parsed.dealers.length; i += BATCH_SIZE) {
        const chunk = parsed.dealers.slice(i, i + BATCH_SIZE);
        const res = await fetch("/api/shop/cms/dealers", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ dealers: chunk }),
        });
        if (!res.ok) {
          throw new Error(`Batch ${Math.floor(i / BATCH_SIZE) + 1} failed (HTTP ${res.status}).`);
        }
        imported += chunk.length;
        setProgress({ done: imported, total: parsed.dealers.length });
      }
      setStatusNote(
        `✓ Imported ${imported.toLocaleString()} FFL dealers live onto shop.tngo.tv/dealers.`,
      );
      setParsed(null);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setStatusNote(
        `Import paused at ${imported.toLocaleString()} rows: ${(err as Error).message}`,
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6 text-[#333333]">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5E7EB] pb-5">
        <div>
          <p className="text-xs font-bold tracking-widest text-[#111315]">
            OWNED US FFL DIRECTORY · ZERO MONTHLY SAAS FEE
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#333333]">
            Monthly ATF FFL Database Importer
          </h2>
          <p className="mt-1 text-sm text-[#4A4F55]">
            Drop the official ATF monthly FFL CSV/TXT file (or your custom dealer CSV). Retail
            transfer-eligible Types 01/02/07/08/09 are automatically filtered, deduplicated, and
            published live to the dealer map.
          </p>
        </div>
        <Link
          href="/shop/dealers"
          className="scms-tab inline-flex items-center !min-h-[38px] !text-xs"
        >
          Open Live Dealer Map ↗
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#4A4F55]">
            Active Dealers
          </p>
          <p className="mt-1 text-2xl font-extrabold text-[#333333]">
            {stats ? stats.totalActive.toLocaleString() : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#4A4F55]">
            States Covered
          </p>
          <p className="mt-1 text-2xl font-extrabold text-[#111315]">
            {stats ? stats.stateCount : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#4A4F55]">
            FFL On File
          </p>
          <p className="mt-1 text-2xl font-extrabold text-[#333333]">
            {stats ? stats.onFileCount.toLocaleString() : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-[#E5E7EB] bg-white p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#4A4F55]">
            Preferred FFLs
          </p>
          <p className="mt-1 text-2xl font-extrabold text-[#333333]">
            {stats ? stats.preferredCount.toLocaleString() : "—"}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-dashed border-[#4A4F55] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-[#333333]">
              Select ATF Monthly File (.csv or .txt)
            </p>
            <p className="mt-1 text-xs text-[#4A4F55]">
              Supports official ATF columns (LIC_REGN..LIC_SEQN, LICENSE_NAME, BUSINESS_NAME,
              PREMISE_*) and simplified CSVs (license_number, business_name, street, city, state,
              zip, phone, latitude, longitude, ffl_on_file, preferred).
            </p>
          </div>
          <label className="scms-tab inline-flex items-center cursor-pointer !min-h-[40px] !text-xs">
            Choose ATF CSV / TXT
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              hidden
              disabled={importing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileSelect(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {statusNote ? (
          <p className="mt-4 rounded-lg border border-[#E5E7EB] bg-[#F6F7F8] px-4 py-3 text-xs font-semibold text-[#111315]">
            {statusNote}
          </p>
        ) : null}

        {parsed && parsed.dealers.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-4">
            <span className="text-xs text-[#4A4F55]">
              File: <strong>{parsed.fileName}</strong> ·{" "}
              <strong>{parsed.dealers.length.toLocaleString()}</strong> dealers queued
            </span>
            <button
              type="button"
              disabled={importing}
              onClick={() => void runImport()}
              className="scms-tab inline-flex items-center !min-h-[40px] !text-xs"
            >
              {importing
                ? `Importing ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()}…`
                : `Publish ${parsed.dealers.length.toLocaleString()} Dealers to D1`}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
