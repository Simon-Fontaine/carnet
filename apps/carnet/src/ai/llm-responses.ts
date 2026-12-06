/**
 * The Responses API, spoken by OpenAI and by OpenRouter: one implementation
 * for both. Stateless (`store: false`): the whole history goes with each
 * request, the output items (reasoning included) exactly as they came.
 */
import { t } from "~/i18n";
import {
  AiError,
  events,
  type Item,
  parseArguments,
  plainAssistant,
  plainResults,
  post,
  type Stop,
  type ToolCall,
  type TurnRequest,
  type TurnResult,
  userText,
} from "./llm";

type Json = Record<string, unknown>;

function input(items: Item[], request: TurnRequest): Json[] {
  const list: Json[] = [];
  let native = false;
  for (const item of items) {
    if (item.kind === "user")
      list.push({ role: "user", content: userText(item) });
    else if (item.kind === "assistant") {
      const data =
        request.replay && item.native?.provider === request.provider
          ? (item.native.data as Json[])
          : null;
      native = data !== null;
      if (data) list.push(...data);
      else list.push({ role: "assistant", content: plainAssistant(item) });
    } else if (native)
      for (const r of item.results)
        list.push({
          type: "function_call_output",
          call_id: r.callId,
          output: r.content,
        });
    else list.push({ role: "user", content: plainResults(item) });
  }
  return list;
}

export async function responsesTurn(request: TurnRequest): Promise<TurnResult> {
  const openrouter = request.provider === "openrouter";
  const tools: Json[] = request.tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.schema,
    strict: false,
  }));
  if (request.readUrls && openrouter)
    tools.push({
      type: "openrouter:web_fetch",
      parameters: { max_uses: 3, max_content_tokens: 30000 },
    });
  const history = input(request.items, request);
  const response = await post(
    openrouter
      ? "https://openrouter.ai/api/v1/responses"
      : "https://api.openai.com/v1/responses",
    { Authorization: `Bearer ${request.key}` },
    {
      model: request.model,
      ...(openrouter
        ? { input: [{ role: "system", content: request.system }, ...history] }
        : { instructions: request.system, input: history }),
      tools,
      stream: true,
      store: false,
      max_output_tokens: request.maxTokens,
    },
    request.signal,
  );

  const output: Json[] = [];
  let text = "";
  let final: Json | null = null;
  for await (const { data } of events(response)) {
    if (data === "[DONE]") break;
    let event: Json;
    try {
      event = JSON.parse(data);
    } catch {
      continue;
    }
    switch (event.type) {
      case "response.output_text.delta":
        text += String(event.delta ?? "");
        request.onText(String(event.delta ?? ""));
        break;
      case "response.output_item.added": {
        const type = (event.item as Json | undefined)?.type;
        request.onActivity(
          type === "reasoning"
            ? "thinking"
            : type === "message"
              ? "writing"
              : type === "function_call"
                ? "proposing"
                : "reading",
        );
        break;
      }
      case "response.output_item.done":
        output.push(event.item as Json);
        break;
      case "response.completed":
      case "response.incomplete":
        final = event.response as Json;
        break;
      case "response.failed": {
        const error = (
          event.response as { error?: { message?: string } } | undefined
        )?.error;
        throw new AiError(
          t(
            `L'IA a échoué : ${error?.message ?? "erreur inconnue"}`,
            `The AI failed: ${error?.message ?? "unknown error"}`,
          ),
          0,
          true,
        );
      }
      case "error": {
        const message = String(
          event.message ?? (event.error as Json | undefined)?.message ?? "",
        );
        throw new AiError(
          t(`L'IA a échoué : ${message}`, `The AI failed: ${message}`),
          0,
          true,
        );
      }
    }
  }

  const items =
    Array.isArray(final?.output) && (final.output as Json[]).length
      ? (final.output as Json[])
      : output;
  const calls: ToolCall[] = items
    .filter((item) => item.type === "function_call")
    .map((item) => ({
      id: String(item.call_id),
      name: String(item.name),
      input: parseArguments(String(item.arguments ?? "")),
    }));
  if (!text)
    for (const item of items)
      if (item.type === "message" && Array.isArray(item.content))
        for (const part of item.content as Json[])
          if (part.type === "output_text") text += String(part.text ?? "");

  const usage = (final?.usage ?? {}) as {
    input_tokens?: number;
    output_tokens?: number;
    input_tokens_details?: { cached_tokens?: number };
    cost?: number;
  };
  const cached = usage.input_tokens_details?.cached_tokens ?? 0;
  const reason = (final?.incomplete_details as { reason?: string } | undefined)
    ?.reason;
  const stop: Stop =
    final?.status === "incomplete"
      ? reason === "content_filter"
        ? "refusal"
        : "length"
      : calls.length
        ? "tool"
        : "end";
  return {
    text,
    calls,
    native: items,
    stop,
    usage: {
      input: Math.max(0, (usage.input_tokens ?? 0) - cached),
      output: usage.output_tokens ?? 0,
      cached,
      cost:
        openrouter && typeof usage.cost === "number" ? usage.cost : undefined,
    },
  };
}
