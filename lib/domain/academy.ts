export const ACADEMY_LEVELS = ["beginner", "intermediate", "advanced", "all_levels"] as const;
export const ACADEMY_ACCESS_MODELS = ["free", "paid"] as const;
export const ACADEMY_LESSON_TYPES = ["video", "article"] as const;
export const ACADEMY_OPPORTUNITY_TYPES = [
  "sponsorship",
  "presented_by",
  "resource_offer",
] as const;

export function academySlug(value: unknown, maxLength = 90) {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
}

export function academyText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\r\n?/g, "\n").slice(0, maxLength);
}

export function academyStringList(value: unknown, maximumItems = 20) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().replace(/\s+/g, " ").slice(0, 300))
    .filter(Boolean)
    .slice(0, maximumItems);
}

export function isOneOf<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): value is T[number] {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}

export function validAcademyIdempotencyKey(value: string) {
  return value.length >= 16 && value.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(value);
}

export function academyCurrency(value: unknown) {
  return typeof value === "string" && /^[A-Za-z]{3}$/.test(value.trim())
    ? value.trim().toUpperCase()
    : "";
}
