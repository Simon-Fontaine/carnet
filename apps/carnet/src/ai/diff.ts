/**
 * Small text helpers for the assistant: a word diff for reviewing changes,
 * and reading the JSON inside an answer pasted from another AI chat.
 */
import { t } from "~/i18n";

export type Piece = { kind: "same" | "del" | "add"; text: string };

/** Word-level differences (longest common subsequence), spaces kept. */
export function wordDiff(before: string, after: string): Piece[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () =>
    new Array(m + 1).fill(0),
  );
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const pieces: Piece[] = [];
  const push = (kind: Piece["kind"], text: string) => {
    const last = pieces[pieces.length - 1];
    if (last?.kind === kind) last.text += text;
    else pieces.push({ kind, text });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push("same", a[i]);
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) push("del", a[i++]);
    else push("add", b[j++]);
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("add", b[j++]);
  return pieces;
}

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function locate(text: string, position: number) {
  const before = text.slice(0, position);
  const line = before.split("\n").length;
  const column = position - before.lastIndexOf("\n");
  return t("ai.lineColumn", { line, column });
}

/**
 * Scan string-aware balanced JSON object/array slices inside a block of text.
 * Ignores braces/brackets inside quoted strings so stray `{foo}` in prose
 * around the JSON never breaks extraction.
 */
function findBalancedCandidates(source: string): string[] {
  const candidates: string[] = [];
  const tryFrom = (start: number, open: "{" | "[", close: "}" | "]") => {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < source.length; i++) {
      const ch = source[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === open) {
        depth++;
      } else if (ch === close) {
        depth--;
        if (depth === 0) {
          candidates.push(source.slice(start, i + 1));
          return i;
        }
      }
    }
    return -1;
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{" || ch === "[") {
      const end = tryFrom(i, ch, ch === "{" ? "}" : "]");
      if (end > i) i = end;
    }
  }
  return candidates;
}

/**
 * Strip standalone `//` comment lines and trailing commas without touching any
 * quotes (preserves French guillemets `« »` and typographic quotes inside strings).
 */
function stripCommentsAndTrailingCommas(candidate: string): string {
  return candidate.replace(/^\s*\/\/.*$/gm, "").replace(/,\s*([}\]])/g, "$1");
}

/**
 * Last-resort repair when a chat UI turned JSON delimiters into curly quotes.
 * Never touches French guillemets `« »`, which are punctuation inside strings.
 */
function replaceCurlyQuotes(candidate: string): string {
  return stripCommentsAndTrailingCommas(candidate)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function tryParseCandidate(
  candidate: string,
): { ok: true; value: unknown } | { ok: false; failure: string } {
  const attempts = [
    candidate,
    stripCommentsAndTrailingCommas(candidate),
    replaceCurlyQuotes(candidate),
  ];
  let failure = "";
  for (const attempt of attempts) {
    try {
      const value = JSON.parse(attempt);
      if (value && typeof value === "object") return { ok: true, value };
    } catch (error) {
      if (!failure) {
        const message = (error as Error).message;
        const at = /position (\d+)/.exec(message);
        failure = at ? locate(attempt, Number(at[1])) : message;
      }
    }
  }
  return { ok: false, failure: failure || "invalid JSON" };
}

/**
 * The JSON object (or array) in a pasted answer: multiple code fences, prose
 * with stray braces, French guillemets, trailing commas and comments are tolerated.
 */
export function extractJson(raw: string): Parsed<unknown> {
  const text = raw.trim();
  if (!text)
    return {
      ok: false,
      error: t("ai.pasteTheAisAnswerFirst"),
    };

  // Prefer ```json fences first, then untagged fences, then the full text.
  const jsonFences: string[] = [];
  const otherFences: string[] = [];
  for (const match of text.matchAll(/```([^\n`]*)\n?([\s\S]*?)```/g)) {
    const lang = match[1].trim().toLowerCase();
    const content = match[2].trim();
    if (!content) continue;
    if (lang === "json" || lang === "jsonc") jsonFences.push(content);
    else otherFences.push(content);
  }
  const bodies = [...jsonFences, ...otherFences, text];

  let sawCandidate = false;
  let lastFailure = "";

  for (const body of bodies) {
    const balanced = findBalancedCandidates(body);
    // Prefer objects over arrays when both appear in the same block, largest first.
    const ordered = [...balanced].sort((a, b) => {
      const aObj = a.startsWith("{") ? 1 : 0;
      const bObj = b.startsWith("{") ? 1 : 0;
      if (aObj !== bObj) return bObj - aObj;
      return b.length - a.length;
    });

    // Also keep the outer `{...}` or `[...]` slice for malformed JSON so syntax
    // errors (e.g. missing closing quote) still produce a helpful line/column error.
    const firstBrace = body.indexOf("{");
    const lastBrace = body.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      const outer = body.slice(firstBrace, lastBrace + 1);
      if (!ordered.includes(outer)) ordered.push(outer);
    }

    for (const candidate of ordered) {
      sawCandidate = true;
      const parsed = tryParseCandidate(candidate);
      if (parsed.ok) return parsed;
      if (!lastFailure) lastFailure = parsed.failure;
    }
  }

  if (!sawCandidate)
    return {
      ok: false,
      error: t("ai.noJsonInTheAnswer"),
    };

  return {
    ok: false,
    error: t("ai.theAnswersJsonIsNot", { failure: lastFailure }),
  };
}
