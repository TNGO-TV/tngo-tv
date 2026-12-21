"use client";
import { useMemo, useState } from "react";
import {
  autoMapCsvHeaders,
  buildMappedCsvRows,
  DEFAULT_TRANSFORM_OPTIONS,
  parseRawCsv,
  serializeCleanTngoCsv,
  TNGO_CANONICAL_HEADERS,
  TNGO_FIELD_META,
  type CsvTransformOptions,
  type ParsedRawCsv,
  type TngoCsvField,
} from "../../../lib/domain/shop-csv-mapper";

export type StudioProductRow = {
  id: string;
  slug: string;
  title: string;
  price_minor: number;
  stock: number;
  status: string;
  version: number;
  image_key?: string | null;
  sku?: string | null;
  brand?: string | null;
  subtitle?: string | null;
  description?: string | null;
  collection?: string | null;
  category?: string | null;
  tags_json?: string | null;
  compare_at_minor?: number | null;
  cost_minor?: number | null;
  member_discount_pct?: number | null;
  loyalty_points_multiplier?: number | null;
  fulfillment_type?: string | null;
  requires_ffl?: number | null;
  age_gate?: number | null;
  requires_adult_signature?: number | null;
  weight_grams?: number | null;
  dimensions_json?: string | null;
  gtin?: string | null;
  mpn?: string | null;
  condition?: string | null;
  low_stock_threshold?: number | null;
  featured?: number | null;
  badge?: string | null;
  specs_json?: string | null;
  variants_json?: string | null;
  video_url?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_focus_keyword?: string | null;
  image_alt?: string | null;
  gallery_json?: string | null;
};

function escapeCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function exportProductsToCsv(products: StudioProductRow[]) {
  const lines = [
    TNGO_CANONICAL_HEADERS.join(","),
    ...products.map((p) =>
      [
        p.title,
        p.slug,
        p.brand ?? "",
        p.sku ?? "",
        (p.price_minor / 100).toFixed(2),
        p.compare_at_minor ? (p.compare_at_minor / 100).toFixed(2) : "",
        p.cost_minor !== null && p.cost_minor !== undefined ? (p.cost_minor / 100).toFixed(2) : "",
        p.stock,
        p.collection ?? "all",
        p.category ?? "",
        p.fulfillment_type ?? "direct",
        p.requires_ffl ? "true" : "false",
        p.age_gate ?? 18,
        p.gtin ?? "",
        p.mpn ?? "",
        p.badge ?? "",
        p.status,
        p.description ?? "",
        p.seo_title ?? "",
        p.seo_description ?? "",
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tngo-store-catalogue-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadCsvTemplate() {
  const sample = [
    TNGO_CANONICAL_HEADERS.join(","),
    [
      "TNGO Cerakote Range Kit",
      "tngo-cerakote-range-kit",
      "TNGO Collabs",
      "TNGO-CK-001",
      "149.00",
      "179.00",
      "68.00",
      "25",
      "tngo-collabs",
      "Range Gear",
      "collab",
      "false",
      "18",
      "",
      "CK-001",
      "Custom Cerakote",
      "draft",
      "Limited-run TNGO Collab range kit with custom Cerakote finish.",
      "TNGO Cerakote Range Kit | TNGO Store",
      "Shop the limited-run TNGO Cerakote Range Kit. TNGO Members save 10% and earn Loyalty Points.",
    ]
      .map(escapeCsvCell)
      .join(","),
  ].join("\n");
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "tngo-store-import-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function BulkCsvModal({
  scope,
  onClose,
  onComplete,
}: {
  scope: string;
  onClose: () => void;
  onComplete: (summary: string) => void;
}) {
  const [raw, setRaw] = useState<ParsedRawCsv | null>(null);
  const [fileName, setFileName] = useState("");
  const [mapping, setMapping] = useState<TngoCsvField[]>([]);
  const [options, setOptions] = useState<CsvTransformOptions>(DEFAULT_TRANSFORM_OPTIONS);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function ingestText(text: string, sourceLabel: string) {
    setError("");
    const parsed = parseRawCsv(text);
    if (!parsed.headers.length || !parsed.rows.length) {
      setError("File needs a header row and at least one product row.");
      return;
    }
    setRaw(parsed);
    setFileName(sourceLabel);
    setMapping(autoMapCsvHeaders(parsed.headers));
    setPasteMode(false);
  }

  function handleFile(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => ingestText(String(reader.result ?? ""), file.name);
    reader.readAsText(file);
  }

  const mappedRows = useMemo(
    () => (raw ? buildMappedCsvRows(raw.rows, mapping, options) : []),
    [raw, mapping, options],
  );
  const validRows = useMemo(() => mappedRows.filter((r) => !r.error), [mappedRows]);
  const invalidCount = mappedRows.length - validRows.length;

  const hasTitle = mapping.includes("title");
  const hasPriceOrCost =
    mapping.includes("price") || mapping.includes("cost") || mapping.includes("compare_at");

  function downloadCleanedCsv() {
    if (!validRows.length) return;
    const csv = serializeCleanTngoCsv(mappedRows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tngo-cleaned-${fileName.replace(/\.[^.]+$/, "") || "catalogue"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function runImport() {
    if (!validRows.length) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/shop/studio/products/bulk", {
        method: "POST",
        cache: "no-store",
        headers: {
          "content-type": "application/json",
          "x-tngo-account-scope": scope,
        },
        body: JSON.stringify({ items: validRows.map((r) => r.payload) }),
      });
      if (!response.ok) throw new Error("Bulk import failed. Check mapped columns and retry.");
      const result = (await response.json()) as {
        created: number;
        updated: number;
        errors: Array<{ row: number; error: string }>;
      };
      onComplete(
        `Smart CSV import complete: ${result.created} created, ${result.updated} updated${
          result.errors.length ? `, ${result.errors.length} skipped` : ""
        }.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="ps-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Smart CSV Formatter and Importer"
    >
      <div className="ps-modal" style={{ maxWidth: 960 }}>
        <div className="ps-card-head">
          <div>
            <p className="ps-eyebrow" style={{ marginBottom: 4 }}>
              MANUFACTURER · DISTRIBUTOR · SHOPIFY · WOOCOMMERCE
            </p>
            <h2 className="ps-card-title">Smart CSV Formatter &amp; Column Mapper</h2>
            <p className="ps-card-hint">
              Drop ANY manufacturer or distributor sheet (CSV, TSV, or semicolon-separated). We
              auto-map columns, strip HTML, calculate margins, detect FFL items, and optimize SEO.
            </p>
          </div>
          <button type="button" className="ps-btn ps-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="ps-toolbar">
          <label className="ps-btn ps-btn-primary ps-btn-sm">
            Upload Any Manufacturer CSV / TSV
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
              hidden
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
          </label>
          <button
            type="button"
            className="ps-btn ps-btn-sm"
            onClick={() => setPasteMode((v) => !v)}
          >
            {pasteMode ? "Hide Paste Box" : "Paste Spreadsheet Text"}
          </button>
          <button type="button" className="ps-btn ps-btn-sm" onClick={downloadCsvTemplate}>
            Download TNGO Template
          </button>
          {raw && (
            <button
              type="button"
              className="ps-btn ps-btn-sm"
              onClick={() => {
                setRaw(null);
                setMapping([]);
                setFileName("");
              }}
            >
              Reset
            </button>
          )}
        </div>

        {pasteMode && (
          <div className="ps-card" style={{ marginBottom: 16, padding: 14 }}>
            <label className="ps-field">
              <span className="ps-label">
                Paste directly from Excel, Google Sheets, Lipsey&apos;s, RSR, or Shopify CSV
              </span>
              <textarea
                className="ps-textarea"
                placeholder="Paste rows with header line here…"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="ps-btn ps-btn-primary ps-btn-sm"
              onClick={() => ingestText(pasteText, "pasted-sheet.csv")}
            >
              Analyze &amp; Auto-Map Columns
            </button>
          </div>
        )}

        {error && <div className="ps-alert">{error}</div>}

        {raw && (
          <>
            {/* Step 1: Visual Column Mapper */}
            <div className="ps-card" style={{ marginBottom: 16, padding: 16 }}>
              <div className="ps-card-head" style={{ marginBottom: 10 }}>
                <div>
                  <h3 className="ps-card-title" style={{ fontSize: 14 }}>
                    1. Column Mapping — {fileName} ({raw.rows.length} rows, delimiter:{" "}
                    {raw.delimiter === "\t" ? "TAB" : `"${raw.delimiter}"`})
                  </h3>
                  <p className="ps-card-hint">
                    Auto-mapped {mapping.filter((m) => m !== "ignore").length} of{" "}
                    {raw.headers.length} columns. Adjust any dropdown below.
                  </p>
                </div>
                <div className="ps-header-actions">
                  <span
                    className="ps-seo-score-pill"
                    data-grade={hasTitle && hasPriceOrCost ? "Excellent" : "Needs Work"}
                  >
                    {hasTitle && hasPriceOrCost
                      ? "Required fields mapped"
                      : "Map Title + Price (or Cost)"}
                  </span>
                </div>
              </div>

              <div className="ps-table-wrap" style={{ maxHeight: 230, overflowY: "auto" }}>
                <table className="ps-table">
                  <thead>
                    <tr>
                      <th>Manufacturer Column</th>
                      <th>Sample Value (Row 1)</th>
                      <th>Maps To TNGO Field</th>
                    </tr>
                  </thead>
                  <tbody>
                    {raw.headers.map((header, idx) => (
                      <tr key={`${header}-${idx}`}>
                        <td style={{ fontWeight: 700 }}>{header}</td>
                        <td
                          style={{
                            color: "#4A4F55",
                            maxWidth: 260,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {raw.rows[0]?.[idx] || "—"}
                        </td>
                        <td>
                          <select
                            aria-label={`Map column ${header}`}
                            className="ps-select"
                            style={{ minHeight: 34, width: "100%" }}
                            value={mapping[idx] ?? "ignore"}
                            onChange={(e) => {
                              const next = [...mapping];
                              next[idx] = e.target.value as TngoCsvField;
                              setMapping(next);
                            }}
                          >
                            {TNGO_FIELD_META.map((item) => (
                              <option key={item.field} value={item.field}>
                                {item.label}
                                {item.required ? " *" : ""}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Step 2: Auto-Clean & Pricing Transforms */}
            <div className="ps-card" style={{ marginBottom: 16, padding: 16 }}>
              <h3 className="ps-card-title" style={{ fontSize: 14, marginBottom: 12 }}>
                2. Auto-Clean, Pricing &amp; SEO Rules
              </h3>
              <div className="ps-grid-3">
                <label className="ps-field">
                  <span className="ps-label">Default Collection</span>
                  <select
                    className="ps-select"
                    value={options.defaultCollection}
                    onChange={(e) => setOptions({ ...options, defaultCollection: e.target.value })}
                  >
                    <option value="all">All Gear</option>
                    <option value="tngo-collabs">TNGO Collabs</option>
                    <option value="kit-boxes">Monthly Kit Boxes</option>
                    <option value="range-gear">Range Gear</option>
                    <option value="optics-parts">Optics &amp; Parts</option>
                    <option value="apparel">Apparel</option>
                  </select>
                </label>

                <label className="ps-field">
                  <span className="ps-label">Default Status</span>
                  <select
                    className="ps-select"
                    value={options.defaultStatus}
                    onChange={(e) =>
                      setOptions({
                        ...options,
                        defaultStatus: e.target.value as "draft" | "published" | "archived",
                      })
                    }
                  >
                    <option value="draft">Draft (Review First)</option>
                    <option value="published">Published Live Immediately</option>
                  </select>
                </label>

                <label className="ps-field">
                  <span className="ps-label">Markup % (if only Dealer Cost)</span>
                  <input
                    className="ps-input"
                    inputMode="numeric"
                    value={String(options.markupPctFromCost)}
                    onChange={(e) =>
                      setOptions({
                        ...options,
                        markupPctFromCost: Math.max(
                          0,
                          Number.parseInt(e.target.value || "0", 10) || 0,
                        ),
                      })
                    }
                  />
                </label>
              </div>

              <div className="ps-check-row">
                <label className="ps-checkbox">
                  <input
                    type="checkbox"
                    checked={options.stripHtml}
                    onChange={(e) => setOptions({ ...options, stripHtml: e.target.checked })}
                  />
                  <span>Strip HTML tags (Shopify/WooCommerce cleanup)</span>
                </label>
                <label className="ps-checkbox">
                  <input
                    type="checkbox"
                    checked={options.autoOptimizeSeo}
                    onChange={(e) => setOptions({ ...options, autoOptimizeSeo: e.target.checked })}
                  />
                  <span>Auto-generate Google SEO Title &amp; Meta Description</span>
                </label>
                <label className="ps-checkbox">
                  <input
                    type="checkbox"
                    checked={options.autoDetectFfl}
                    onChange={(e) => setOptions({ ...options, autoDetectFfl: e.target.checked })}
                  />
                  <span>Auto-detect FFL regulated items</span>
                </label>
              </div>
            </div>

            {/* Step 3: Live Cleaned Preview */}
            <div
              className="ps-table-wrap"
              style={{ marginBottom: 16, maxHeight: 240, overflowY: "auto" }}
            >
              <table className="ps-table">
                <thead>
                  <tr>
                    <th>Line</th>
                    <th>Title &amp; Brand</th>
                    <th>Clean Slug</th>
                    <th>Retail / Cost</th>
                    <th>Stock</th>
                    <th>Flags &amp; Status</th>
                  </tr>
                </thead>
                <tbody>
                  {mappedRows.slice(0, 30).map((r) => (
                    <tr key={r.line}>
                      <td>{r.line}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{String(r.payload.title || "—")}</div>
                        <div style={{ fontSize: "var(--text-xs)", color: "#4A4F55" }}>
                          {String(r.payload.brand || "TNGO")}
                          {r.payload.sku ? ` · ${String(r.payload.sku)}` : ""}
                        </div>
                      </td>
                      <td style={{ fontSize: "var(--text-xs)" }}>
                        {String(r.payload.slug || "—")}
                      </td>
                      <td>
                        ${(Number(r.payload.priceMinor || 0) / 100).toFixed(2)}
                        {r.payload.costMinor ? (
                          <span
                            style={{ fontSize: "var(--text-xs)", color: "#4A4F55", marginLeft: 6 }}
                          >
                            (Cost ${(Number(r.payload.costMinor) / 100).toFixed(2)})
                          </span>
                        ) : null}
                      </td>
                      <td>{String(r.payload.stock ?? 0)}</td>
                      <td style={{ fontSize: "var(--text-xs)", fontWeight: r.error ? 700 : 400 }}>
                        {r.error
                          ? r.error
                          : ["Ready", r.payload.requiresFfl ? "FFL" : "", ...r.warnings]
                              .filter(Boolean)
                              .join(" · ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              className="ps-header-actions"
              style={{ justifyContent: "space-between", alignItems: "center" }}
            >
              <span style={{ fontSize: "var(--text-xs)", color: "#4A4F55" }}>
                {validRows.length} ready to import
                {invalidCount > 0 ? ` · ${invalidCount} rows need attention` : ""} (up to 100 per
                batch)
              </span>
              <div className="ps-header-actions">
                <button
                  type="button"
                  className="ps-btn"
                  disabled={!validRows.length}
                  onClick={downloadCleanedCsv}
                >
                  Download Clean TNGO CSV
                </button>
                <button
                  type="button"
                  className="ps-btn ps-btn-primary"
                  disabled={busy || validRows.length === 0}
                  onClick={() => void runImport()}
                >
                  {busy ? "Importing…" : `Import ${validRows.length} Products Now`}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
