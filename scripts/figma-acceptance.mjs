// Text runs come from the approved frame, never from the application's layout JSON.
export function referenceRuns(node) {
  if (typeof node.characters !== "string") throw Error(`Re-export typography for ${node.id}`);
  function run(characters, style) {
    const size = style.fontSize;
    const fill = (style.fills ?? node.fills)?.filter((p) => p.visible !== false);
    const line = style.lineHeight;
    const lineHeight =
      line?.unit === "PERCENT"
        ? (size * line.value) / 100
        : line?.unit === "PIXELS"
          ? line.value
          : line?.unit === "AUTO"
            ? "normal"
            : style.lineHeightPx;
    if (
      !style.fontFamily ||
      !Number.isFinite(size) ||
      !Number.isFinite(style.fontWeight) ||
      (lineHeight !== "normal" && !Number.isFinite(lineHeight)) ||
      fill?.length !== 1 ||
      fill[0].type !== "SOLID"
    )
      throw Error(`Incomplete or unsupported text style on ${node.id}`);
    const { r, g, b } = fill[0].color;
    const alpha = fill[0].opacity ?? fill[0].color.a ?? 1;
    return {
      characters,
      family: style.fontFamily,
      size,
      weight: style.fontWeight,
      lineHeight,
      color:
        alpha === 1
          ? `rgb(${[r, g, b].map((v) => Math.round(v * 255)).join(", ")})`
          : `rgba(${[r, g, b].map((v) => Math.round(v * 255)).join(", ")}, ${alpha})`,
    };
  }
  if (node.segments?.length)
    return node.segments.map((s) =>
      run(node.characters.slice(s.start, s.end), {
        ...node.style,
        ...s,
        fontFamily: s.fontName?.family ?? s.fontFamily ?? node.style?.fontFamily,
      }),
    );
  const overrides = node.characterStyleOverrides ?? [];
  const runs = [];
  for (let i = 0; i < node.characters.length;) {
    let end = i + 1;
    while (end < node.characters.length && (overrides[end] ?? 0) === (overrides[i] ?? 0)) end++;
    runs.push(
      run(node.characters.slice(i, end), {
        ...node.style,
        ...node.styleOverrideTable?.[overrides[i]],
      }),
    );
    i = end;
  }
  return runs;
}

export function compareText(id, expected, actual, bound) {
  const differences = [];
  const styles = (runs) =>
    runs.flatMap(({ characters: _characters, ...style }, i, all) => {
      const prev = all[i - 1];
      return !prev || Object.keys(style).some((k) => style[k] !== prev[k])
        ? [
            {
              ...style,
              ...(!bound && {
                offset: all.slice(0, i).reduce((n, r) => n + r.characters.length, 0),
              }),
            },
          ]
        : [];
    });
  const copy = (runs) => runs.map((r) => r.characters).join("");
  const expectedStyles = styles(expected),
    actualStyles = styles(actual);
  if (!bound && copy(expected) !== copy(actual))
    differences.push({
      node: id,
      reason: "text differs",
      expected: copy(expected),
      actual: copy(actual),
    });
  if (
    expectedStyles.length !== actualStyles.length ||
    expectedStyles.some((s, i) =>
      Object.keys(s).some((k) => {
        const v = actualStyles[i]?.[k];
        // CSSOM serializes computed fractional pixel lengths to six significant digits.
        return typeof s[k] === "number"
          ? Number(s[k].toPrecision(6)) !== Number(v?.toPrecision(6))
          : s[k] !== v;
      }),
    )
  )
    differences.push({
      node: id,
      reason: "text style differs",
      expected: expectedStyles,
      actual: actualStyles,
    });
  return differences;
}

// The two media probe captures differ only where a bound image actually paints.
// Covering controls, CSS borders, radius clipping and neighbouring layers survive both probes.
export function compareRaster({
  expected,
  actual,
  noInk,
  mediaBlack,
  mediaWhite,
  mediaInterior,
  aa,
  diff,
}) {
  let pixels = 0;
  for (let i = 0; i < actual.length; i += 4) {
    if (
      expected[i] === actual[i] &&
      expected[i + 1] === actual[i + 1] &&
      expected[i + 2] === actual[i + 2] &&
      expected[i + 3] === actual[i + 3]
    )
      continue;
    if (
      mediaInterior?.[i / 4] &&
      mediaBlack &&
      [0, 1, 2].every((c) => mediaBlack[i + c] === 0 && mediaWhite[i + c] === 255)
    )
      continue;
    const glyph = [0, 1, 2].some((c) => actual[i + c] !== noInk[i + c]);
    if (
      glyph &&
      aa[i] === 255 &&
      aa[i + 1] === 255 &&
      aa[i + 2] === 0 &&
      expected[i + 3] === actual[i + 3]
    )
      continue;
    diff[i] = diff[i + 3] = 255;
    pixels++;
  }
  return pixels;
}

export function mediaInteriors(width, height, slots) {
  const mask = new Uint8Array(width * height);
  for (const { box, stroke } of slots) {
    // A fractional edge pixel contains both the slot and its surround. Keep it.
    const inset = Math.max(1, stroke);
    const left = Math.max(0, Math.ceil(box.x + inset)),
      right = Math.min(width, Math.floor(box.x + box.width - inset));
    const top = Math.max(0, Math.ceil(box.y + inset)),
      bottom = Math.min(height, Math.floor(box.y + box.height - inset));
    for (let y = top; y < bottom && right > left; y++)
      mask.fill(1, y * width + left, y * width + right);
  }
  // A missing/occluded control inside a bound slot remains part of the approved frame.
  for (const { protectedBoxes = [] } of slots)
    for (const box of protectedBoxes) {
      const left = Math.max(0, Math.floor(box.x)),
        right = Math.min(width, Math.ceil(box.x + box.width));
      const top = Math.max(0, Math.floor(box.y)),
        bottom = Math.min(height, Math.ceil(box.y + box.height));
      for (let y = top; y < bottom && right > left; y++)
        mask.fill(0, y * width + left, y * width + right);
    }
  return mask;
}

// Only pixels wholly inside the approved CMS text box may take the replayed copy.
// Preserve real overflow, including paint over neighbouring content.
export function replayInsideSlots(original, replay, boxes) {
  const data = Buffer.from(original.data);
  for (const box of boxes) {
    const left = Math.max(0, Math.ceil(box.x)),
      right = Math.min(original.width, replay.width, Math.floor(box.x + box.width));
    const top = Math.max(0, Math.ceil(box.y)),
      bottom = Math.min(original.height, replay.height, Math.floor(box.y + box.height));
    for (let y = top; y < bottom && right > left; y++) {
      replay.data.copy(
        data,
        4 * (y * original.width + left),
        4 * (y * replay.width + left),
        4 * (y * replay.width + right),
      );
    }
  }
  return { ...original, data };
}
