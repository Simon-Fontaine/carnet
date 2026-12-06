/**
 * Claude, straight from the browser with the person's own key: Anthropic's
 * Messages API, streamed. Loaded only when Anthropic is the chosen provider.
 */
import {
  AiError,
  events,
  httpError,
  type Item,
  parseArguments,
  plainAssistant,
  plainResults,
  post,
  type Stop,
  type ToolCall,
  type TurnRequest,
  type TurnResult,
  unreadable,
  userText,
} from "./llm";
import { anthropicHeaders } from "./providers";

type Json = Record<string, unknown>;
/** A content block, as Claude streams it and takes it back. */
type Block = Json & { type: string };

function pushUser(list: Json[], content: string | Json[]) {
  const prev = list[list.length - 1];
  if (prev?.role !== "user") {
    list.push({ role: "user", content });
    return;
  }
  // Anthropic requires alternating user/assistant roles: merge adjacent user turns cleanly.
  const toBlocks = (value: unknown): Json[] =>
    Array.isArray(value)
      ? (value as Json[])
      : [{ type: "text", text: String(value ?? "") }];
  prev.content = [...toBlocks(prev.content), ...toBlocks(content)];
}

function messages(items: Item[], replay: boolean): Json[] {
  const list: Json[] = [];
  // tool_result blocks may only answer tool_use blocks sent just before.
  let native = false;
  for (const item of items) {
    if (item.kind === "user") {
      pushUser(list, userText(item));
    } else if (item.kind === "assistant") {
      native = replay && item.native?.provider === "anthropic";
      list.push({
        role: "assistant",
        content: native ? (item.native?.data as Block[]) : plainAssistant(item),
      });
    } else if (native) {
      pushUser(
        list,
        item.results.map((r) => ({
          type: "tool_result",
          tool_use_id: r.callId,
          content: r.content,
          is_error: r.isError || undefined,
        })),
      );
    } else {
      pushUser(list, plainResults(item));
    }
  }
  return list;
}

/** Web fetch, with dynamic filtering: every model offered has it. */
const webFetch = {
  type: "web_fetch_20260318",
  name: "web_fetch",
  max_uses: 3,
  max_content_tokens: 30000,
};

const stops: Record<string, Stop> = {
  end_turn: "end",
  stop_sequence: "end",
  tool_use: "tool",
  max_tokens: "length",
  refusal: "refusal",
  pause_turn: "pause",
};

/** An error in the stream comes after a 200: its type tells what it is. */
const statuses: Record<string, number> = {
  invalid_request_error: 400,
  authentication_error: 401,
  billing_error: 402,
  permission_error: 403,
  rate_limit_error: 429,
  api_error: 500,
  timeout_error: 504,
  overloaded_error: 529,
};

export async function anthropicTurn(request: TurnRequest): Promise<TurnResult> {
  const tools: Json[] = [
    ...request.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.schema,
      // Inputs arrive as they are written; they are checked before use.
      eager_input_streaming: true,
    })),
    ...(request.readUrls ? [webFetch] : []),
  ];
  const response = await post(
    "https://api.anthropic.com/v1/messages",
    anthropicHeaders(request.key),
    {
      model: request.model,
      max_tokens: request.maxTokens,
      system: request.system,
      messages: messages(request.items, request.replay),
      tools,
      cache_control: { type: "ephemeral" },
      stream: true,
    },
    request.signal,
  );

  const content: Block[] = [];
  // Tool inputs arrive as pieces of JSON, read once the stream is over.
  const inputs = new Map<number, string>();
  // Totals: each event that has one replaces the previous figure.
  const usage: Record<string, number> = {};
  const count = (from: unknown) => {
    for (const [name, value] of Object.entries(from ?? {}))
      if (typeof value === "number") usage[name] = value;
  };
  let stop = "";
  let finished = false;
  try {
    for await (const { data } of events(response)) {
      const event = JSON.parse(data) as Json;
      const index = Number(event.index);
      const block = content[index];
      switch (event.type) {
        case "message_start":
          count((event.message as Json | undefined)?.usage);
          break;
        case "content_block_start": {
          const next = { ...(event.content_block as Block) };
          if (Number.isInteger(index) && index >= 0) content[index] = next;
          else content.push(next);
          if (next.type === "thinking" || next.type === "redacted_thinking")
            request.onActivity("thinking");
          else if (next.type === "text") request.onActivity("writing");
          else if (next.type === "tool_use") request.onActivity("proposing");
          else if (next.type === "server_tool_use")
            request.onActivity("reading");
          break;
        }
        case "content_block_delta": {
          const delta = event.delta as Json;
          if (!block) break;
          if (delta.type === "text_delta") {
            block.text = String(block.text ?? "") + delta.text;
            request.onText(String(delta.text));
          } else if (delta.type === "input_json_delta")
            inputs.set(index, (inputs.get(index) ?? "") + delta.partial_json);
          else if (delta.type === "thinking_delta")
            block.thinking = String(block.thinking ?? "") + delta.thinking;
          else if (delta.type === "signature_delta")
            block.signature =
              String(block.signature ?? "") + String(delta.signature ?? "");
          else if (delta.type === "citations_delta")
            block.citations = [
              ...((block.citations as unknown[] | null) ?? []),
              delta.citation,
            ];
          break;
        }
        case "message_delta":
          stop = String((event.delta as Json | undefined)?.stop_reason ?? "");
          count(event.usage);
          break;
        case "message_stop":
          finished = true;
          break;
        case "error": {
          const error = event.error as
            | { type?: string; message?: string }
            | undefined;
          throw httpError(
            statuses[error?.type ?? ""] ?? 500,
            error?.message ?? "",
          );
        }
      }
    }
  } catch (error) {
    if (request.signal.aborted || error instanceof AiError) throw error;
    throw unreadable();
  }
  // Cut short: half an answer isn't kept.
  if (!finished) throw unreadable();

  const calls: ToolCall[] = [];
  let text = "";
  const compact: Block[] = [];
  content.forEach((block, index) => {
    if (!block) return;
    const raw = inputs.get(index);
    const input = raw === undefined ? block.input : parseArguments(raw);
    // Sent back as it came. An input that isn't a JSON object goes back
    // empty: the model reads the error in the tool's answer instead.
    if (raw !== undefined)
      block.input =
        input && typeof input === "object" && !Array.isArray(input)
          ? input
          : {};
    if (block.type === "text") text += String(block.text ?? "");
    else if (block.type === "tool_use")
      calls.push({ id: String(block.id), name: String(block.name), input });
    compact.push(block);
  });
  return {
    text,
    calls,
    native: compact,
    stop: stops[stop] ?? "end",
    usage: {
      input: usage.input_tokens ?? 0,
      output: usage.output_tokens ?? 0,
      cached: usage.cache_read_input_tokens ?? 0,
      cacheWrite: usage.cache_creation_input_tokens ?? 0,
    },
  };
}
