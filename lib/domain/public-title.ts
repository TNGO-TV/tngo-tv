const EXPORT_TITLE = /\b(class|export|project x|\d+\s*seconds|reel|final|v\d+)\b/i;

export function publicCardTitle(value: string) {
  const title = value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!title || EXPORT_TITLE.test(title)) return "";
  return title;
}
