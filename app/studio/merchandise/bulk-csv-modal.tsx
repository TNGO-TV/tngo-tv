"use client";
import { useState } from "react";
import { slugifyProductTitle } from "../../../lib/domain/shop-seo";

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

const CSV_HEADERS = [
  "title",
  "slug",
  "brand",
  "sku",
  "price",
  "compare_at",
  "cost",
  "stock",
  "collection",
  "category",
  "fulfillment_type",
  "requires_ffl",
  "age_gate",
  "gtin",
  "mpn",
  "badge",
  "status",
  "description",
  "seo_title",
  "seo_description",
] as const;

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function escapeCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function parseDollarsToMinor(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const [major, frac = ""] = cleaned.split(".");
  return Number(major) * 100 + Number(frac.padEnd(2, "0"));
}

export function exportProductsToCsv(products: StudioProductRow[]) {
  const lines = [
    CSV_HEADERS.join(","),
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
    CSV_HEADERS.join(","),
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

type ParsedRow = {
  line: number;
  payload: Record<string, unknown>;
  error?: string;
};

export function BulkCsvModal({
  scope,
  onClose,
  onComplete,
}: {
  scope: string;
  onClose: () => void;
  onComplete: (summary: string) => void;
}) {
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function handleFile(file: File | null) {
    if (!file) return;
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        setError("CSV needs a header row and at least one product row.");
        return;
      }
      const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
      const parsed: ParsedRow[] = [];
      for (let i = 1; i < lines.length && i <= 100; i++) {
        const values = parseCsvLine(lines[i]);
        const record: Record<string, string> = {};
        headers.forEach((h, idx) => {
          record[h] = values[idx] ?? "";
        });
        const title = record.title ?? "";
        const slug = record.slug ? slugifyProductTitle(record.slug) : slugifyProductTitle(title);
        const priceMinor = parseDollarsToMinor(record.price ?? "");
        const stock = Number.parseInt(record.stock || "0", 10);
        const compareAtMinor = parseDollarsToMinor(record.compare_at ?? "");
        const costMinor = parseDollarsToMinor(record.cost ?? "");
        const rowErrors: string[] = [];
        if (!title) rowErrors.push("Missing title");
        if (!slug) rowErrors.push("Missing slug");
        if (!priceMinor || priceMinor <= 0) rowErrors.push("Invalid price");
        if (!Number.isSafeInteger(stock) || stock < 0) rowErrors.push("Invalid stock");

        parsed.push({
          line: i + 1,
          error: rowErrors.join(", ") || undefined,
          payload: {
            title,
            slug,
            brand: record.brand || null,
            sku: record.sku || null,
            priceMinor: priceMinor ?? 0,
            compareAtMinor,
            costMinor,
            stock: Number.isSafeInteger(stock) ? stock : 0,
            collection: record.collection || "all",
            category: record.category || null,
            fulfillmentType: record.fulfillment_type || "direct",
            requiresFfl: /^(true|1|yes)$/i.test(record.requires_ffl ?? ""),
            ageGate: record.age_gate === "21" ? 21 : 18,
            gtin: record.gtin || null,
            mpn: record.mpn || null,
            badge: record.badge || null,
            status: ["draft", "published", "archived"].includes(record.status ?? "")
              ? record.status
              : "draft",
            description: record.description || null,
            seoTitle: record.seo_title || null,
            seoDescription: record.seo_description || null,
          },
        });
      }
      setRows(parsed);
    };
    reader.readAsText(file);
  }

  const validRows = rows.filter((r) => !r.error);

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
      if (!response.ok) throw new Error("Bulk import failed. Check fields and retry.");
      const result = (await response.json()) as {
        created: number;
        updated: number;
        errors: Array<{ row: number; error: string }>;
      };
      onComplete(
        `Bulk import complete: ${result.created} created, ${result.updated} updated${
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
    <div className="ps-modal-backdrop" role="dialog" aria-modal="true" aria-label="Bulk CSV Import">
      <div className="ps-modal">
        <div className="ps-card-head">
          <div>
            <h2 className="ps-card-title">Bulk CSV Product Import</h2>
            <p className="ps-card-hint">
              Up to 100 products per upload. Existing slugs update in-place; new slugs create
              products.
            </p>
          </div>
          <button type="button" className="ps-btn ps-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="ps-toolbar">
          <button type="button" className="ps-btn ps-btn-sm" onClick={downloadCsvTemplate}>
            Download CSV Template
          </button>
          <label className="ps-btn ps-btn-primary ps-btn-sm">
            Choose CSV File
            <input
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        {error && <div className="ps-alert">{error}</div>}

        {rows.length > 0 && (
          <>
            <div className="ps-table-wrap" style={{ marginBottom: 16 }}>
              <table className="ps-table">
                <thead>
                  <tr>
                    <th>Line</th>
                    <th>Title</th>
                    <th>Slug</th>
                    <th>Price</th>
                    <th>Stock</th>
                    <th>Check</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 25).map((r) => (
                    <tr key={r.line}>
                      <td>{r.line}</td>
                      <td>{String(r.payload.title || "—")}</td>
                      <td>{String(r.payload.slug || "—")}</td>
                      <td>${(Number(r.payload.priceMinor || 0) / 100).toFixed(2)}</td>
                      <td>{String(r.payload.stock ?? 0)}</td>
                      <td style={{ color: r.error ? "#fca5a5" : "#c5da20" }}>
                        {r.error ?? "Ready"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ps-header-actions" style={{ justifyContent: "flex-end" }}>
              <button
                type="button"
                className="ps-btn ps-btn-primary"
                disabled={busy || validRows.length === 0}
                onClick={() => void runImport()}
              >
                {busy ? "Importing…" : `Import ${validRows.length} Valid Products`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
