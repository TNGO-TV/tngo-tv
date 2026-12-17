/** A single stored JSON entry in a standards-compliant ZIP (no compression dependency). */
export function accountJsonZip(value: unknown) {
  const name = new TextEncoder().encode("tngo-account.json"),
    data = new TextEncoder().encode(JSON.stringify(value, null, 2));
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  crc = (crc ^ 0xffffffff) >>> 0;
  const localLength = 30 + name.length + data.length,
    centralLength = 46 + name.length,
    result = new Uint8Array(localLength + centralLength + 22),
    view = new DataView(result.buffer);
  const u16 = (offset: number, n: number) => view.setUint16(offset, n, true),
    u32 = (offset: number, n: number) => view.setUint32(offset, n, true);
  u32(0, 0x04034b50);
  u16(4, 20);
  u16(6, 0x800);
  u32(14, crc);
  u32(18, data.length);
  u32(22, data.length);
  u16(26, name.length);
  result.set(name, 30);
  result.set(data, 30 + name.length);
  const c = localLength;
  u32(c, 0x02014b50);
  u16(c + 4, 20);
  u16(c + 6, 20);
  u16(c + 8, 0x800);
  u32(c + 16, crc);
  u32(c + 20, data.length);
  u32(c + 24, data.length);
  u16(c + 28, name.length);
  result.set(name, c + 46);
  const e = c + centralLength;
  u32(e, 0x06054b50);
  u16(e + 8, 1);
  u16(e + 10, 1);
  u32(e + 12, centralLength);
  u32(e + 16, c);
  return result;
}

/** ZIP64 with a data descriptor: bounded memory and no 20 MiB/32-bit archive ceiling. */
export function accountJsonZipStream(source: AsyncIterable<string>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder(),
    name = encoder.encode("tngo-account.json");
  const block = (size: number) => {
    const bytes = new Uint8Array(size),
      view = new DataView(bytes.buffer);
    return {
      bytes,
      u16: (at: number, value: number) => view.setUint16(at, value, true),
      u32: (at: number, value: number) => view.setUint32(at, value, true),
      u64: (at: number, value: bigint) => view.setBigUint64(at, value, true),
    };
  };
  async function* zip() {
    const local = block(30 + name.length + 20);
    local.u32(0, 0x04034b50);
    local.u16(4, 45);
    local.u16(6, 0x808);
    local.u32(18, 0xffffffff);
    local.u32(22, 0xffffffff);
    local.u16(26, name.length);
    local.u16(28, 20);
    local.bytes.set(name, 30);
    local.u16(30 + name.length, 1);
    local.u16(32 + name.length, 16);
    yield local.bytes;
    let crc = 0xffffffff,
      size = BigInt(0);
    for await (const text of source) {
      const bytes = encoder.encode(text);
      for (const byte of bytes) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
      size += BigInt(bytes.length);
      yield bytes;
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const descriptor = block(24);
    descriptor.u32(0, 0x08074b50);
    descriptor.u32(4, crc);
    descriptor.u64(8, size);
    descriptor.u64(16, size);
    yield descriptor.bytes;
    const centralOffset = BigInt(local.bytes.length) + size + BigInt(24);
    const central = block(46 + name.length + 28);
    central.u32(0, 0x02014b50);
    central.u16(4, 45);
    central.u16(6, 45);
    central.u16(8, 0x808);
    central.u32(16, crc);
    central.u32(20, 0xffffffff);
    central.u32(24, 0xffffffff);
    central.u16(28, name.length);
    central.u16(30, 28);
    central.u32(42, 0xffffffff);
    central.bytes.set(name, 46);
    const extra = 46 + name.length;
    central.u16(extra, 1);
    central.u16(extra + 2, 24);
    central.u64(extra + 4, size);
    central.u64(extra + 12, size);
    central.u64(extra + 20, BigInt(0));
    yield central.bytes;
    const end64 = block(56);
    end64.u32(0, 0x06064b50);
    end64.u64(4, BigInt(44));
    end64.u16(12, 45);
    end64.u16(14, 45);
    end64.u64(24, BigInt(1));
    end64.u64(32, BigInt(1));
    end64.u64(40, BigInt(central.bytes.length));
    end64.u64(48, centralOffset);
    yield end64.bytes;
    const locator = block(20);
    locator.u32(0, 0x07064b50);
    locator.u64(8, centralOffset + BigInt(central.bytes.length));
    locator.u32(16, 1);
    yield locator.bytes;
    const end = block(22);
    end.u32(0, 0x06054b50);
    end.u16(8, 0xffff);
    end.u16(10, 0xffff);
    end.u32(12, 0xffffffff);
    end.u32(16, 0xffffffff);
    yield end.bytes;
  }
  const iterator = zip();
  return new ReadableStream({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch {
        controller.error(new Error("ACCOUNT_EXPORT_INCOMPLETE"));
        await iterator.return(undefined);
      }
    },
    async cancel() {
      await iterator.return(undefined);
    },
  });
}
