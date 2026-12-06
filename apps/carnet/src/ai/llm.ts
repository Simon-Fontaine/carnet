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

export type Activity = "thinking" | "writing" | "proposing" | "reading";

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
  constructor(
    message: string,
    readonly status = 0,
    /** The request may be sent again as it is (a dropped connection, unreadable JSON). */
    readonly retry = false,
    /** The provider rejected replayed reasoning: send the history as plain text. */
    readonly replay = false,
  ) {
    super(message);
  }
}

export function httpError(status: number, detail: string): AiError {
  const said = detail ? ` (${detail.slice(0, 200)})` : "";
  if (status === 401 || status === 403)
    return new AiError(
      t(
        `Clé refusée par le fournisseur${said}. Vérifiez-la ou reconnectez-vous dans Réglages.`,
        `Key refused by the provider${said}. Check it or connect again in Settings.`,
      ),
      status,
    );
  if (status === 402)
    return new AiError(
      t(
        `Crédit épuisé chez le fournisseur${said}.`,
        `No credit left with the provider${said}.`,
      ),
      status,
    );
  if (status === 429)
    return new AiError(
      t(
        `Trop de demandes pour l'instant${said}. Réessayez dans une minute.`,
        `Too many requests right now${said}. Try again in a minute.`,
      ),
      status,
    );
  if (status >= 500)
    return new AiError(
      t(
        `Le service de l'IA ne répond pas${said}. Réessayez plus tard.`,
        `The AI service isn't responding${said}. Try again later.`,
      ),
      status,
      true,
    );
  const replay =
    status === 400 && /signature|thinking|reasoning|thought/i.test(detail);
  return new AiError(
    t(`Demande refusée${said}.`, `Request refused${said}.`),
    status,
    false,
    replay,
  );
}

export const offline = () =>
  new AiError(
    t(
      "Pas de connexion à Internet : l'assistant en a besoin.",
      "No Internet connection: the assistant needs one.",
    ),
  );

/** POST JSON and fail with a readable error. */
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
    throw httpError(response.status, String(detail));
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
  item.results.map((r) => `[${r.name} → ${r.content}]`).join("\n\n");

/** Send one turn to the provider. */
export async function turn(request: TurnRequest): Promise<TurnResult> {
  const items = request.items.filter(
    (item) => !(item.kind === "assistant" && item.failed),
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
