function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function array(raw: string | null | undefined): unknown[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
export const readTags = (raw?: string | null) =>
  array(raw).filter((v): v is string => typeof v === "string");
export const readSpecs = (raw?: string | null) =>
  array(raw)
    .filter(record)
    .filter((v) => typeof v.label === "string" && typeof v.value === "string")
    .map((v) => ({ label: v.label as string, value: v.value as string }));
export const readGallery = (raw?: string | null) =>
  array(raw)
    .filter(record)
    .filter(
      (v) => typeof v.id === "string" && typeof v.url === "string" && typeof v.alt === "string",
    )
    .map((v) => ({ id: v.id as string, url: v.url as string, alt: v.alt as string }));
export const readVariants = (raw?: string | null) =>
  array(raw)
    .filter(record)
    .filter(
      (v) =>
        typeof v.id === "string" &&
        typeof v.title === "string" &&
        typeof v.sku === "string" &&
        Number.isSafeInteger(v.priceMinor) &&
        Number.isSafeInteger(v.stock),
    )
    .map((v) => ({
      id: v.id as string,
      title: v.title as string,
      sku: v.sku as string,
      priceMinor: v.priceMinor as number,
      stock: v.stock as number,
      // Option values are display text only. Arbitrary nested objects never cross the boundary.
      options: record(v.options)
        ? (Object.fromEntries(
            Object.entries(v.options).filter(
              ([key, value]) =>
                ["size", "color", "colour", "finish", "material", "style", "caliber"].includes(
                  key.toLowerCase(),
                ) && typeof value === "string",
            ),
          ) as Record<string, string>)
        : {},
    }));
export function readDimensions(raw?: string | null) {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    return record(value)
      ? Object.fromEntries(
          ["lengthMm", "widthMm", "heightMm"]
            .filter((key) => typeof value[key] === "number" && Number.isFinite(value[key]))
            .map((key) => [key, value[key]]),
        )
      : {};
  } catch {
    return {};
  }
}
