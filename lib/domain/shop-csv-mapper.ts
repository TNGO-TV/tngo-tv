import { autoGenerateProductSeo, slugifyProductTitle } from "./shop-seo";

export type TngoCsvField =
  | "ignore"
  | "title"
  | "slug"
  | "brand"
  | "sku"
  | "price"
  | "compare_at"
  | "cost"
  | "stock"
  | "collection"
  | "category"
  | "fulfillment_type"
  | "requires_ffl"
  | "age_gate"
  | "gtin"
  | "mpn"
  | "badge"
  | "status"
  | "description"
  | "seo_title"
  | "seo_description";

export const TNGO_FIELD_META: Array<{
  field: TngoCsvField;
  label: string;
  required?: boolean;
}> = [
  { field: "ignore", label: "— Ignore Column —" },
  { field: "title", label: "Product Title", required: true },
  { field: "price", label: "Public Retail Price", required: true },
  { field: "cost", label: "Cost of Goods / Dealer Cost (Private)" },
  { field: "compare_at", label: "Compare-at / MSRP" },
  { field: "stock", label: "Stock / Quantity" },
  { field: "brand", label: "Brand / Manufacturer" },
  { field: "sku", label: "SKU / Item Number" },
  { field: "gtin", label: "GTIN / UPC / Barcode" },
  { field: "mpn", label: "MPN / Model #" },
  { field: "slug", label: "URL Slug" },
  { field: "collection", label: "Store Collection" },
  { field: "category", label: "Category / Product Type" },
  { field: "description", label: "Description / Body" },
  { field: "requires_ffl", label: "Requires FFL (Yes/No)" },
  { field: "fulfillment_type", label: "Fulfillment Type" },
  { field: "age_gate", label: "Age Gate (18/21)" },
  { field: "badge", label: "Merchandising Badge" },
  { field: "status", label: "Publish Status" },
  { field: "seo_title", label: "SEO Meta Title" },
  { field: "seo_description", label: "SEO Meta Description" },
];

export const TNGO_CANONICAL_HEADERS = [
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

export type CsvTransformOptions = {
  defaultCollection: string;
  defaultStatus: "draft" | "published" | "archived";
  defaultStock: number;
  markupPctFromCost: number; // e.g. 35 means retail = cost * 1.35 when price is missing
  stripHtml: boolean;
  autoOptimizeSeo: boolean;
  autoDetectFfl: boolean;
};

export const DEFAULT_TRANSFORM_OPTIONS: CsvTransformOptions = {
  defaultCollection: "all",
  defaultStatus: "draft",
  defaultStock: 10,
  markupPctFromCost: 35,
  stripHtml: true,
  autoOptimizeSeo: true,
  autoDetectFfl: true,
};

export type ParsedRawCsv = {
  delimiter: "," | ";" | "\t";
  headers: string[];
  rows: string[][];
};

export type MappedCsvRow = {
  line: number;
  payload: Record<string, unknown>;
  error?: string;
  warnings: string[];
};

const HEADER_ALIASES: Record<Exclude<TngoCsvField, "ignore">, string[]> = {
  title: [
    "title",
    "product title",
    "product name",
    "item name",
    "item description",
    "name",
    "short description",
    "product",
    "item_title",
    "item desc",
  ],
  slug: ["slug", "handle", "url handle", "url slug", "permalink"],
  brand: [
    "brand",
    "vendor",
    "manufacturer",
    "manufacturer name",
    "mfg",
    "mfg name",
    "make",
    "brand name",
  ],
  sku: [
    "sku",
    "variant sku",
    "item number",
    "item #",
    "item no",
    "item_no",
    "stock number",
    "stock #",
    "product code",
    "item code",
    "rsr stock number",
  ],
  price: [
    "price",
    "retail",
    "retail price",
    "variant price",
    "sale price",
    "regular price",
    "map",
    "map price",
    "retail map",
    "unit price",
    "your price",
    "selling price",
  ],
  compare_at: [
    "compare_at",
    "compare at",
    "compare at price",
    "variant compare at price",
    "msrp",
    "list price",
    "rrp",
    "suggested retail",
    "suggested retail price",
  ],
  cost: [
    "cost",
    "cost per item",
    "dealer cost",
    "dealer price",
    "wholesale",
    "wholesale price",
    "unit cost",
    "cogs",
    "your cost",
    "base price",
  ],
  stock: [
    "stock",
    "qty",
    "quantity",
    "qty available",
    "quantity available",
    "on hand",
    "qty on hand",
    "inventory",
    "inventory quantity",
    "variant inventory qty",
    "available",
    "in stock",
  ],
  collection: ["collection", "collections", "custom collections", "line", "series"],
  category: [
    "category",
    "product category",
    "product type",
    "type",
    "department",
    "department name",
    "class",
    "google product category",
    "item type",
  ],
  fulfillment_type: ["fulfillment_type", "fulfillment", "fulfillment service", "shipping type"],
  requires_ffl: [
    "requires_ffl",
    "ffl",
    "ffl required",
    "serialized",
    "firearm",
    "regulated",
    "ffl item",
    "atf regulated",
  ],
  age_gate: ["age_gate", "age", "min age", "minimum age", "age requirement"],
  gtin: [
    "gtin",
    "upc",
    "upc code",
    "upc_code",
    "ean",
    "barcode",
    "variant barcode",
    "gtin12",
    "gtin13",
  ],
  mpn: [
    "mpn",
    "part number",
    "part #",
    "mfg part",
    "mfg part #",
    "mfg part number",
    "manufacturer part number",
    "model",
    "model #",
    "model number",
  ],
  badge: ["badge", "ribbon", "callout", "edition", "drop badge"],
  status: ["status", "published", "state", "active"],
  description: [
    "description",
    "body",
    "body (html)",
    "body html",
    "long description",
    "full description",
    "product description",
    "details",
    "overview",
  ],
  seo_title: ["seo_title", "seo title", "meta title", "page title"],
  seo_description: ["seo_description", "seo description", "meta description"],
};

function normaliseHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectDelimiter(text: string): "," | ";" | "\t" {
  const firstLine = text.replace(/^\uFEFF/, "").split(/\r?\n/)[0] ?? "";
  let inQuotes = false;
  const counts = { ",": 0, ";": 0, "\t": 0 };
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "," || ch === ";" || ch === "\t")) {
      counts[ch] += 1;
    }
  }
  if (counts["\t"] >= counts[","] && counts["\t"] >= counts[";"] && counts["\t"] > 0) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
}

/** RFC-4180 compliant parser supporting commas, semicolons, tabs, BOM, and multi-line quoted cells. */
export function parseRawCsv(text: string): ParsedRawCsv {
  const cleaned = text.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(cleaned);
  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"' && cleaned[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && cleaned[i + 1] === "\n") {
      row.push(cell.trim());
      if (row.some(Boolean)) matrix.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      if (row.some(Boolean)) matrix.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) matrix.push(row);

  if (matrix.length === 0) return { delimiter, headers: [], rows: [] };
  return {
    delimiter,
    headers: matrix[0],
    rows: matrix.slice(1),
  };
}

export function autoMapCsvHeaders(headers: string[]): TngoCsvField[] {
  const used = new Set<TngoCsvField>();
  return headers.map((header) => {
    const norm = normaliseHeader(header);
    // Exact alias pass first
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as Array<
      [Exclude<TngoCsvField, "ignore">, string[]]
    >) {
      if (used.has(field)) continue;
      if (aliases.includes(norm)) {
        used.add(field);
        return field;
      }
    }
    // Partial contains pass for messy manufacturer headers
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as Array<
      [Exclude<TngoCsvField, "ignore">, string[]]
    >) {
      if (used.has(field)) continue;
      if (aliases.some((alias) => alias.length >= 4 && norm.includes(alias))) {
        used.add(field);
        return field;
      }
    }
    return "ignore";
  });
}

export function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function parseCurrencyToMinor(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/USD|EUR|GBP|CAD|\$|,/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned) return null;
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const [major, frac = ""] = cleaned.split(".");
  return Number(major) * 100 + Number(frac.padEnd(2, "0"));
}

export function parseStockQuantity(raw: string, fallback: number): number {
  if (!raw.trim()) return fallback;
  const lower = raw.trim().toLowerCase();
  if (lower === "out of stock" || lower === "oos" || lower === "sold out" || lower === "no") {
    return 0;
  }
  if (lower === "in stock" || lower === "yes" || lower === "available") {
    return Math.max(1, fallback);
  }
  const num = Number.parseInt(raw.replace(/[^\d-]/g, ""), 10);
  if (!Number.isSafeInteger(num) || num < 0) return fallback;
  return Math.min(num, 999999);
}

const FFL_SIGNAL_REGEX =
  /\b(handgun|pistol|revolver|rifle|shotgun|lower receiver|stripped lower|complete lower|frame|serialized|silencer|suppressor|sbr|ffl)\b/i;

export function buildMappedCsvRows(
  rows: string[][],
  mapping: TngoCsvField[],
  options: CsvTransformOptions,
): MappedCsvRow[] {
  const seenSlugs = new Set<string>();
  const output: MappedCsvRow[] = [];

  for (let i = 0; i < rows.length && i < 100; i++) {
    const rawRow = rows[i];
    const record: Partial<Record<Exclude<TngoCsvField, "ignore">, string>> = {};
    mapping.forEach((field, colIdx) => {
      if (field !== "ignore" && rawRow[colIdx] !== undefined && !record[field]) {
        record[field] = rawRow[colIdx];
      }
    });

    const warnings: string[] = [];
    const errors: string[] = [];

    const title = (record.title ?? "").trim().slice(0, 200);
    const brand = (record.brand ?? "").trim().slice(0, 100) || null;
    const sku = (record.sku ?? "").trim().slice(0, 64) || null;
    const category = (record.category ?? "").trim().slice(0, 160) || null;
    const rawDesc = (record.description ?? "").trim();
    const description = rawDesc
      ? (options.stripHtml ? stripHtmlTags(rawDesc) : rawDesc).slice(0, 8000)
      : null;

    if (!title) errors.push("Missing title");

    const costMinor = parseCurrencyToMinor(record.cost ?? "");
    const compareAtMinor = parseCurrencyToMinor(record.compare_at ?? "");
    let priceMinor = parseCurrencyToMinor(record.price ?? "");

    if (
      (!priceMinor || priceMinor <= 0) &&
      costMinor &&
      costMinor > 0 &&
      options.markupPctFromCost > 0
    ) {
      priceMinor = Math.round(costMinor * (1 + options.markupPctFromCost / 100));
      warnings.push(`Price auto-calculated (+${options.markupPctFromCost}% over cost)`);
    } else if ((!priceMinor || priceMinor <= 0) && compareAtMinor && compareAtMinor > 0) {
      priceMinor = compareAtMinor;
      warnings.push("Used MSRP as retail price");
    }

    if (!priceMinor || priceMinor <= 0) errors.push("Missing valid price");

    const stock = parseStockQuantity(record.stock ?? "", options.defaultStock);

    let baseSlug = record.slug
      ? slugifyProductTitle(record.slug)
      : slugifyProductTitle(
          brand && !title.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${title}` : title,
        );
    if (!baseSlug) baseSlug = `item-${i + 1}`;
    let slug = baseSlug;
    let suffix = 2;
    while (seenSlugs.has(slug)) {
      slug = `${baseSlug.slice(0, 110)}-${suffix}`;
      suffix++;
    }
    seenSlugs.add(slug);

    const explicitFfl = /^(true|1|yes|y|ffl|regulated|serialized)$/i.test(
      (record.requires_ffl ?? "").trim(),
    );
    const detectedFfl =
      options.autoDetectFfl &&
      FFL_SIGNAL_REGEX.test(`${title} ${category ?? ""} ${description ?? ""}`);
    const requiresFfl = explicitFfl || detectedFfl;
    if (!explicitFfl && detectedFfl) {
      warnings.push("Auto-flagged FFL transfer");
    }

    const fulfillmentType = record.fulfillment_type
      ? record.fulfillment_type.trim().toLowerCase()
      : requiresFfl
        ? "ffl"
        : options.defaultCollection === "tngo-collabs" || options.defaultCollection === "kit-boxes"
          ? "collab"
          : "direct";

    const ageGate =
      record.age_gate === "21" ||
      (requiresFfl &&
        /\b(handgun|pistol|revolver|lower|frame)\b/i.test(`${title} ${category ?? ""}`))
        ? 21
        : 18;

    const rawStatus = (record.status ?? "").trim().toLowerCase();
    const status =
      rawStatus === "published" || rawStatus === "active" || rawStatus === "true"
        ? "published"
        : rawStatus === "archived"
          ? "archived"
          : rawStatus === "draft"
            ? "draft"
            : options.defaultStatus;

    let seoTitle = (record.seo_title ?? "").trim() || null;
    let seoDescription = (record.seo_description ?? "").trim() || null;
    let imageAlt: string | null = null;
    let seoFocusKeyword: string | null = null;

    if (options.autoOptimizeSeo && title) {
      const auto = autoGenerateProductSeo({
        title,
        brand,
        category,
        collection: record.collection || options.defaultCollection,
        description,
        priceMinor: priceMinor ?? 0,
        requiresFfl,
      });
      seoTitle = seoTitle || auto.seoTitle;
      seoDescription = seoDescription || auto.seoDescription;
      imageAlt = auto.imageAlt;
      seoFocusKeyword = auto.seoFocusKeyword;
    }

    output.push({
      line: i + 2,
      error: errors.join(", ") || undefined,
      warnings,
      payload: {
        title,
        slug,
        brand,
        sku,
        priceMinor: priceMinor ?? 0,
        compareAtMinor,
        costMinor,
        stock,
        collection: record.collection?.trim() || options.defaultCollection,
        category,
        fulfillmentType,
        requiresFfl,
        ageGate,
        gtin: (record.gtin ?? "").replace(/[^\d]/g, "").slice(0, 32) || null,
        mpn: (record.mpn ?? "").trim().slice(0, 64) || null,
        badge: (record.badge ?? "").trim().slice(0, 40) || null,
        status,
        description,
        seoTitle,
        seoDescription,
        seoFocusKeyword,
        imageAlt,
      },
    });
  }

  return output;
}

function escapeCsvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export function serializeCleanTngoCsv(rows: MappedCsvRow[]): string {
  const lines = [
    TNGO_CANONICAL_HEADERS.join(","),
    ...rows
      .filter((r) => !r.error)
      .map(({ payload: p }) =>
        [
          p.title,
          p.slug,
          p.brand ?? "",
          p.sku ?? "",
          ((Number(p.priceMinor) || 0) / 100).toFixed(2),
          p.compareAtMinor ? (Number(p.compareAtMinor) / 100).toFixed(2) : "",
          p.costMinor !== null && p.costMinor !== undefined
            ? (Number(p.costMinor) / 100).toFixed(2)
            : "",
          p.stock ?? 0,
          p.collection ?? "all",
          p.category ?? "",
          p.fulfillmentType ?? "direct",
          p.requiresFfl ? "true" : "false",
          p.ageGate ?? 18,
          p.gtin ?? "",
          p.mpn ?? "",
          p.badge ?? "",
          p.status ?? "draft",
          p.description ?? "",
          p.seoTitle ?? "",
          p.seoDescription ?? "",
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
  ];
  return lines.join("\n");
}
