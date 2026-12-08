/**
 * Minimal ZIP writer and reader, in the browser: enough for backups and
 * .xlsx files. Compression is the browser's own (CompressionStream). The
 * reader accepts stored and deflated entries (what Windows, macOS and this
 * writer produce).
 */
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const MAX_ENTRY_BYTES = 256 * 1024 * 1024;
const MAX_TOTAL_BYTES = 512 * 1024 * 1024;

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Decompress a raw deflate stream, aborting early if output exceeds `limit`. */
async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel().catch(() => {});
        throw new ZipError("too-large");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof ZipError) throw error;
    throw new ZipError("damaged");
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function dosTime(date: Date) {
  return {
    time:
      (date.getHours() << 11) |
      (date.getMinutes() << 5) |
      Math.floor(date.getSeconds() / 2),
    date:
      ((date.getFullYear() - 1980) << 9) |
      ((date.getMonth() + 1) << 5) |
      date.getDate(),
  };
}

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

/** Already compressed: stored as is. */
const packed = /\.(pdf|png|jpe?g|webp|gif|zip|docx|xlsx|pptx|odt|mp4|heic)$/i;

export async function zip(
  entries: ZipEntry[],
  when = new Date(),
  mime = "application/zip",
): Promise<Blob> {
  if (entries.length > 0xffff) throw new ZipError("too-large");
  const { time, date } = dosTime(when);
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name.replaceAll("\\", "/"));
    const method = packed.test(entry.name) ? 0 : 8;
    const body = method === 8 ? await deflate(entry.data) : entry.data;
    if (
      name.length > 0xffff ||
      entry.data.length > 0xffffffff ||
      body.length > 0xffffffff ||
      offset > 0xffffffff
    )
      throw new ZipError("too-large");
    const crc = crc32(entry.data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, method, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, entry.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, body);

    const head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 20, true);
    head.setUint16(8, 0x0800, true);
    head.setUint16(10, method, true);
    head.setUint16(12, time, true);
    head.setUint16(14, date, true);
    head.setUint32(16, crc, true);
    head.setUint32(20, body.length, true);
    head.setUint32(24, entry.data.length, true);
    head.setUint16(28, name.length, true);
    head.setUint32(42, offset, true);
    central.push(new Uint8Array(head.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  if (offset > 0xffffffff || size > 0xffffffff) throw new ZipError("too-large");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob(
    [...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[],
    { type: mime },
  );
}

export type ZipErrorCode =
  | "not-a-zip"
  | "damaged"
  | "compression"
  | "encrypted"
  | "zip64"
  | "too-large";

export class ZipError extends Error {
  readonly code: ZipErrorCode;
  constructor(code: ZipErrorCode) {
    super(code);
    this.code = code;
  }
}

export async function unzip(
  input: ArrayBuffer,
  options: { maxEntryBytes?: number; maxTotalBytes?: number } = {},
): Promise<ZipEntry[]> {
  const maxEntryBytes = options.maxEntryBytes ?? MAX_ENTRY_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? MAX_TOTAL_BYTES;
  const bytes = new Uint8Array(input);
  if (bytes.length < 22) throw new ZipError("not-a-zip");
  const view = new DataView(input);
  // EOCD sits at the end, preceded by at most 65,535 bytes of archive comment.
  const minEnd = Math.max(0, bytes.length - 22 - 0xffff);
  let end = bytes.length - 22;
  while (end >= minEnd) {
    if (
      view.getUint32(end, true) === 0x06054b50 &&
      end + 22 + view.getUint16(end + 20, true) === bytes.length
    )
      break;
    end--;
  }
  if (end < minEnd) throw new ZipError("not-a-zip");
  const count = view.getUint16(end + 10, true);
  const cdSize = view.getUint32(end + 12, true);
  const cdOffset = view.getUint32(end + 16, true);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff)
    throw new ZipError("zip64");
  const cdEnd = cdOffset + cdSize;
  if (cdEnd > end) throw new ZipError("damaged");

  let pointer = cdOffset;
  let totalBytes = 0;
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (pointer + 46 > cdEnd || view.getUint32(pointer, true) !== 0x02014b50)
      throw new ZipError("damaged");
    const flags = view.getUint16(pointer + 8, true);
    if (flags & 1) throw new ZipError("encrypted");
    const method = view.getUint16(pointer + 10, true);
    const expectedCrc = view.getUint32(pointer + 16, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const uncompressedSize = view.getUint32(pointer + 24, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const localOffset = view.getUint32(pointer + 42, true);
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff
    )
      throw new ZipError("zip64");
    const nextPointer = pointer + 46 + nameLength + extraLength + commentLength;
    if (nextPointer > cdEnd) throw new ZipError("damaged");
    const name = decoder.decode(
      bytes.subarray(pointer + 46, pointer + 46 + nameLength),
    );
    if (
      localOffset + 30 > cdOffset ||
      view.getUint32(localOffset, true) !== 0x04034b50
    )
      throw new ZipError("damaged");
    const localName = view.getUint16(localOffset + 26, true);
    const localExtra = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localName + localExtra;
    if (start + compressedSize > cdOffset) throw new ZipError("damaged");
    if (!name.endsWith("/")) {
      if (
        uncompressedSize > maxEntryBytes ||
        totalBytes + uncompressedSize > maxTotalBytes
      )
        throw new ZipError("too-large");
      let data: Uint8Array;
      if (method === 0) {
        if (compressedSize !== uncompressedSize) throw new ZipError("damaged");
        data = bytes.slice(start, start + compressedSize);
      } else if (method === 8) {
        const limit = Math.min(maxEntryBytes, maxTotalBytes - totalBytes);
        data = await inflate(
          bytes.subarray(start, start + compressedSize),
          limit,
        );
      } else {
        throw new ZipError("compression");
      }
      if (data.length !== uncompressedSize || crc32(data) !== expectedCrc)
        throw new ZipError("damaged");
      totalBytes += data.length;
      entries.push({ name, data });
    }
    pointer = nextPointer;
  }
  return entries;
}
