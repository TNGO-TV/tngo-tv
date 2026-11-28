import { SocialError } from "./social";
import { storyShapeAllowed } from "./story-edit";

type Box = { type: string; start: number; data: number; end: number };
const maximum = 20 * 1024 * 1024;
const invalid = (): never => {
  throw new SocialError("STORY_MP4_REQUIRED");
};
/** Non-fragmented native MP4/MOV only. Preserve every offset while removing metadata. */
export function sanitiseStoryMp4(input: Uint8Array) {
  if (input.length < 32 || input.length > maximum) invalid();
  const bytes = new Uint8Array(input),
    view = new DataView(bytes.buffer);
  let count = 0;
  function boxes(start: number, end: number): Box[] {
    const result: Box[] = [];
    while (start < end) {
      if (++count > 10000 || end - start < 8) invalid();
      const size32 = view.getUint32(start),
        type = String.fromCharCode(...bytes.subarray(start + 4, start + 8));
      let size = size32,
        header = 8;
      if (size32 === 1) {
        if (end - start < 16) invalid();
        const large = view.getBigUint64(start + 8);
        if (large > BigInt(maximum)) invalid();
        size = Number(large);
        header = 16;
      } else if (size32 === 0) size = end - start;
      if (size < header || start + size > end) invalid();
      result.push({ type, start, data: start + header, end: start + size });
      start += size;
    }
    return result;
  }
  function need(box: Box, length: number) {
    if (box.end - box.data < length) invalid();
  }
  function one(list: Box[], type: string) {
    const selected = list.filter((b) => b.type === type);
    if (selected.length !== 1) invalid();
    return selected[0];
  }
  function erase(box: Box) {
    bytes.set([102, 114, 101, 101], box.start + 4);
    bytes.fill(0, box.data, box.end);
  }
  function keep(list: Box[], allowed: string[]) {
    for (const box of list) if (!allowed.includes(box.type)) erase(box);
  }
  function duration(box: Box) {
    need(box, 20);
    const version = bytes[box.data];
    if (version !== 0 && version !== 1) invalid();
    const time = version === 1 ? 20 : 12,
      length = version === 1 ? 8 : 4;
    need(box, time + 4 + length);
    const scale = view.getUint32(box.data + time),
      ticks =
        version === 1
          ? Number(view.getBigUint64(box.data + time + 4))
          : view.getUint32(box.data + time + 4);
    if (!scale || !Number.isSafeInteger(ticks) || !(ticks > 0 && ticks / scale <= 60))
      throw new SocialError("STORY_9_16_MAX_60_SECONDS");
    bytes.fill(0, box.data + 4, box.data + time);
    return ticks / scale;
  }
  const top = boxes(0, bytes.length),
    ftyp = one(top, "ftyp"),
    moov = one(top, "moov");
  need(ftyp, 8);
  const brands = [];
  for (let at = ftyp.data; at + 4 <= ftyp.end; at += at === ftyp.data ? 8 : 4)
    brands.push(String.fromCharCode(...bytes.subarray(at, at + 4)));
  if (
    !brands.some((brand) => ["isom", "iso2", "mp41", "mp42", "avc1", "qt  "].includes(brand)) ||
    !top.some((b) => b.type === "mdat" && b.end > b.data) ||
    top.some((b) => ["moof", "mfra"].includes(b.type))
  )
    invalid();
  keep(top, ["ftyp", "moov", "mdat"]);
  const movie = boxes(moov.data, moov.end),
    seconds = duration(one(movie, "mvhd"));
  keep(movie, ["mvhd", "trak"]);
  let videos = 0,
    tracks = 0,
    width = 0,
    height = 0;
  for (const track of movie.filter((b) => b.type === "trak")) {
    if (++tracks > 2) invalid();
    const parts = boxes(track.data, track.end),
      header = one(parts, "tkhd"),
      mdia = one(parts, "mdia");
    keep(parts, ["tkhd", "mdia", "edts"]);
    for (const edits of parts.filter((b) => b.type === "edts"))
      keep(boxes(edits.data, edits.end), ["elst"]);
    const v = bytes[header.data];
    if (v !== 0 && v !== 1) invalid();
    need(header, v === 1 ? 96 : 84);
    bytes.fill(0, header.data + 4, header.data + (v === 1 ? 20 : 12));
    const media = boxes(mdia.data, mdia.end),
      handler = one(media, "hdlr");
    duration(one(media, "mdhd"));
    need(handler, 24);
    const kind = String.fromCharCode(...bytes.subarray(handler.data + 8, handler.data + 12));
    if (!["vide", "soun"].includes(kind)) invalid();
    bytes.fill(0, handler.data + 24, handler.end);
    keep(media, ["mdhd", "hdlr", "minf"]);
    if (kind === "vide") {
      if (++videos !== 1) invalid();
      const matrix = header.data + (v === 1 ? 52 : 40),
        m = Array.from({ length: 9 }, (_, i) => view.getInt32(matrix + i * 4));
      const rotation = [m[0], m[1], m[3], m[4]].join(",");
      if (
        !["65536,0,0,65536", "0,65536,-65536,0", "-65536,0,0,-65536", "0,-65536,65536,0"].includes(
          rotation,
        ) ||
        m[2] ||
        m[5] ||
        m[8] !== 1073741824
      )
        invalid();
      width = view.getUint32(header.end - 8) / 65536;
      height = view.getUint32(header.end - 4) / 65536;
      if (!m[0]) [width, height] = [height, width];
      if (!storyShapeAllowed(width, height)) throw new SocialError("STORY_SHAPE_UNSUPPORTED");
    }
    const minf = one(media, "minf"),
      info = boxes(minf.data, minf.end);
    keep(info, ["vmhd", "smhd", "dinf", "stbl"]);
    const dinf = one(info, "dinf"),
      references = boxes(dinf.data, dinf.end),
      dref = one(references, "dref");
    need(dref, 8);
    keep(references, ["dref"]);
    const urls = boxes(dref.data + 8, dref.end);
    if (
      view.getUint32(dref.data + 4) !== urls.length ||
      urls.length !== 1 ||
      urls[0].type !== "url "
    )
      invalid();
    need(urls[0], 4);
    if (view.getUint32(urls[0].data) !== 1 || urls[0].end !== urls[0].data + 4) invalid();
    const stbl = one(info, "stbl"),
      samples = boxes(stbl.data, stbl.end);
    keep(samples, ["stsd", "stts", "stss", "ctts", "stsc", "stsz", "stz2", "stco", "co64", "sdtp"]);
    const stsd = one(samples, "stsd");
    need(stsd, 8);
    const entries = boxes(stsd.data + 8, stsd.end);
    if (entries.length !== 1 || view.getUint32(stsd.data + 4) !== 1) invalid();
    const entry = entries[0],
      visual = kind === "vide";
    if (!(visual ? ["avc1", "avc3", "hvc1", "hev1"] : ["mp4a"]).includes(entry.type)) invalid();
    need(entry, visual ? 78 : 28);
    if (view.getUint16(entry.data + 6) !== 1 || (!visual && view.getUint16(entry.data + 8) !== 0))
      invalid();
    if (visual) bytes.fill(0, entry.data + 42, entry.data + 74); // Compressor name.
    const codecs = boxes(entry.data + (visual ? 78 : 28), entry.end);
    if (!codecs.some((b) => (visual ? ["avcC", "hvcC"] : ["esds"]).includes(b.type))) invalid();
    for (const pixel of codecs.filter((b) => b.type === "pasp")) {
      need(pixel, 8);
      if (
        view.getUint32(pixel.data) !== view.getUint32(pixel.data + 4) ||
        !view.getUint32(pixel.data)
      )
        invalid();
    }
    keep(codecs, visual ? ["avcC", "hvcC", "btrt", "colr", "pasp"] : ["esds", "btrt"]);
  }
  if (videos !== 1) invalid();
  return { bytes, width, height, duration: seconds };
}
