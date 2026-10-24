import type { PublishedAcademyCourse } from "../../lib/server/academy-public";

/** Formatting helpers shared by Academy pages. Page structure lives in ./_ui. */
export function humanize(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatCourseDuration(minutes: number | null) {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return null;
  const rounded = Math.round(minutes);
  if (rounded < 60) return rounded + " min";
  const hours = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return remainder ? hours + " hr " + remainder + " min" : hours + " hr";
}

export function formatLessonDuration(milliseconds: number | null) {
  if (milliseconds === null || !Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  return formatCourseDuration(Math.max(1, Math.round(milliseconds / 60_000)));
}

export function accessLabel(course: Pick<PublishedAcademyCourse, "accessModel" | "priceMinor" | "currency">) {
  if (course.accessModel === "free") return "Free";
  if (course.priceMinor !== null && course.priceMinor > 0 && course.currency) {
    try {
      const currency = course.currency.toUpperCase() === "ZAR" ? "USD" : course.currency.toUpperCase();
      return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(course.priceMinor / 100);
    } catch {
      // Fall through to the stored access model.
    }
  }
  return humanize(course.accessModel);
}
