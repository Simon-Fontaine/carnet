/**
 * Reads where text sits on each page of a PDF that Chrome printed, with no
 * dependency (streams are inflated with node:zlib, like the portfolio's
 * check-cv). Enough for Chrome's PDFs: plain objects (no object streams) and
 * text drawn in each page's own content stream.
 */
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

export interface PdfPage {
  /** Lines of text drawn on the page. */
  lines: number;
  /** The first and last line of text, in mm from the top of the page. */
  firstMm: number;
  lastMm: number;
}

type Matrix = [number, number, number, number, number, number];

const identity: Matrix = [1, 0, 0, 1, 0, 0];

/** m × n, in the PDF's row-vector convention. */
function multiply(m: Matrix, n: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const [a2, b2, c2, d2, e2, f2] = n;
  return [
    a * a2 + b * c2,
    a * b2 + b * d2,
    c * a2 + d * c2,
    c * b2 + d * d2,
    e * a2 + f * c2 + e2,
    e * b2 + f * d2 + f2,
  ];
}

interface PdfObject {
  dict: string;
  stream?: Buffer;
}

function objects(buffer: Buffer): Map<number, PdfObject> {
  const raw = buffer.toString("latin1");
  const out = new Map<number, PdfObject>();
  const header = /(\d+)\s+\d+\s+obj\b/g;
  for (let m = header.exec(raw); m; m = header.exec(raw)) {
    const from = header.lastIndex;
    const end = raw.indexOf("endobj", from);
    if (end < 0) break;
    const streamAt = raw.indexOf("stream", from);
    if (streamAt < 0 || streamAt > end) {
      out.set(Number(m[1]), { dict: raw.slice(from, end) });
      header.lastIndex = end;
      continue;
    }
    const dict = raw.slice(from, streamAt);
    let start = streamAt + "stream".length;
    if (raw[start] === "\r") start++;
    if (raw[start] === "\n") start++;
    const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
    const stop = length
      ? start + Number(length[1])
      : raw.indexOf("endstream", start);
    out.set(Number(m[1]), { dict, stream: buffer.subarray(start, stop) });
    // Past the stream's bytes, whatever they contain.
    const next = raw.indexOf("endobj", stop);
    if (next < 0) break;
    header.lastIndex = next;
  }
  return out;
}

const refs = (dict: string, key: string): number[] => {
  const value = new RegExp(`/${key}\\s*(\\[[^\\]]*\\]|\\d+\\s+\\d+\\s+R)`).exec(
    dict,
  )?.[1];
  return [...(value ?? "").matchAll(/(\d+)\s+\d+\s+R/g)].map((m) =>
    Number(m[1]),
  );
};

const mediaBox = (dict: string) =>
  /\/MediaBox\s*\[([^\]]*)\]/.exec(dict)?.[1].trim().split(/\s+/).map(Number);

/**
 * The tokens of a content stream: operands and operators. Strings come out as
 * "(string)"; array and dict brackets are dropped, so a TJ array's items are
 * operands like any other. Inline images are skipped.
 */
function* tokens(src: string): Generator<string> {
  const delimiter = /[\s()<>[\]{}/%]/;
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c) || "[]{}".includes(c)) i++;
    else if (src.startsWith("<<", i) || src.startsWith(">>", i)) i += 2;
    else if (c === "%") while (i < src.length && !/[\r\n]/.test(src[i])) i++;
    else if (c === "<") {
      const end = src.indexOf(">", i);
      i = end < 0 ? src.length : end + 1;
      yield "(string)";
    } else if (c === "(") {
      // Balanced parentheses, backslash escapes.
      let depth = 0;
      for (; i < src.length; i++) {
        if (src[i] === "\\") i++;
        else if (src[i] === "(") depth++;
        else if (src[i] === ")" && --depth === 0) break;
      }
      i++;
      yield "(string)";
    } else {
      let j = i + 1;
      while (j < src.length && !delimiter.test(src[j])) j++;
      const token = src.slice(i, j);
      i = j;
      if (token === "ID") {
        const end = src.slice(i).search(/\sEI(\s|$)/);
        i = end < 0 ? src.length : i + end + 3;
      } else yield token;
    }
  }
}

/** Baselines (in PDF units, from the bottom) of the text shown on a page. */
function baselines(content: string): number[] {
  const ys: number[] = [];
  const stack: Matrix[] = [];
  let ctm = identity;
  let tlm = identity;
  let leading = 0;
  const operands: string[] = [];
  const nums = () => operands.map(Number);
  const nextLine = (tx: number, ty: number) => {
    tlm = multiply([1, 0, 0, 1, tx, ty], tlm);
  };
  const show = () => ys.push(multiply(tlm, ctm)[5]);
  for (const token of tokens(content)) {
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(token) || /^[/(]/.test(token)) {
      operands.push(token);
      continue;
    }
    const n = nums();
    switch (token) {
      case "q":
        stack.push(ctm);
        break;
      case "Q":
        ctm = stack.pop() ?? identity;
        break;
      case "cm":
        ctm = multiply(n as Matrix, ctm);
        break;
      case "BT":
        tlm = identity;
        break;
      case "Tm":
        tlm = n as Matrix;
        break;
      case "Td":
        nextLine(n[0], n[1]);
        break;
      case "TD":
        leading = -n[1];
        nextLine(n[0], n[1]);
        break;
      case "TL":
        leading = n[0];
        break;
      case "T*":
        nextLine(0, -leading);
        break;
      case "'":
      case '"':
        nextLine(0, -leading);
        show();
        break;
      case "Tj":
      case "TJ":
        show();
        break;
    }
    operands.length = 0;
  }
  return ys;
}

/** The pages of a PDF, in order, with where their text starts and ends. */
export function readPdf(file: string): PdfPage[] {
  const all = objects(readFileSync(file));
  const catalog = [...all.values()].find((o) =>
    /\/Type\s*\/Catalog\b/.test(o.dict),
  );
  if (!catalog) throw new Error(`${file}: no catalog`);
  const pages: PdfPage[] = [];
  const walk = (id: number, inherited?: number[]) => {
    const dict = all.get(id)?.dict ?? "";
    const box = mediaBox(dict) ?? inherited;
    if (/\/Type\s*\/Pages\b/.test(dict)) {
      for (const kid of refs(dict, "Kids")) walk(kid, box);
      return;
    }
    if (!box) throw new Error(`${file}: page ${id} has no size`);
    const content = refs(dict, "Contents")
      .map((ref) => {
        const object = all.get(ref);
        if (!object?.stream) return "";
        const data = /\/FlateDecode/.test(object.dict)
          ? inflateSync(object.stream)
          : object.stream;
        return data.toString("latin1");
      })
      .join("\n");
    const top = box[3];
    const mm = (y: number) => ((top - y) * 25.4) / 72;
    const ys = baselines(content);
    pages.push({
      lines: new Set(ys.map((y) => y.toFixed(1))).size,
      firstMm: ys.length ? mm(Math.max(...ys)) : Number.NaN,
      lastMm: ys.length ? mm(Math.min(...ys)) : Number.NaN,
    });
  };
  for (const root of refs(catalog.dict, "Pages")) walk(root);
  return pages;
}
