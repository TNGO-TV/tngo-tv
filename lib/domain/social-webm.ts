import { SocialError } from "./social";

type Element = { id: number; idBytes: Uint8Array; payload: Uint8Array };
function elements(bytes: Uint8Array): Element[] {
  const result: Element[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    const start = offset;
    let idLength = 1,
      mask = 0x80;
    while (idLength <= 4 && !(bytes[offset] & mask)) {
      idLength++;
      mask >>= 1;
    }
    if (idLength > 4 || offset + idLength >= bytes.length) throw new SocialError("INVALID_WEBM");
    let id = 0;
    for (let i = 0; i < idLength; i++) id = id * 256 + bytes[offset++];
    const sizeStart = offset;
    let sizeLength = 1;
    mask = 0x80;
    while (sizeLength <= 8 && !(bytes[offset] & mask)) {
      sizeLength++;
      mask >>= 1;
    }
    if (sizeLength > 8 || offset + sizeLength > bytes.length) throw new SocialError("INVALID_WEBM");
    let size = BigInt(bytes[offset++] & (mask - 1));
    for (let i = 1; i < sizeLength; i++) size = size * BigInt(256) + BigInt(bytes[offset++]);
    const unknown = size === (BigInt(1) << BigInt(7 * sizeLength)) - BigInt(1);
    if (unknown && ![0x18538067, 0x1f43b675].includes(id)) throw new SocialError("INVALID_WEBM");
    const length = unknown ? bytes.length - offset : Number(size);
    if (!Number.isSafeInteger(length) || length < 0 || offset + length > bytes.length)
      throw new SocialError("INVALID_WEBM");
    result.push({
      id,
      idBytes: bytes.subarray(start, sizeStart),
      payload: bytes.subarray(offset, offset + length),
    });
    offset += length;
    if (result.length > 100000) throw new SocialError("INVALID_WEBM");
  }
  return result;
}
function concatenate(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
function pack(element: Element, payload = element.payload) {
  let n = 1;
  while (BigInt(payload.length) >= (BigInt(1) << BigInt(n * 7)) - BigInt(1)) n++;
  const size = new Uint8Array(n);
  let value = BigInt(payload.length);
  for (let i = n - 1; i >= 0; i--) {
    size[i] = Number(value & BigInt(255));
    value >>= BigInt(8);
  }
  size[0] |= 1 << (8 - n);
  return concatenate([element.idBytes, size, payload]);
}
function filter(bytes: Uint8Array, allowed: number[], map?: (e: Element) => Uint8Array) {
  return concatenate(
    elements(bytes)
      .filter((e) => allowed.includes(e.id))
      .map((e) => (map ? map(e) : pack(e))),
  );
}

/** A new WebM container: media/codec structures only, no tags, attachments, names, location or dates. */
export function sanitiseStoryWebm(bytes: Uint8Array) {
  if (bytes.length < 20 || bytes.length > 20 * 1024 * 1024) throw new SocialError("WEBM_REQUIRED");
  const top = elements(bytes),
    header = top.find((e) => e.id === 0x1a45dfa3),
    segment = top.find((e) => e.id === 0x18538067);
  if (!header || !segment || top.some((e) => ![0x1a45dfa3, 0x18538067].includes(e.id)))
    throw new SocialError("WEBM_REQUIRED");
  const doctype = elements(header.payload).find((e) => e.id === 0x4282);
  if (!doctype || new TextDecoder().decode(doctype.payload) !== "webm")
    throw new SocialError("WEBM_REQUIRED");
  let hasVideo = false,
    hasCluster = false;
  const cleanSegment = filter(segment.payload, [0x1549a966, 0x1654ae6b, 0x1f43b675], (e) => {
    if (e.id === 0x1549a966) return pack(e, filter(e.payload, [0x2ad7b1, 0x4489]));
    if (e.id === 0x1654ae6b)
      return pack(
        e,
        filter(e.payload, [0xae], (track) => {
          const children = elements(track.payload),
            codec = children.find((c) => c.id === 0x86),
            name = codec ? new TextDecoder().decode(codec.payload) : "";
          if (!["V_VP8", "V_VP9", "V_AV1", "A_OPUS", "A_VORBIS"].includes(name))
            throw new SocialError("WEBM_CODEC_REQUIRED");
          if (name.startsWith("V_")) hasVideo = true;
          return pack(
            track,
            filter(
              track.payload,
              [
                0xd7, 0x73c5, 0x83, 0xb9, 0x88, 0x55aa, 0x9c, 0x23e383, 0x86, 0x63a2, 0x56aa,
                0x56bb, 0xe0, 0xe1,
              ],
              (child) =>
                child.id === 0xe0
                  ? pack(child, filter(child.payload, [0xb0, 0xba, 0x54b0, 0x54ba]))
                  : child.id === 0xe1
                    ? pack(child, filter(child.payload, [0xb5, 0x78b5, 0x9f, 0x6264]))
                    : pack(child),
            ),
          );
        }),
      );
    hasCluster = true;
    return pack(
      e,
      filter(e.payload, [0xe7, 0xa3, 0xa0], (child) =>
        child.id === 0xa0
          ? pack(child, filter(child.payload, [0xa1, 0x9b, 0xfb, 0x75a2, 0xfa]))
          : pack(child),
      ),
    );
  });
  if (!hasVideo || !hasCluster) throw new SocialError("WEBM_VIDEO_REQUIRED");
  return concatenate([
    pack(header, filter(header.payload, [0x4286, 0x42f7, 0x42f2, 0x42f3, 0x4282, 0x4287, 0x4285])),
    pack(segment, cleanSegment),
  ]);
}
