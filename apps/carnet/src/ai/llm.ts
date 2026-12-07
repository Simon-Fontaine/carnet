/**
 * One streamed request to a provider, whatever the provider. A conversation
 * is kept in a neutral form (items); each provider module turns it into its
 * own format and back. What a provider needs replayed exactly (Claude's
 * thinking blocks, OpenAI's reasoning items, Gemini's thought steps) is kept
 * as `native` and sent back as it came, as long as the provider and the
 * model stay the same; otherwise the history goes as plain text.
 */
import { t } from "~/i18n";
import type { ToolSpec } from "./prompt";
import type { ProviderId, Usage } from "./providers";

export type Stop = "end" | "tool" | "length" | "refusal" | "pause";

export interface ToolCall {
  id: string;
  name: string;
  /** Parsed arguments; a string when they couldn't be parsed. */
  input: unknown;
}

export interface ToolResult {
  callId: string;
  name: string;
  content: string;
  isError?: boolean;
}

export interface Native {
  provider: ProviderId;
  model: string;
  data: unknown;
}

export type Item =
  | { kind: "user"; id: string; text: string; context: string; at: string }
  | {
      kind: "assistant";
      id: string;
      text: string;
      calls: ToolCall[];
      native?: Native;
      provider: ProviderId;
      model: string;
      usage?: Usage;
      stop: Stop;
      at: string;
      /** Stopped or failed: shown, never sent again. */
      failed?: string;
    }
  | { kind: "results"; id: string; results: ToolResult[]; at: string };

export type Activity =
  | "thinking"
  | "writing"
  | "proposing"
  | "reading"
  | "retrying";

export interface TurnRequest {
  provider: ProviderId;
  model: string;
  key: string;
  system: string;
  items: Item[];
  tools: ToolSpec[];
  /** Let the provider open web pages itself (reading an offer). */
  readUrls?: boolean;
  /** Send `native` content back as it came. */
  replay: boolean;
  maxTokens: number;
  signal: AbortSignal;
  onText: (delta: string) => void;
  onActivity: (activity: Activity) => void;
}

export interface TurnResult {
  text: string;
  calls: ToolCall[];
  native: unknown;
  stop: Stop;
  usage: Usage;
}

/** A failure to show the person, in their language. */
export class AiError extends Error {
  readonly status: number;
  /** The request may be sent again as it is (429, 5xx, dropped connection). */
  readonly retry: boolean;
  /** The provider rejected replayed reasoning: send the history as plain text. */
  readonly replay: boolean;
  /** Suggested retry delay from `Retry-After`, in milliseconds. */
  readonly retryAfterMs?: number;

  constructor(
    message: string,
    status = 0,
    retry = false,
    replay = false,
    retryAfterMs?: number,
  ) {
    super(message);
    this.status = status;
    this.retry = retry;
    this.replay = replay;
    this.retryAfterMs = retryAfterMs;
  }
}

/** A broken or truncated stream: the turn may be sent again. */
export const unreadable = () =>
  new AiError(t("ai.theAisAnswerCouldntBe"), 0, true);

/** Parse a Retry-After header (seconds or HTTP date) into milliseconds, capped at 30 s. */
export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    const ms = Number(trimmed) * 1000;
    return Math.min(30_000, Math.max(500, ms));
  }
  const ts = Date.parse(trimmed);
  if (!Number.isNaN(ts)) {
    const delta = ts - Date.now();
    if (delta > 0) return Math.min(30_000, Math.max(500, delta));
  }
  return undefined;
}

/** Exponential backoff with jitter (or the provider's Retry-After), capped at 30 s. */
export function retryDelayMs(attempt: number, error: AiError): number {
  if (error.retryAfterMs !== undefined) return error.retryAfterMs;
  const base = Math.min(30_000, 1000 * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 400);
  return base + jitter;
}

/** Abortable delay for rate-limit / server-error backoff. */
export function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted)
    return Promise.reject(signal.reason ?? new Error("abort"));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new Error("abort"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function httpError(
  status: number,
  detail: string,
  retryAfterMs?: number,
): AiError {
  const said = detail ? ` (${detail.slice(0, 200)})` : "";
  if (status === 401 || status === 403)
    return new AiError(t("ai.keyRefusedByTheProvider", { said }), status);
  if (status === 402)
    return new AiError(t("ai.noCreditLeftWithThe", { said }), status);
  if (status === 429)
    return new AiError(
      t("ai.tooManyRequestsRightNow", { said }),
      status,
      true,
      false,
      retryAfterMs,
    );
  if (status >= 500)
    return new AiError(
      t("ai.theAiServiceIsntResponding", { said }),
      status,
      true,
      false,
      retryAfterMs,
    );
  const replay =
    status === 400 && /signature|thinking|reasoning|thought/i.test(detail);
  return new AiError(t("ai.requestRefused", { said }), status, false, replay);
}

export const offline = () =>
  new AiError(t("ai.noInternetConnectionTheAssistant"));

/** POST JSON and fail with a readable error (preserving Retry-After on 429/5xx). */
export async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal,
) {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw offline();
  }
  if (!response.ok) {
    const retryAfterMs = parseRetryAfter(response.headers.get("retry-after"));
    const raw = await response.text().catch(() => "");
    let detail = raw;
    try {
      const json = JSON.parse(raw);
      const error = Array.isArray(json) ? json[0]?.error : json.error;
      detail =
        (typeof error === "string" ? error : error?.message) ??
        json.message ??
        raw;
    } catch {
      // Not JSON: keep the text.
    }
    throw httpError(response.status, String(detail), retryAfterMs);
  }
  return response;
}

/** Server-sent events of a response, as { event, data }. */
export async function* events(
  response: Response,
): AsyncGenerator<{ event: string; data: string }> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let event = "";
  let data: string[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let end = buffer.indexOf("\n");
      while (end >= 0) {
        const line = buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);
        end = buffer.indexOf("\n");
        if (line === "") {
          if (data.length)
            yield { event: event || "message", data: data.join("\n") };
          event = "";
          data = [];
        } else if (!line.startsWith(":")) {
          const colon = line.indexOf(":");
          const field = colon < 0 ? line : line.slice(0, colon);
          const value =
            colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
          if (field === "event") event = value;
          else if (field === "data") data.push(value);
        }
      }
    }
    if (data.length) yield { event: event || "message", data: data.join("\n") };
  } finally {
    reader.releaseLock();
  }
}

/** JSON arguments of a tool call; the raw string when they don't parse. */
export function parseArguments(raw: string): unknown {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** The person's message as sent: Carnet's state, then what they wrote. */
export const userText = (item: Extract<Item, { kind: "user" }>) =>
  item.context ? `${item.context}\n\n${item.text}` : item.text;

/** An assistant turn as plain text, for a history replayed to another model. */
export const plainAssistant = (item: Extract<Item, { kind: "assistant" }>) =>
  [item.text, ...item.calls.map((c) => `[${c.name}]`)]
    .filter(Boolean)
    .join("\n\n") || "…";

export const plainResults = (item: Extract<Item, { kind: "results" }>) =>
  item.results
    .map((r) => `[${r.name} → ${r.isError ? "Error: " : ""}${r.content}]`)
    .join("\n\n");

const STATE_RE = /<carnet_state>\n[\s\S]*?\n<\/carnet_state>/;

function parseStateSections(context: string): [string, string][] {
  const inner = context
    .replace(/^<carnet_state>\n/, "")
    .replace(/\n<\/carnet_state>$/, "");
  const parts = inner.split(/\n\n(?=\[[^\]]+\]\n)/);
  const out: [string, string][] = [];
  for (const part of parts) {
    const match = /^\[([^\]]+)\]\n([\s\S]*)$/.exec(part);
    if (match) out.push([match[1], part]);
  }
  return out;
}

/**
 * Prune superseded `<carnet_state>` sections from older turns when a
 * conversation grows long, keeping prompt caches warm on short chats while
 * preventing context bloat over extended sessions.
 */
export function pruneContextHistory(items: Item[]): Item[] {
  const userIndexes: number[] = [];
  let totalContext = 0;
  items.forEach((item, index) => {
    if (item.kind === "user") {
      userIndexes.push(index);
      totalContext += item.context.length;
    }
  });
  if (userIndexes.length <= 6 && totalContext <= 24_000) return items;

  const seen = new Set<string>();
  const keepRecentFrom = userIndexes[Math.max(0, userIndexes.length - 2)];
  const pruned = [...items];

  for (let i = userIndexes.length - 1; i >= 0; i--) {
    const idx = userIndexes[i];
    const item = pruned[idx];
    if (item.kind !== "user" || !item.context || !STATE_RE.test(item.context))
      continue;
    const sections = parseStateSections(item.context);
    if (!sections.length) continue;
    const kept: string[] = [];
    for (const [heading, block] of sections) {
      if (idx >= keepRecentFrom || !seen.has(heading)) {
        kept.push(block);
      }
      seen.add(heading);
    }
    if (kept.length !== sections.length) {
      const nextContext = kept.length
        ? `<carnet_state>\nSent by Carnet, not written by the person. Earlier unchanged sections omitted.\n\n${kept.join("\n\n")}\n</carnet_state>`
        : "";
      pruned[idx] = { ...item, context: nextContext };
    }
  }
  return pruned;
}

/** Send one turn to the provider. */
export async function turn(request: TurnRequest): Promise<TurnResult> {
  const items = pruneContextHistory(
    request.items.filter((item) => !(item.kind === "assistant" && item.failed)),
  );
  const next = { ...request, items };
  switch (request.provider) {
    case "anthropic":
      return (await import("./llm-anthropic")).anthropicTurn(next);
    case "gemini":
      return (await import("./llm-gemini")).geminiTurn(next);
    default:
      return (await import("./llm-responses")).responsesTurn(next);
  }
}
