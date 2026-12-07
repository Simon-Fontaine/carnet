import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { unzip, ZipError, zip } from "~/lib/zip";

const enc = (text: string) => new TextEncoder().encode(text);
const dec = (data: Uint8Array) => new TextDecoder().decode(data);

describe("zip / unzip", () => {
  it("round-trips deflated text and stored binary files", async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e]);
    const archive = await zip([
      { name: "carnet.json", data: enc('{"hello":"monde — café"}') },
      { name: "candidatures/2026-12 Acme/CV.pdf", data: pdfBytes },
    ]);
    assert.equal(archive.type, "application/zip");
    const entries = await unzip(await archive.arrayBuffer());
    assert.equal(entries.length, 2);
    assert.equal(entries[0].name, "carnet.json");
    assert.equal(dec(entries[0].data), '{"hello":"monde — café"}');
    assert.equal(entries[1].name, "candidatures/2026-12 Acme/CV.pdf");
    assert.deepEqual(entries[1].data, pdfBytes);
  });

  it("rejects non-zip and truncated inputs", async () => {
    await assert.rejects(
      () => unzip(enc("not a zip").buffer),
      (err: unknown) => err instanceof ZipError && err.code === "not-a-zip",
    );
    await assert.rejects(
      () => unzip(new ArrayBuffer(64)),
      (err: unknown) => err instanceof ZipError && err.code === "not-a-zip",
    );
  });

  it("detects CRC-32 corruption on stored entries", async () => {
    const archive = await zip([
      { name: "doc.pdf", data: enc("original payload bytes") },
    ]);
    const buf = new Uint8Array(await archive.arrayBuffer());
    // Flip a byte inside the stored payload (right after 30 + "doc.pdf".length = 37).
    buf[37] ^= 0xff;
    await assert.rejects(
      () => unzip(buf.buffer),
      (err: unknown) => err instanceof ZipError && err.code === "damaged",
    );
  });

  it("rejects encrypted entries with ZipError('encrypted')", async () => {
    const archive = await zip([{ name: "a.txt", data: enc("secret") }]);
    const buf = await archive.arrayBuffer();
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    const end = bytes.length - 22;
    const cdOffset = view.getUint32(end + 16, true);
    // Set GPBF bit 0 (encrypted) in central directory header.
    view.setUint16(cdOffset + 8, view.getUint16(cdOffset + 8, true) | 1, true);
    await assert.rejects(
      () => unzip(buf),
      (err: unknown) => err instanceof ZipError && err.code === "encrypted",
    );
  });

  it("rejects ZIP64 sentinels with ZipError('zip64')", async () => {
    const archive = await zip([{ name: "a.txt", data: enc("hello") }]);
    const buf = await archive.arrayBuffer();
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    const end = bytes.length - 22;
    view.setUint16(end + 10, 0xffff, true);
    await assert.rejects(
      () => unzip(buf),
      (err: unknown) => err instanceof ZipError && err.code === "zip64",
    );
  });

  it("rejects unsupported compression methods with ZipError('compression')", async () => {
    const archive = await zip([{ name: "a.pdf", data: enc("hello") }]);
    const buf = await archive.arrayBuffer();
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    const end = bytes.length - 22;
    const cdOffset = view.getUint32(end + 16, true);
    view.setUint16(cdOffset + 10, 12, true); // bzip2
    await assert.rejects(
      () => unzip(buf),
      (err: unknown) => err instanceof ZipError && err.code === "compression",
    );
  });

  it("aborts decompression when an entry exceeds maxEntryBytes", async () => {
    const big = new Uint8Array(64 * 1024).fill(0x41);
    const archive = await zip([{ name: "bomb.txt", data: big }]);
    const buf = await archive.arrayBuffer();
    await assert.rejects(
      () => unzip(buf, { maxEntryBytes: 1024 }),
      (err: unknown) => err instanceof ZipError && err.code === "too-large",
    );
  });
});
