// Runs in the browser. Read actual text nodes so a differently styled span cannot
// inherit a pass from its parent. Measurements precede diagnostic paint probes.
export function inspectText(elements, requirements) {
  const faces = new Map();
  for (const sheet of document.styleSheets) {
    if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const name = rule.style.fontFamily.replace(/["']/g, "");
      const src = rule.style.getPropertyValue("src");
      if (!faces.has(name)) faces.set(name, new Set());
      for (const match of src.matchAll(/url\(["']?([^"')]+)["']?\)/g))
        faces.get(name).add(new URL(match[1], sheet.href ?? document.baseURI).href);
    }
  }
  const controlLabels = new Map(
    Array.from(document.querySelectorAll("[data-figma-control-label]"), (overlay) => [
      overlay.dataset.figmaControlLabel,
      overlay,
    ]),
  );
  function styleGroups(runs) {
    const groups = [];
    for (let i = 0; i < runs.length; i++) {
      const { family, size, weight, lineHeight, color, characters } = runs[i];
      const key = JSON.stringify(
        [family, size, weight, lineHeight, color].map((v) =>
          typeof v === "number" ? Number(v.toPrecision(6)) : v,
        ),
      );
      const previous = groups.at(-1);
      if (previous?.key === key) {
        previous.characters += characters;
        previous.end = i + 1;
      } else {
        groups.push({ key, characters, start: i, end: i + 1 });
      }
    }
    return groups;
  }
  const results = [];
  for (const element of elements) {
    const id = element.dataset.figmaNode;
    const req = requirements[id];
    if (!req) continue;
    const bound = element.dataset.figmaBoundContent === "cms-text";
    // A bound button paints in place of its hidden design label. Measure the
    // visible control, even when its label or font is different from the template.
    const control = controlLabels.get(id);
    const source = control ?? element;
    const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
    const runs = [],
      texts = [];
    while (walker.nextNode()) {
      const text = walker.currentNode;
      const host = text.parentElement;
      if (!text.data || (!control && host.closest("[data-figma-node]") !== element)) continue;
      if (
        control &&
        (!host.getClientRects().length || getComputedStyle(host).visibility !== "visible")
      )
        continue;
      const style = getComputedStyle(host);
      let family = style.fontFamily.split(",")[0].trim().replace(/["']/g, "");
      const metric = host.closest(".figmaExactText,.homeExactText");
      if (["TNGO Exact Metrics", "TNGO Homepage Metrics"].includes(family)) {
        const sources = faces.get(family);
        if (sources?.size && [...sources].every((src) => faces.get("Plus Jakarta Sans")?.has(src)))
          family = "Plus Jakarta Sans";
      }
      // These absolute baseline spans have zero height. Their Figma line box is the parent.
      const line =
        metric && style.lineHeight === "0px"
          ? getComputedStyle(element).lineHeight
          : style.lineHeight;
      runs.push({
        characters: text.data,
        family,
        size: parseFloat(style.fontSize),
        weight: Number(style.fontWeight),
        lineHeight: line === "normal" ? line : parseFloat(line),
        color: style.color,
      });
      texts.push(text);
    }
    // Replay reference copy only in a populated CMS text binding. Preserve the
    // element, its computed properties, clip, surrounding controls and box.
    if (bound) {
      const design = styleGroups(req);
      const painted = styleGroups(runs);
      if (
        painted.length === design.length &&
        painted.every((group, i) => group.key === design[i].key)
      ) {
        for (const [i, { start, end }] of painted.entries()) {
          let remaining = design[i].characters;
          for (let j = start; j < end; j++) {
            const length = j === end - 1 ? remaining.length : texts[j].length;
            texts[j].data = remaining.slice(0, length);
            remaining = remaining.slice(length);
          }
        }
      }
    }
    results.push({ id, runs, bound });
    source.setAttribute("data-check-letter-ink", "");
  }
  return results;
}
