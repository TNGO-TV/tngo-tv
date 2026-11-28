const box = (type, ...parts) => {
  const body = Buffer.concat(parts),
    head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(type, 4, 4, "latin1");
  return Buffer.concat([head, body]);
};
export function storyMp4Fixture({
  width = 90,
  height = 160,
  seconds = 60,
  rotation = false,
  external = false,
} = {}) {
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1234, 4);
  mvhd.writeUInt32BE(1000, 12);
  mvhd.writeUInt32BE(seconds * 1000, 16);
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(1234, 4);
  tkhd.writeInt32BE(rotation ? 0 : 65536, 40);
  tkhd.writeInt32BE(rotation ? 65536 : 0, 44);
  tkhd.writeInt32BE(rotation ? -65536 : 0, 52);
  tkhd.writeInt32BE(rotation ? 0 : 65536, 56);
  tkhd.writeInt32BE(1073741824, 72);
  tkhd.writeUInt32BE(width * 65536, 76);
  tkhd.writeUInt32BE(height * 65536, 80);
  const mdhd = Buffer.alloc(24);
  mdhd.writeUInt32BE(1234, 4);
  mdhd.writeUInt32BE(1000, 12);
  mdhd.writeUInt32BE(seconds * 1000, 16);
  const hdlr = Buffer.alloc(48);
  hdlr.write("vide", 8);
  hdlr.write("PRIVATE_LOCATION", 24);
  const sample = Buffer.alloc(78);
  sample.writeUInt16BE(1, 6);
  sample.write("PRIVATE_ENCODER", 42);
  const stsd = Buffer.alloc(8);
  stsd.writeUInt32BE(1, 4);
  const url = Buffer.alloc(4);
  url.writeUInt32BE(external ? 0 : 1);
  const refs = Buffer.alloc(8);
  refs.writeUInt32BE(1, 4);
  const stbl = box(
    "stbl",
    box("stsd", stsd, box("avc1", sample, box("avcC", Buffer.from([1, 2, 3, 4])))),
    box("stco", Buffer.alloc(8)),
  );
  const minf = box(
    "minf",
    box("vmhd", Buffer.alloc(12)),
    box("dinf", box("dref", refs, box("url ", url))),
    stbl,
  );
  const mdia = box("mdia", box("mdhd", mdhd), box("hdlr", hdlr), minf);
  return Buffer.concat([
    box("ftyp", Buffer.from("isom\0\0\0\0isommp42", "latin1")),
    box(
      "moov",
      box("mvhd", mvhd),
      box("trak", box("tkhd", tkhd), mdia),
      box("udta", Buffer.from("PRIVATE_TITLE_LOCATION")),
    ),
    box("mdat", Buffer.from([0, 1, 2, 3])),
  ]);
}
