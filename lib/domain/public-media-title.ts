export function publicMediaTitle(value: unknown) {
  const title = publicText(value)
    .replace(/\.(?:mp4|mov|m4v|webm|mkv|avif|jpe?g|png|webp)$/i, "")
    .replace(/(?:^|\s)(?:reel spec|final|draft \d+|v\d+)(?:\s|$)/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return title || "Official film";
}

export function publicText(value: unknown, fallback = "", maximum = 500) {
  if (typeof value !== "string") return fallback;
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized.slice(0, maximum) || fallback;
}
