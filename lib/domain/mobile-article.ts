import {
  parseBody,
  safeHref,
  toFeedItem,
  type NewsArticleRecord,
  type NewsBlock,
  type NewsSpan,
} from "./news";

/** The published article, with only the body blocks and text marks a phone can draw. */
export function mobileArticle(article: NewsArticleRecord) {
  return { ...toFeedItem(article), body: parseBody(article.bodyJson).flatMap(mobileBlock) };
}

function mobileSpans(spans: unknown): NewsSpan[] {
  if (!Array.isArray(spans)) return [];
  return spans.flatMap((span: Partial<NewsSpan> | null) => {
    if (!span || typeof span.t !== "string" || !span.t) return [];
    const href = safeHref(span.href);
    return [
      {
        t: span.t,
        ...(span.b ? { b: 1 as const } : {}),
        ...(span.i ? { i: 1 as const } : {}),
        ...(href ? { href } : {}),
      },
    ];
  });
}

function mobileBlock(block: NewsBlock): NewsBlock[] {
  if (!block || typeof block !== "object") return [];
  if (block.type === "hr") return [{ type: "hr" }];
  if (block.type === "image")
    return typeof block.src === "string" && /^\/news\/[^\s\\]+$/.test(block.src)
      ? [{ type: "image", src: block.src, alt: block.alt ?? "", credit: block.credit ?? "" }]
      : [];
  if (block.type === "film")
    return /^[A-Za-z0-9_-]{1,80}$/.test(block.id) ? [{ type: "film", id: block.id }] : [];
  if ("items" in block) {
    const items = Array.isArray(block.items)
      ? block.items.map(mobileSpans).filter((item) => item.length)
      : [];
    return items.length ? [{ type: block.type, items }] : [];
  }
  if (!("spans" in block) || !["h2", "h3", "h4", "p", "quote"].includes(block.type)) return [];
  const spans = mobileSpans(block.spans);
  return spans.length ? [{ type: block.type, spans }] : [];
}
