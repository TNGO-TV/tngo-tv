/** The slide builder's slides and the H5P Course Presentation parameters the lesson player
 * reads. Each layout is a fixed set of slots drawn in its frame (FOR OWNER APPROVAL, slide
 * builder layouts); every slot is one Course Presentation element named after the slot, at the
 * slot's place on the 16:9 slide. */

export const LAYOUTS = ["title", "imageText", "steps", "diagram", "compare"] as const;
export type Layout = (typeof LAYOUTS)[number];
/** The frame's chip label for each layout ("Video" has no layout yet and stays switched off). */
export const LAYOUT_CHIPS: Record<Layout, string> = {
  title: "Title",
  imageText: "Image + text",
  steps: "Steps",
  diagram: "Diagram",
  compare: "Compare",
};

/** Text slots by the frame's slot label, then the slot's place on the desktop canvas (976×549). */
const TEXT_SLOTS: Record<Layout, Array<[label: string, box: [number, number, number, number]]>> = {
  title: [
    ["Slide title", [32, 168, 912, 120]],
    ["Subtitle", [32, 304, 912, 72]],
  ],
  imageText: [
    ["Slide title", [512, 106, 432, 64]],
    ["Body text", [512, 186, 432, 256]],
  ],
  steps: [
    ["Slide title", [32, 32, 912, 72]],
    ["One step per line", [32, 120, 912, 397]],
  ],
  diagram: [],
  compare: [
    ["Slide title", [32, 32, 912, 72]],
    ["Left column", [32, 120, 448, 397]],
    ["Right column", [496, 120, 448, 397]],
  ],
};
const IMAGE_SLOT: Partial<Record<Layout, [number, number, number, number]>> = {
  imageText: [32, 148.5, 448, 252],
  diagram: [0, 0, 976, 549],
};
export const textSlots = (layout: Layout) => TEXT_SLOTS[layout].map(([label]) => label);
export const hasImage = (layout: Layout) => Boolean(IMAGE_SLOT[layout]);

export type SlideImage = {
  file: { path: string; mime: string; width?: number; height?: number };
  alt: string;
};
export type Slide = {
  key: string;
  layout: Layout;
  text: Record<string, string>;
  image: SlideImage | null;
};
/** A slide made outside the builder (no layout matches its elements): kept exactly as saved. */
export type KeptSlide = { key: string; layout: null; raw: Record<string, unknown> };
export type AnySlide = Slide | KeptSlide;

export const TEXT_LIBRARY = "H5P.AdvancedText 1.1";
export const IMAGE_LIBRARY = "H5P.Image 1.1";

const escape = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const unescape = (value: string) =>
  value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** HTML for one text slot: the title is a heading, steps a numbered list, the rest paragraphs. */
function html(label: string, value: string) {
  if (label === "Slide title") return value.trim() ? `<h2>${escape(value.trim())}</h2>` : "";
  if (label === "One step per line")
    return lines(value).length
      ? `<ol>${lines(value)
          .map((line) => `<li>${escape(line)}</li>`)
          .join("")}</ol>`
      : "";
  return lines(value)
    .map((line) => `<p>${escape(line)}</p>`)
    .join("");
}
/** The text of a saved slot: one line per paragraph, list item or heading. */
function plain(value: unknown) {
  if (typeof value !== "string") return "";
  return unescape(
    value
      .replace(/<\/(p|li|h[1-6]|div)>\s*/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  ).trim();
}

const percent = ([x, y, w, h]: [number, number, number, number]) => ({
  x: (x / 976) * 100,
  y: (y / 549) * 100,
  width: (w / 976) * 100,
  height: (h / 549) * 100,
});
const id = () => crypto.randomUUID();

export function blankSlide(layout: Layout = "title"): Slide {
  return { key: id(), layout, text: {}, image: null };
}

/** A slide in another layout keeps the text of the slots both layouts share (e.g. its title)
 * and its image when the new layout has one. */
export function withLayout(slide: Slide, layout: Layout): Slide {
  const keep = new Set(textSlots(layout));
  return {
    ...slide,
    layout,
    text: Object.fromEntries(Object.entries(slide.text).filter(([label]) => keep.has(label))),
    image: hasImage(layout) ? slide.image : null,
  };
}

/** One Course Presentation slide: an element per filled slot, named after its slot. */
function slideParams(slide: AnySlide) {
  if (slide.layout === null) return slide.raw;
  const elements: Array<Record<string, unknown>> = [];
  const image = IMAGE_SLOT[slide.layout];
  if (image && slide.image)
    elements.push({
      ...percent(image),
      action: {
        library: IMAGE_LIBRARY,
        subContentId: id(),
        params: { file: slide.image.file, alt: slide.image.alt, contentName: "Image" },
        metadata: { contentType: "Image", license: "U", title: "Image" },
      },
    });
  for (const [label, box] of TEXT_SLOTS[slide.layout]) {
    // Empty slots are saved too (they show nothing): the slot names identify the layout.
    const text = html(label, slide.text[label] ?? "");
    elements.push({
      ...percent(box),
      action: {
        library: TEXT_LIBRARY,
        subContentId: id(),
        params: { text },
        metadata: { contentType: "Text", license: "U", title: label },
      },
    });
  }
  const title = (slide.text["Slide title"] ?? "").trim();
  return {
    elements,
    keywords: title ? [{ main: title }] : [],
    slideBackgroundSelector: {},
  };
}

/** The lesson's parameters with its slides replaced; every other saved setting is kept. */
export function presentationParams(saved: Record<string, unknown>, slides: AnySlide[]) {
  const presentation =
    saved.presentation && typeof saved.presentation === "object"
      ? (saved.presentation as Record<string, unknown>)
      : {};
  return { ...saved, presentation: { ...presentation, slides: slides.map(slideParams) } };
}

const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** The builder's slides from saved parameters. A slide whose elements are not exactly one
 * layout's slots (by slot name) is kept unchanged. */
export function slidesFrom(params: unknown): AnySlide[] {
  const slides = object(params) && object(params.presentation) ? params.presentation.slides : [];
  if (!Array.isArray(slides)) return [];
  return slides.map((raw): AnySlide => {
    const key = id();
    if (!object(raw)) return { key, layout: null, raw: {} };
    const elements = Array.isArray(raw.elements) ? raw.elements : [];
    const text: Record<string, string> = {};
    let image: SlideImage | null = null;
    let known = true;
    for (const element of elements) {
      const action = object(element) && object(element.action) ? element.action : null;
      const library = typeof action?.library === "string" ? action.library.split(" ")[0] : "";
      const label =
        action && object(action.metadata) && typeof action.metadata.title === "string"
          ? action.metadata.title
          : "";
      const params = action && object(action.params) ? action.params : {};
      if (library === "H5P.AdvancedText" && label && !(label in text))
        text[label] = plain(params.text);
      else if (library === "H5P.Image" && label === "Image" && !image && object(params.file))
        image = {
          file: params.file as SlideImage["file"],
          alt: typeof params.alt === "string" ? params.alt : "",
        };
      else known = false;
    }
    const names = Object.keys(text).sort().join("|");
    const layout = known
      ? LAYOUTS.find(
          (option) =>
            [...textSlots(option)].sort().join("|") === names && (!image || hasImage(option)),
        )
      : undefined;
    if (!layout) return { key, layout: null, raw };
    return { key, layout, text, image };
  });
}
