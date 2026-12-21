export type ProductSpec = { label: string; value: string };

export type ProductVariant = {
  id: string;
  title: string;
  sku: string;
  priceMinor: number;
  stock: number;
  options: Record<string, string>;
};

export type ProductGalleryImage = {
  id: string;
  url: string;
  alt: string;
};

export type SeoProductInput = {
  id?: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  description?: string | null;
  brand?: string | null;
  sku?: string | null;
  collection?: string | null;
  category?: string | null;
  priceMinor: number;
  compareAtMinor?: number | null;
  currency?: string | null;
  stock: number;
  gtin?: string | null;
  mpn?: string | null;
  condition?: string | null;
  requiresFfl?: boolean;
  memberDiscountPct?: number;
  loyaltyPointsMultiplier?: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
  seoFocusKeyword?: string | null;
  imageAlt?: string | null;
  imageUrl?: string | null;
  gallery?: ProductGalleryImage[];
  specs?: ProductSpec[];
  updatedAt?: string | null;
};

export type SeoCheckItem = {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
  weight: number;
};

export type SeoAnalysis = {
  score: number;
  grade: "Excellent" | "Good" | "Needs Work";
  checks: SeoCheckItem[];
  serp: {
    title: string;
    url: string;
    description: string;
  };
};

export const SHOP_ORIGIN = "https://shop.tngo.tv";

export function slugifyProductTitle(input: string): string {
  const cleaned = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
  if (cleaned === "cart" || cleaned === "orders") return `${cleaned}-item`;
  return cleaned;
}

function formatMoneySimple(minor: number, currency = "USD") {
  const amount = (minor / 100).toFixed(2);
  return currency === "USD" ? `$${amount}` : `${amount} ${currency}`;
}

export function autoGenerateProductSeo(input: {
  title: string;
  brand?: string | null;
  category?: string | null;
  collection?: string | null;
  description?: string | null;
  priceMinor?: number;
  memberDiscountPct?: number;
  requiresFfl?: boolean;
}) {
  const title = input.title.trim();
  const brand = (input.brand ?? "").trim();
  const suffix = " | TNGO Store";
  let baseTitle =
    brand && !title.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${title}` : title;
  if (baseTitle.length + suffix.length > 60) {
    baseTitle = baseTitle.slice(0, Math.max(20, 60 - suffix.length)).trim();
  }
  const seoTitle = baseTitle ? `${baseTitle}${suffix}` : "TNGO Store";

  const pricePart =
    input.priceMinor && input.priceMinor > 0 ? ` ${formatMoneySimple(input.priceMinor)}` : "";
  const discount = input.memberDiscountPct ?? 10;
  const memberPart = discount > 0 ? `. TNGO members save ${discount}%.` : ".";
  const shipPart = input.requiresFfl
    ? " Ships to a licensed dealer of your choice."
    : " Available from the TNGO Store at shop.tngo.tv.";

  const rawDesc = (input.description ?? "").trim();
  const opening = rawDesc
    ? rawDesc.length > 105
      ? `${rawDesc.slice(0, 105).trim()}…`
      : rawDesc.replace(/\.$/, "")
    : `Shop ${brand ? `${brand} ` : ""}${title}${pricePart}`;
  let seoDescription = `${opening}${memberPart}${shipPart}`;
  if (seoDescription.length > 160) {
    seoDescription = `${seoDescription.slice(0, 157).trim()}…`;
  }

  const slug = slugifyProductTitle(
    brand && !title.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${title}` : title,
  );
  const imageAlt =
    `${brand ? `${brand} ` : ""}${title}${input.category ? ` — ${input.category}` : ""} on TNGO Store`.trim();
  const focusKeyword = `${brand ? `${brand} ` : ""}${title}`
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(" ");

  return { seoTitle, seoDescription, slug, imageAlt, seoFocusKeyword: focusKeyword };
}

export function analyzeProductSeo(input: SeoProductInput): SeoAnalysis {
  const title = input.title.trim();
  const seoTitle = (
    input.seoTitle?.trim() || (title ? `${title} | TNGO Store` : "TNGO Store")
  ).trim();
  const seoDescription = (input.seoDescription?.trim() || input.description?.trim() || "").trim();
  const slug = input.slug.trim();
  const keyword = (input.seoFocusKeyword ?? "").trim().toLowerCase();
  const checks: SeoCheckItem[] = [];

  // 1. SEO Title length (15 pts)
  if (seoTitle.length >= 35 && seoTitle.length <= 62) {
    checks.push({
      id: "seo-title",
      label: "SEO Title Length",
      status: "pass",
      detail: `${seoTitle.length} chars (ideal 35–60 for Google SERP)`,
      weight: 15,
    });
  } else if (seoTitle.length > 0) {
    checks.push({
      id: "seo-title",
      label: "SEO Title Length",
      status: "warn",
      detail: `${seoTitle.length} chars — aim for 35–60 chars so Google won't truncate it`,
      weight: 8,
    });
  } else {
    checks.push({
      id: "seo-title",
      label: "SEO Title Length",
      status: "fail",
      detail: "Add a product title or custom SEO title",
      weight: 0,
    });
  }

  // 2. Meta Description (15 pts)
  if (seoDescription.length >= 110 && seoDescription.length <= 165) {
    checks.push({
      id: "meta-desc",
      label: "Meta Description",
      status: "pass",
      detail: `${seoDescription.length} chars (ideal 110–160 for click-through rate)`,
      weight: 15,
    });
  } else if (seoDescription.length >= 40) {
    checks.push({
      id: "meta-desc",
      label: "Meta Description",
      status: "warn",
      detail: `${seoDescription.length} chars — target 110–160 chars`,
      weight: 8,
    });
  } else {
    checks.push({
      id: "meta-desc",
      label: "Meta Description",
      status: "fail",
      detail: "Write a compelling 110–160 char meta description",
      weight: 0,
    });
  }

  // 3. Clean URL Slug (10 pts)
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 3 && slug.length <= 75) {
    checks.push({
      id: "url-slug",
      label: "Clean Canonical URL",
      status: "pass",
      detail: `/shop/${slug}`,
      weight: 10,
    });
  } else {
    checks.push({
      id: "url-slug",
      label: "Clean Canonical URL",
      status: "fail",
      detail: "Use lowercase words separated by hyphens (3–75 chars)",
      weight: 0,
    });
  }

  // 4. Focus Keyword Placement (15 pts)
  if (keyword) {
    const inTitle = seoTitle.toLowerCase().includes(keyword);
    const inDesc = seoDescription.toLowerCase().includes(keyword);
    const inSlug = slug.includes(slugifyProductTitle(keyword).slice(0, 20));
    const hits = [inTitle, inDesc, inSlug].filter(Boolean).length;
    checks.push({
      id: "focus-keyword",
      label: "Focus Keyword Signal",
      status: hits >= 2 ? "pass" : "warn",
      detail:
        hits >= 2
          ? `Found in ${[inTitle && "title", inDesc && "description", inSlug && "URL"].filter(Boolean).join(", ")}`
          : `Include "${input.seoFocusKeyword}" in both SEO title and meta description`,
      weight: hits >= 2 ? 15 : 7,
    });
  } else {
    checks.push({
      id: "focus-keyword",
      label: "Focus Keyword Signal",
      status: "warn",
      detail: "Set a focus keyword to measure search relevance",
      weight: 5,
    });
  }

  // 5. Rich Product Copy & Specs (15 pts)
  const descLen = (input.description ?? "").trim().length;
  const specCount = input.specs?.filter((s) => s.label.trim() && s.value.trim()).length ?? 0;
  if (descLen >= 120 && specCount >= 2) {
    checks.push({
      id: "rich-copy",
      label: "Description & Tech Specs",
      status: "pass",
      detail: `${descLen} chars + ${specCount} structured spec rows for Google rich snippets`,
      weight: 15,
    });
  } else if (descLen >= 40 || specCount >= 1) {
    checks.push({
      id: "rich-copy",
      label: "Description & Tech Specs",
      status: "warn",
      detail: "Add 120+ chars of description and at least 2 technical specs",
      weight: 8,
    });
  } else {
    checks.push({
      id: "rich-copy",
      label: "Description & Tech Specs",
      status: "fail",
      detail: "Add product copy and technical specifications",
      weight: 0,
    });
  }

  // 6. Media & Alt Text (15 pts)
  const hasImage = Boolean(input.imageUrl);
  const hasAlt = Boolean(input.imageAlt?.trim());
  if (hasImage && hasAlt) {
    checks.push({
      id: "media-alt",
      label: "Image & SEO Alt Text",
      status: "pass",
      detail: "4:5 WebP hero image with descriptive alt text ready for Google Images",
      weight: 15,
    });
  } else if (hasImage) {
    checks.push({
      id: "media-alt",
      label: "Image & SEO Alt Text",
      status: "warn",
      detail: "Add descriptive image alt text for Google Images & accessibility",
      weight: 8,
    });
  } else {
    checks.push({
      id: "media-alt",
      label: "Image & SEO Alt Text",
      status: "fail",
      detail: "Upload a primary product image",
      weight: 0,
    });
  }

  // 7. Google Shopping Identifiers (Brand / SKU / GTIN / MPN) (15 pts)
  const hasBrand = Boolean(input.brand?.trim());
  const hasId = Boolean(input.gtin?.trim() || input.mpn?.trim() || input.sku?.trim());
  if (hasBrand && hasId) {
    checks.push({
      id: "shopping-ids",
      label: "Google Shopping & Schema IDs",
      status: "pass",
      detail: "Brand + SKU/GTIN/MPN populated for Google Merchant Center",
      weight: 15,
    });
  } else if (hasBrand || hasId) {
    checks.push({
      id: "shopping-ids",
      label: "Google Shopping & Schema IDs",
      status: "warn",
      detail: "Add Brand and SKU/UPC/MPN for maximum Google Shopping visibility",
      weight: 8,
    });
  } else {
    checks.push({
      id: "shopping-ids",
      label: "Google Shopping & Schema IDs",
      status: "fail",
      detail: "Add Brand and SKU/GTIN/MPN",
      weight: 0,
    });
  }

  const score = Math.min(
    100,
    checks.reduce((sum, item) => sum + item.weight, 0),
  );
  const grade = score >= 85 ? "Excellent" : score >= 60 ? "Good" : "Needs Work";

  return {
    score,
    grade,
    checks,
    serp: {
      title: seoTitle.slice(0, 65),
      url: `${SHOP_ORIGIN}/shop/${slug || "your-product"}`,
      description:
        seoDescription.slice(0, 160) ||
        "Add a meta description to control how this product appears on Google Search.",
    },
  };
}

function schemaCondition(condition?: string | null) {
  if (condition === "refurbished") return "https://schema.org/RefurbishedCondition";
  if (condition === "used") return "https://schema.org/UsedCondition";
  return "https://schema.org/NewCondition";
}

export function buildProductJsonLd(product: SeoProductInput) {
  const url = `${SHOP_ORIGIN}/shop/${encodeURIComponent(product.slug)}`;
  const images = [
    ...(product.imageUrl
      ? [
          product.imageUrl.startsWith("http")
            ? product.imageUrl
            : `${SHOP_ORIGIN}${product.imageUrl}`,
        ]
      : []),
    ...(product.gallery ?? []).map((img) =>
      img.url.startsWith("http") ? img.url : `${SHOP_ORIGIN}${img.url}`,
    ),
  ];

  const productNode: Record<string, unknown> = {
    "@type": "Product",
    "@id": `${url}#product`,
    name: product.title,
    url,
    description:
      product.seoDescription?.trim() ||
      product.description?.trim() ||
      `${product.title} available at TNGO Store.`,
    ...(images.length ? { image: images } : {}),
    ...(product.sku ? { sku: product.sku } : {}),
    ...(product.gtin ? { gtin: product.gtin } : {}),
    ...(product.mpn ? { mpn: product.mpn } : {}),
    ...(product.category ? { category: product.category } : {}),
    brand: {
      "@type": "Brand",
      name: product.brand?.trim() || "TNGO",
    },
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: product.currency || "USD",
      price: (product.priceMinor / 100).toFixed(2),
      availability:
        product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      itemCondition: schemaCondition(product.condition),
      seller: {
        "@type": "Organization",
        name: "TNGO Store",
        url: SHOP_ORIGIN,
      },
    },
  };

  if (product.specs?.length) {
    productNode.additionalProperty = product.specs
      .filter((s) => s.label.trim() && s.value.trim())
      .map((spec) => ({
        "@type": "PropertyValue",
        name: spec.label.trim(),
        value: spec.value.trim(),
      }));
  }

  const breadcrumbNode = {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "TNGO Store",
        item: `${SHOP_ORIGIN}/`,
      },
      ...(product.collection === "tngo-collabs"
        ? [
            {
              "@type": "ListItem",
              position: 2,
              name: "TNGO Collabs",
              item: `${SHOP_ORIGIN}/?collection=tngo-collabs`,
            },
            {
              "@type": "ListItem",
              position: 3,
              name: product.title,
              item: url,
            },
          ]
        : [
            {
              "@type": "ListItem",
              position: 2,
              name: product.title,
              item: url,
            },
          ]),
    ],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [productNode, breadcrumbNode],
  };
}

export function buildCatalogueJsonLd(
  products: Array<{
    slug: string;
    title: string;
    price_minor: number;
    currency: string;
    image: string | null;
  }>,
) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SHOP_ORIGIN}/#organization`,
        name: "TNGO Store",
        url: SHOP_ORIGIN,
        sameAs: ["https://tngo.tv"],
      },
      {
        "@type": "CollectionPage",
        "@id": `${SHOP_ORIGIN}/#catalogue`,
        name: "TNGO Store — Precision Gear & TNGO Collabs",
        url: `${SHOP_ORIGIN}/`,
        description:
          "Precision gear, TNGO Collabs, custom Cerakote releases, and range equipment with Member Discounts and Loyalty Points.",
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: products.length,
          itemListElement: products.slice(0, 48).map((item, idx) => ({
            "@type": "ListItem",
            position: idx + 1,
            url: `${SHOP_ORIGIN}/shop/${encodeURIComponent(item.slug)}`,
            name: item.title,
          })),
        },
      },
    ],
  };
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildShopSitemapXml(
  products: Array<{
    slug: string;
    title: string;
    image: string | null;
    updated_at?: string | null;
  }>,
): string {
  const collectionSlugs = [
    "tngo-collabs",
    "firearms",
    "optics",
    "ammunition",
    "accessories",
    "apparel",
  ];
  const entries = [
    `  <url>\n    <loc>${SHOP_ORIGIN}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    `  <url>\n    <loc>${SHOP_ORIGIN}/shop/configurator</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.9</priority>\n  </url>`,
    `  <url>\n    <loc>${SHOP_ORIGIN}/shop/dealers</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.9</priority>\n  </url>`,
    `  <url>\n    <loc>${SHOP_ORIGIN}/shop/ffl-guide</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`,
    ...collectionSlugs.map(
      (slug) =>
        `  <url>\n    <loc>${SHOP_ORIGIN}/shop/collections/${encodeURIComponent(slug)}</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
    ),
    ...products.map((p) => {
      const loc = `${SHOP_ORIGIN}/shop/${encodeURIComponent(p.slug)}`;
      const lastmod = p.updated_at ? new Date(p.updated_at.replace(" ", "T") + "Z") : null;
      const lastmodTag =
        lastmod && !Number.isNaN(lastmod.getTime())
          ? `\n    <lastmod>${lastmod.toISOString()}</lastmod>`
          : "";
      const imageTag = p.image
        ? `\n    <image:image>\n      <image:loc>${escapeXml(
            p.image.startsWith("http") ? p.image : `${SHOP_ORIGIN}${p.image}`,
          )}</image:loc>\n      <image:title>${escapeXml(p.title)}</image:title>\n    </image:image>`
        : "";
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>${lastmodTag}\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>${imageTag}\n  </url>`;
    }),
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...entries,
    "</urlset>",
  ].join("\n");
}

export function buildGoogleMerchantFeedXml(
  products: Array<{
    id: string;
    slug: string;
    title: string;
    description?: string | null;
    brand?: string | null;
    sku?: string | null;
    category?: string | null;
    collection?: string | null;
    price_minor: number;
    compare_at_minor?: number | null;
    currency: string;
    stock: number;
    gtin?: string | null;
    mpn?: string | null;
    condition?: string | null;
    image: string | null;
    gallery?: ProductGalleryImage[];
  }>,
): string {
  const items = products.map((p) => {
    const link = `${SHOP_ORIGIN}/shop/${encodeURIComponent(p.slug)}`;
    const imageLink = p.image
      ? p.image.startsWith("http")
        ? p.image
        : `${SHOP_ORIGIN}${p.image}`
      : "";
    const availability = p.stock > 0 ? "in_stock" : "out_of_stock";
    const price = `${(p.price_minor / 100).toFixed(2)} ${p.currency || "USD"}`;
    const condition = p.condition === "refurbished" || p.condition === "used" ? p.condition : "new";
    const lines = [
      "    <item>",
      `      <g:id>${escapeXml(p.sku || p.id)}</g:id>`,
      `      <g:title>${escapeXml(p.title)}</g:title>`,
      `      <g:description>${escapeXml((p.description || p.title).slice(0, 5000))}</g:description>`,
      `      <g:link>${escapeXml(link)}</g:link>`,
      ...(imageLink ? [`      <g:image_link>${escapeXml(imageLink)}</g:image_link>`] : []),
      ...(p.gallery ?? [])
        .slice(0, 9)
        .map(
          (img) =>
            `      <g:additional_image_link>${escapeXml(
              img.url.startsWith("http") ? img.url : `${SHOP_ORIGIN}${img.url}`,
            )}</g:additional_image_link>`,
        ),
      `      <g:availability>${availability}</g:availability>`,
      `      <g:price>${escapeXml(price)}</g:price>`,
      `      <g:brand>${escapeXml(p.brand || "TNGO")}</g:brand>`,
      ...(p.gtin ? [`      <g:gtin>${escapeXml(p.gtin)}</g:gtin>`] : []),
      ...(p.mpn ? [`      <g:mpn>${escapeXml(p.mpn)}</g:mpn>`] : []),
      `      <g:condition>${condition}</g:condition>`,
      ...(p.category
        ? [`      <g:product_type>${escapeXml(p.category)}</g:product_type>`]
        : p.collection
          ? [`      <g:product_type>${escapeXml(p.collection)}</g:product_type>`]
          : []),
      "    </item>",
    ];
    return lines.join("\n");
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    "    <title>TNGO Store Product Feed</title>",
    `    <link>${SHOP_ORIGIN}/</link>`,
    "    <description>Official TNGO Store catalogue for Google Merchant Center.</description>",
    ...items,
    "  </channel>",
    "</rss>",
  ].join("\n");
}
