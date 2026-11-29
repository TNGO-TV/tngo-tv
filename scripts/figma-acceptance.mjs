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
      expectedLength: copy(expected).length,
      actualLength: copy(actual).length,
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
  mediaBlack,
  mediaWhite,
  mediaInterior,
  letterEdges,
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
    if (letterEdges?.[i / 4]) continue;
    diff[i] = diff[i + 3] = 255;
    pixels++;
  }
  return pixels;
}

// Preserve the bounds of painted overlays and controls. Only independently
// exported, paintless auto-layout frames can expose their inter-child spacing.
export function protectedMediaChildren(node) {
  const protectedIds = [];
  function visit(child) {
    if (
      child.visible === false ||
      ["Size label", "Slot type"].includes(child.name) ||
      /^\d+:\d+(?: ·|$)/.test(child.name)
    )
      return;
    const paintless =
      child.type === "FRAME" &&
      ["HORIZONTAL", "VERTICAL"].includes(child.layoutMode) &&
      ["fills", "strokes", "effects"].every(
        (key) => Array.isArray(child[key]) && child[key].length === 0,
      ) &&
      !child.isMask &&
      (child.opacity === undefined || child.opacity === 1) &&
      !/button|link|control|input|menu|tab/i.test(child.name);
    if (child.absoluteBoundingBox && !paintless) protectedIds.push(child.id);
    else for (const descendant of child.children ?? []) visit(descendant);
  }
  for (const child of node.children ?? []) visit(child);
  return protectedIds;
}

// Reference text can occupy only part of its box. A flat, opaque media-slot
// paint identifies the exposed backdrop without sampling neighbouring pixels.
export function solidSlotBackdrop(node) {
  const [fill] = node.fills ?? [];
  if (
    node.fills?.length !== 1 ||
    fill?.type !== "SOLID" ||
    fill.visible === false ||
    (fill.opacity ?? 1) !== 1 ||
    (node.opacity ?? 1) !== 1 ||
    !["NORMAL", "PASS_THROUGH"].includes(node.blendMode) ||
    (fill.blendMode ?? "NORMAL") !== "NORMAL" ||
    node.effects?.length !== 0
  )
    return null;
  const channels = ["r", "g", "b"].map((key) => fill.color?.[key]);
  return channels.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)
    ? channels.map((value) => Math.round(value * 255))
    : null;
}

export function mediaInteriors(width, height, slots, expected) {
  const mask = new Uint8Array(width * height);
  for (const { box, stroke, protectedBoxes = [], backdrop } of slots) {
    const inset = Math.max(1, stroke);
    const left = Math.max(0, Math.ceil(box.x + inset)),
      right = Math.min(width, Math.floor(box.x + box.width - inset));
    const top = Math.max(0, Math.ceil(box.y + inset)),
      bottom = Math.min(height, Math.floor(box.y + box.height - inset));
    if (right <= left || bottom <= top) continue;
    const stride = right - left,
      interior = new Uint8Array(stride * (bottom - top)).fill(1);
    for (const protectedBox of protectedBoxes) {
      const x0 = Math.max(left, Math.floor(protectedBox.x)),
        x1 = Math.min(right, Math.ceil(protectedBox.x + protectedBox.width));
      const y0 = Math.max(top, Math.floor(protectedBox.y)),
        y1 = Math.min(bottom, Math.ceil(protectedBox.y + protectedBox.height));
      for (let y = y0; y < y1 && x1 > x0; y++) {
        if (!protectedBox.boundText || !backdrop || !expected) {
          interior.fill(0, (y - top) * stride + x0 - left, (y - top) * stride + x1 - left);
          continue;
        }
        for (let x = x0; x < x1; x++) {
          const offset = (y * width + x) * 4;
          if (expected[offset + 3] !== 255 || !backdrop.every((v, c) => expected[offset + c] === v))
            interior[(y - top) * stride + x - left] = 0;
        }
      }
    }
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++)
        mask[y * width + x] |= interior[(y - top) * stride + x - left];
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

// A 1× raster stores a partially covered glyph as a blend of its text paint and
// the local background. Compare the integer rounding interval for each channel.
function coverage(data, offset, background, foreground) {
  let low = 0,
    high = 1;
  for (let c = 0; c < 3; c++) {
    const delta = foreground[c] - background[offset + c];
    const difference = data[offset + c] - background[offset + c];
    if (!delta) {
      if (difference !== 0) return null;
      continue;
    }
    const a = (difference - 0.5) / delta,
      b = (difference + 0.5) / delta;
    low = Math.max(low, Math.min(a, b));
    high = Math.min(high, Math.max(a, b));
  }
  return low <= high ? [low, high] : null;
}

export function letterEdgeMask(width, height, expected, actual, noInk, letters, probes) {
  const mask = new Uint8Array(width * height);
  for (const { box, color } of letters) {
    const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)?.slice(1).map(Number);
    if (!rgb) continue;
    // Glyph antialiasing can paint one device pixel past a line box. Outside the
    // box, require measured ink or a native tip adjoining measured ink inside the box.
    const left = Math.max(0, Math.floor(box.x) - 1),
      right = Math.min(width, Math.ceil(box.x + box.width) + 1);
    const top = Math.max(0, Math.floor(box.y) - 1),
      bottom = Math.min(height, Math.ceil(box.y + box.height) + 1);
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const index = y * width + x,
          off = index * 4;
        const outsideBox =
          x < Math.floor(box.x) ||
          x >= Math.ceil(box.x + box.width) ||
          y < Math.floor(box.y) ||
          y >= Math.ceil(box.y + box.height);
        const exteriorTip =
          outsideBox &&
          (!probes || ![0, 1, 2].some((c) => probes.white[off + c] > probes.black[off + c]));
        if (exteriorTip && (!probes || ![0, 1, 2].every((c) => actual[off + c] === noInk[off + c])))
          continue;
        if (expected[off + 3] !== 255 || actual[off + 3] !== 255 || noInk[off + 3] !== 255)
          continue;
        if (
          expected[off] === actual[off] &&
          expected[off + 1] === actual[off + 1] &&
          expected[off + 2] === actual[off + 2]
        )
          continue;
        // Prove glyph ink at this point or immediately adjacent, on the same background.
        let ink = false;
        for (let yy = Math.max(top, y - 1); yy < Math.min(bottom, y + 2) && !ink; yy++)
          for (let xx = Math.max(left, x - 1); xx < Math.min(right, x + 2) && !ink; xx++) {
            const n = (yy * width + xx) * 4;
            ink =
              [0, 1, 2].every((c) => noInk[n + c] === noInk[off + c]) &&
              [0, 1, 2].some((c) => actual[n + c] !== noInk[n + c]);
          }
        if (!ink) continue;
        // Recolouring only the glyph twice directly measures browser coverage, including
        // channel-specific antialiasing. Full strokes and pixels behind the text stay strict.
        if (
          probes &&
          [0, 1, 2].some((c) => {
            const delta = probes.white[off + c] - probes.black[off + c];
            return delta > 0 && delta < 255;
          }) &&
          [0, 1, 2].every((c) => {
            const bg = noInk[off + c],
              fg = rgb[c],
              design = expected[off + c];
            return design >= Math.min(bg, fg) && design <= Math.max(bg, fg);
          })
        ) {
          mask[index] = 1;
          continue;
        }
        // Native antialiasing can shade a pixel just outside Chromium's glyph.
        // Require the expected edge to cross a real contrast gradient between
        // the reference paint and background, next to measured browser ink.
        if (
          probes &&
          ([0, 1, 2].every((c) => actual[off + c] === noInk[off + c]) ||
            [0, 1, 2].every((c) => actual[off + c] === rgb[c])) &&
          [0, 1, 2].every(
            (c) =>
              expected[off + c] >= Math.min(rgb[c], noInk[off + c]) &&
              expected[off + c] <= Math.max(rgb[c], noInk[off + c]),
          )
        ) {
          const contrast = (pos) =>
            [0, 1, 2].reduce(
              (sum, c) => sum + (expected[pos + c] - noInk[off + c]) * (rgb[c] - noInk[off + c]),
              0,
            );
          const center = contrast(off);
          // A thin horizontal stroke may form a plateau in Figma's antialiasing:
          // Chromium fully covers this row, while Figma partially covers it. Require
          // both a directly adjacent unpainted browser pixel and another inked pixel.
          const solidBrowserInk = [0, 1, 2].every((c) => actual[off + c] === rgb[c]);
          let adjacentPlateauInk = false,
            adjacentClear = false;
          let nearerInk = false,
            nearerBackground = false;
          for (let yy = Math.max(0, y - 1); yy < Math.min(height, y + 2); yy++)
            for (let xx = Math.max(0, x - 1); xx < Math.min(width, x + 2); xx++) {
              const neighbor = contrast((yy * width + xx) * 4);
              const i = (yy * width + xx) * 4;
              nearerInk ||=
                neighbor > center &&
                (!exteriorTip ||
                  (xx >= Math.floor(box.x) &&
                    xx < Math.ceil(box.x + box.width) &&
                    yy >= Math.floor(box.y) &&
                    yy < Math.ceil(box.y + box.height))) &&
                [0, 1, 2].some((c) => probes.white[i + c] > probes.black[i + c]);
              if (Math.abs(x - xx) + Math.abs(y - yy) === 1) {
                adjacentPlateauInk ||=
                  neighbor === center &&
                  [0, 1, 2].some((c) => probes.white[i + c] > probes.black[i + c]);
                adjacentClear ||=
                  neighbor < center &&
                  [0, 1, 2].every(
                    (c) =>
                      (probes.white[i + c] === probes.black[i + c] &&
                        actual[i + c] === noInk[off + c]) ||
                      (expected[i + c] === noInk[off + c] &&
                        probes.white[i + c] - probes.black[i + c] < 255),
                  );
              }
              nearerBackground ||= neighbor < center;
            }
          if (
            (nearerInk && nearerBackground) ||
            (solidBrowserInk &&
              adjacentPlateauInk &&
              adjacentClear &&
              [0, 1, 2].some(
                (c) => expected[off + c] !== rgb[c] && expected[off + c] !== noInk[off + c],
              ))
          ) {
            mask[index] = 1;
            continue;
          }
        }
        if (exteriorTip) continue;
        const a = coverage(expected, off, noInk, rgb),
          b = coverage(actual, off, noInk, rgb);
        if (a && b && ((a[0] > 0 && a[1] < 1) || (b[0] > 0 && b[1] < 1))) mask[index] = 1;
      }
  }
  return mask;
}
