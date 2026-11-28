export type BrandVideoFormat = "standard" | "short_form";

/** Eligibility uses provider-confirmed source dimensions, never browser claims. */
export function shortFormEligible(width: unknown, height: unknown, durationMs: unknown): boolean {
  return (
    typeof width === "number" &&
    Number.isSafeInteger(width) &&
    width > 0 &&
    typeof height === "number" &&
    Number.isSafeInteger(height) &&
    height > 0 &&
    width * 16 === height * 9 &&
    typeof durationMs === "number" &&
    Number.isSafeInteger(durationMs) &&
    durationMs > 0 &&
    durationMs <= 180_000
  );
}
