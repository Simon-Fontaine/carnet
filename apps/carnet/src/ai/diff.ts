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
  return t(
    `ligne ${line}, colonne ${column}`,
    `line ${line}, column ${column}`,
  );
}

/** The JSON object in a pasted answer: code fences, text around it and small slips are tolerated. */
export function extractJson(raw: string): Parsed<unknown> {
  const text = raw.trim();
  if (!text)
    return {
      ok: false,
      error: t(
        "Collez d'abord la réponse de l'IA.",
        "Paste the AI's answer first.",
      ),
    };
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start)
    return {
      ok: false,
      error: t(
        "Aucun JSON dans la réponse. Vérifiez que vous avez copié toute la réponse, accolades { } comprises.",
        "No JSON in the answer. Check that you copied the whole answer, braces { } included.",
      ),
    };
  const candidate = body.slice(start, end + 1);
  const attempts = [
    candidate,
    candidate
      .replace(/[“”«»]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/^\s*\/\/.*$/gm, ""),
  ];
  let failure = "";
  for (const attempt of attempts) {
    try {
      return { ok: true, value: JSON.parse(attempt) };
    } catch (error) {
      const message = (error as Error).message;
      const at = /position (\d+)/.exec(message);
      failure = at ? locate(attempt, Number(at[1])) : message;
    }
  }
  return {
    ok: false,
    error: t(
      `Le JSON de la réponse n'est pas valide (${failure}). Demandez à l'IA de renvoyer le JSON seul, complet.`,
      `The answer's JSON is not valid (${failure}). Ask the AI to send the JSON alone, complete.`,
    ),
  };
}
