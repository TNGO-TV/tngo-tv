/**
 * Wireframe text (owner, 6 Dec 2026). Older page layouts were copied from grey wireframes, so
 * their unfilled text layers hold drafting words such as "Label", "Title", "Price", "DD MON",
 * "Course title · 2 lines" or "16:9 · 1920×1080". None of these may reach a page: a slot without
 * real content shows nothing (its box stays as a neat empty placeholder), and a form field whose
 * label was left as "Label" takes the field's own name.
 */
const WORDS = new Set([
  "Label",
  "Title",
  "Meta",
  "Value",
  "Headline",
  "Section title",
  "Lesson title",
  "Course title",
  "Channel name",
  "Film title",
  "Story title",
  "Learner name",
  "Price",
  "Rating",
  "(Reviews)",
  "Level · Lessons · Hours",
  "Lessons · Length",
  "Done of lessons · Length",
  "IMAGE",
  "VIDEO",
  "▶ VIDEO",
  "● VIDEO",
  "LOGO",
  "MARK",
  "BANNER",
  "FLARE",
  "APP SCREEN",
  "App screen",
  "mm:ss",
  "DD",
  "MON",
  "DD MON",
  "YYYY",
  "2 h",
]);

const PATTERNS: RegExp[] = [
  // Format and size notes: "16:9", "16:9 · 1920×1080", "Film 16:9 · 1920×1080", "390×844".
  /^(?:[A-Za-z][\w ]*\s)?(?:16:9|9:16|4:5|5:4|1:1|3:1|4:3|21:9|2\.35:1)(?:\s*·\s*\d+\s*[×x]\s*\d+)?$/,
  /^(?:[A-Za-z][\w ]*\s)?\d{2,4}\s*[×x]\s*\d{2,4}$/,
  /\d{3,4}\s*[×x]\s*\d{3,4}/,
  // Length notes: "Course title · 2 lines", "Channel name · 40 characters", "Note · up to 3 lines".
  /·\s*(?:up to\s+)?\d+\s+(?:characters?|lines?|words?)\b/i,
  // Field sketches: "Title · value  /  Rights · value".
  /·\s*value\b/,
  // Percent and date stubs: "Lessons complete · %", "Issued · date".
  /·\s*(?:%|date)$/,
  // Bracketed stand-ins: "More from [Channel]".
  /\[[A-Z][A-Za-z ]*\]/,
  // Time stubs: "+ Note at mm:ss".
  /\bmm:ss\b/,
];

/** True when the text is a wireframe drafting word or note rather than real copy. */
export function isWireframeText(text: string | null | undefined): boolean {
  if (!text) return false;
  const value = text.trim();
  if (!value) return false;
  return (
    WORDS.has(value) ||
    WORDS.has(value.replace(/^·\s+/, "")) ||
    PATTERNS.some((pattern) => pattern.test(value))
  );
}

/**
 * True when a layout layer annotated with its data field still shows its drafting word, such as
 * the "Instructor" layer of a course card that no record filled.
 */
export function isUnfilledField(name: string, text: string | null | undefined): boolean {
  return text === "Instructor" && /^Instructor · /.test(name);
}

/**
 * The text to show for a layout text layer: real copy unchanged, wireframe text removed. A column
 * sketch such as "Account · value  /  Role · value" keeps its real column names ("Account  /  Role").
 */
export function displayText(text: string | null | undefined, fallback = ""): string {
  if (text == null) return "";
  if (/·\s*value\b/.test(text)) return text.replace(/\s*·\s*value\b/g, "");
  return isWireframeText(text) ? fallback : text;
}
