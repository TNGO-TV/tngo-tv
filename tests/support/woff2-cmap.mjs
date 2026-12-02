import { brotliDecompressSync } from "node:zlib";

// Reads the characters a WOFF2 font maps (its cmap table). WOFF2 stores cmap untransformed.
const TAGS = "cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill".split(" ").map((tag) => tag.replace("_", " "));

function base128(bytes, at) {
  let value = 0;
  for (let i = 0; i < 5; i += 1) {
    const byte = bytes[at.offset++];
    value = value * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) return value;
  }
  throw new Error("bad UIntBase128");
}

export function woff2Characters(file) {
  if (file.toString("ascii", 0, 4) !== "wOF2") throw new Error("not WOFF2");
  const numTables = file.readUInt16BE(12);
  const compressedLength = file.readUInt32BE(20);
  const at = { offset: 48 };
  let start = 0;
  let cmap;
  for (let i = 0; i < numTables; i += 1) {
    const flags = file[at.offset++];
    const tag = (flags & 0x3f) === 0x3f ? file.toString("ascii", at.offset, (at.offset += 4)) : TAGS[flags & 0x3f];
    const version = flags >> 6;
    const length = base128(file, at);
    const transformed = (tag === "glyf" || tag === "loca") ? version === 0 : version !== 0;
    const stored = transformed ? base128(file, at) : length;
    if (tag === "cmap") cmap = { start, length };
    start += stored;
  }
  const tables = brotliDecompressSync(file.subarray(at.offset, at.offset + compressedLength));
  const table = tables.subarray(cmap.start, cmap.start + cmap.length);
  const characters = new Set();
  const count = table.readUInt16BE(2);
  for (let i = 0; i < count; i += 1) {
    const offset = table.readUInt32BE(4 + i * 8 + 4);
    const format = table.readUInt16BE(offset);
    if (format === 4) {
      const segments = table.readUInt16BE(offset + 6) / 2;
      const ends = offset + 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const ranges = deltas + segments * 2;
      for (let s = 0; s < segments; s += 1) {
        const end = table.readUInt16BE(ends + s * 2);
        const first = table.readUInt16BE(starts + s * 2);
        const delta = table.readInt16BE(deltas + s * 2);
        const rangeOffset = table.readUInt16BE(ranges + s * 2);
        for (let c = first; c <= end && c !== 0xffff; c += 1) {
          const glyph = rangeOffset === 0
            ? (c + delta) & 0xffff
            : table.readUInt16BE(ranges + s * 2 + rangeOffset + (c - first) * 2);
          if (glyph) characters.add(c);
        }
      }
    } else if (format === 12) {
      const groups = table.readUInt32BE(offset + 12);
      for (let g = 0; g < groups; g += 1) {
        const base = offset + 16 + g * 12;
        for (let c = table.readUInt32BE(base); c <= table.readUInt32BE(base + 4); c += 1) characters.add(c);
      }
    }
  }
  return characters;
}
