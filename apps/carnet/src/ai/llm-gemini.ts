/**
 * Gemini, through Google's Interactions API, stateless (`store: false`):
 * nothing is kept by Google between requests, so the history goes with each
 * one, the model's steps (thought signatures included) as they came.
 */
import { t } from "~/i18n";
import {
  AiError,
  events,
  httpError,
  type Item,
  parseArguments,
  plainAssistant,
  plainResults,
  post,
  type ToolCall,
  type TurnRequest,
  type TurnResult,
  unreadable,
  userText,
} from "./llm";

type Json = Record<string, unknown>;

const said = (text: string) => [{ type: "text", text }];

function steps(items: Item[], replay: boolean): Json[] {
  const list: Json[] = [];
  let native = false;
  for (const item of items) {
    if (item.kind === "user")
      list.push({ type: "user_input", content: said(userText(item)) });
    else if (item.kind === "assistant") {
      const data =
        replay && item.native?.provider === "gemini"
          ? (item.native.data as Json[])
          : null;
      native = data !== null;
      if (data) list.push(...data);
      else
        list.push({
          type: "model_output",
          content: said(plainAssistant(item)),
        });
    } else if (native)
      for (const r of item.results)
        list.push({
          type: "function_result",
          name: r.name,
          call_id: r.callId,
          result: said(
            r.isError && !/^error:/i.test(r.content)
              ? `Error: ${r.content}`
              : r.content,
          ),
        });
    else list.push({ type: "user_input", content: said(plainResults(item)) });
  }
  return list;
}

export async function geminiTurn(request: TurnRequest): Promise<TurnResult> {
  const tools: Json[] = request.tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: tool.schema,
  }));
  if (request.readUrls) tools.push({ type: "url_context" });
  const response = await post(
    "https://generativelanguage.googleapis.com/v1beta/interactions",
    { "x-goog-api-key": request.key },
    {
      model: request.model,
      store: false,
      stream: true,
      system_instruction: request.system,
      input: steps(request.items, request.replay),
      tools,
      generation_config: { max_output_tokens: request.maxTokens },
    },
    request.signal,
  );

  // The model's steps, rebuilt from the stream as the API would return them.
  const built: Json[] = [];
  const rawArgs: Record<number, string> = {};
  const parsedArgs: Record<number, unknown> = {};
  let text = "";
  let usage: Json = {};
  let status = "";
  let completed = false;
  try {
    for await (const { data } of events(response)) {
      if (data === "[DONE]") break;
      let event: Json;
      try {
        event = JSON.parse(data);
      } catch {
        continue;
      }
      const index = Number(event.index ?? 0);
      switch (event.event_type) {
        case "step.start": {
          const step = { ...(event.step as Json) };
          built[index] = step;
          request.onActivity(
            step.type === "thought"
              ? "thinking"
              : step.type === "model_output"
                ? "writing"
                : step.type === "function_call"
                  ? "proposing"
                  : "reading",
          );
          break;
        }
        case "step.delta": {
          if (!built[index]) built[index] = { type: "model_output" };
          const step = built[index];
          const delta = event.delta as Json;
          if (delta.type === "text") {
            const piece = String(delta.text ?? "");
            if (!Array.isArray(step.content))
              step.content = [{ type: "text", text: "" }];
            const content = step.content as Json[];
            const last = content[content.length - 1] as Json;
            last.text = String(last.text ?? "") + piece;
            if (step.type === "model_output") {
              text += piece;
              request.onText(piece);
            }
          } else if (delta.type === "thought_signature")
            step.signature = delta.signature;
          else if (delta.type === "thought_summary")
            step.summary = [
              ...((step.summary as Json[] | undefined) ?? []),
              delta.content as Json,
            ];
          else if (delta.type === "arguments_delta")
            rawArgs[index] =
              (rawArgs[index] ?? "") + String(delta.arguments ?? "");
          else {
            const { type: _type, ...rest } = delta;
            Object.assign(step, rest);
          }
          break;
        }
        case "step.stop":
          if (rawArgs[index] !== undefined && built[index]) {
            const parsed = parseArguments(rawArgs[index]);
            parsedArgs[index] = parsed;
            // Gemini replay rejects non-object arguments: keep {} in native history.
            built[index].arguments =
              parsed && typeof parsed === "object" && !Array.isArray(parsed)
                ? parsed
                : {};
          }
          break;
        case "interaction.completed": {
          const interaction = event.interaction as Json;
          usage = (interaction.usage as Json) ?? {};
          status = String(interaction.status ?? "");
          completed = true;
          break;
        }
        case "error": {
          const error = event.error as
            | { code?: number; status?: string; message?: string }
            | undefined;
          const msg = error?.message ?? t("common.unknownError");
          if (typeof error?.code === "number" && error.code >= 400)
            throw httpError(error.code, msg);
          if (error?.status === "RESOURCE_EXHAUSTED")
            throw httpError(429, msg);
          if (
            error?.status === "UNAUTHENTICATED" ||
            error?.status === "PERMISSION_DENIED"
          )
            throw httpError(401, msg);
          throw new AiError(t("ai.geminiFailed", { error: msg }), 500, true);
        }
      }
    }
  } catch (error) {
    if (request.signal.aborted || error instanceof AiError) throw error;
    throw unreadable();
  }
  if (!completed) throw unreadable();

  const calls: ToolCall[] = [];
  const native: Json[] = [];
  built.forEach((step, index) => {
    if (!step) return;
    if (step.type === "function_call") {
      calls.push({
        id: String(step.id),
        name: String(step.name),
        input:
          parsedArgs[index] !== undefined
            ? parsedArgs[index]
            : (step.arguments ?? {}),
      });
    }
    native.push(step);
  });
  const number = (key: string) => Number(usage[key] ?? 0);
  const cached = number("total_cached_tokens");
  return {
    text,
    calls,
    native,
    stop: calls.length ? "tool" : status === "incomplete" ? "length" : "end",
    usage: {
      input: Math.max(0, number("total_input_tokens") - cached),
      output: number("total_output_tokens") + number("total_thought_tokens"),
      cached,
    },
  };
}
