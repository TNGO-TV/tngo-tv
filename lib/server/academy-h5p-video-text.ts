import { decodeHTMLStrict } from "entities";

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

function visitText(
  parameters: unknown,
  visit: (key: string, field: Record<string, unknown>, name: string) => void,
) {
  const video = record(parameters) && parameters.interactiveVideo;
  const assets = record(video) && video.assets;
  if (!record(assets)) return;
  if (Array.isArray(assets.bookmarks))
    assets.bookmarks.forEach((b, i) => {
      if (record(b) && typeof b.label === "string" && !/[<>]/.test(b.label))
        visit("bookmark/" + i, b, "label");
    });
  if (Array.isArray(assets.interactions))
    assets.interactions.forEach((h, i) => {
      if (
        !record(h) ||
        !record(h.action) ||
        typeof h.action.library !== "string" ||
        !h.action.library.startsWith("H5P.Text ") ||
        h.displayType !== "button"
      )
        return;
      if (typeof h.label === "string" && !/[<>]/.test(h.label)) visit("hotspot/" + i, h, "label");
      const params = h.action.params;
      if (record(params) && typeof params.text === "string" && /^<p>[^<>]*<\/p>$/.test(params.text))
        visit("detail/" + i, params, "text");
    });
}

// Accept only a spelling difference at the character references. Every literal segment,
// including the paragraph wrapper, must already match the validated output exactly.
function referenceSpelling(source: string, validated: string) {
  if (decodeHTMLStrict(source) !== decodeHTMLStrict(validated)) return validated;
  let from = 0,
    to = 0;
  for (const match of source.matchAll(/&(?:#\d+|#[xX][\da-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g)) {
    const literal = source.slice(from, match.index);
    if (!validated.startsWith(literal, to)) return validated;
    to += literal.length;
    const entity = match[0],
      character = decodeHTMLStrict(entity);
    if (validated.startsWith(entity, to)) to += entity.length;
    else {
      if (character === entity) return validated;
      const other =
        validated[to] === "&"
          ? /^&(?:#\d+|#[xX][\da-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/.exec(validated.slice(to))?.[0]
          : undefined;
      if (other && decodeHTMLStrict(other) === character) to += other.length;
      else if (validated.startsWith(character, to)) to += character.length;
      else return validated;
    }
    from = match.index + entity.length;
  }
  return source.slice(from) === validated.slice(to) ? source : validated;
}

/** H5P validates and rewrites the parameters in place. Capture only text with references;
 * reuse its spelling only when the pinned validator produced the same text. */
export function captureVideoReferences(parameters: unknown) {
  const original = new Map<string, string>();
  visitText(parameters, (key, field, name) => {
    const text = field[name];
    if (typeof text === "string" && text.includes("&")) original.set(key, text);
  });
  return (validated: unknown) => {
    if (!original.size) return;
    visitText(validated, (key, field, name) => {
      const source = original.get(key),
        text = field[name];
      if (source && typeof text === "string" && source !== text)
        field[name] = referenceSpelling(source, text);
    });
  };
}
