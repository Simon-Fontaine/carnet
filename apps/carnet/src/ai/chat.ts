/**
 * Conversations with the assistant: one per document, and one for the
 * assistant beside every page, kept in this browser (IndexedDB "chats"; not
 * in backups), and the loop that runs one turn.
 *
 * A conversation only ever grows: its instructions are fixed when it starts,
 * each message carries the state that changed, and what the provider sent is
 * replayed as it came. That keeps the provider's cache warm and its
 * reasoning valid.
 */
import { t } from "~/i18n";
import { idb } from "~/lib/db";
import { newId, now } from "~/lib/store";
import type { Proposal } from "./edits";
import {
  type Activity,
  AiError,
  type Item,
  type Stop,
  type ToolCall,
  type ToolResult,
  turn,
} from "./llm";
import {
  offerFromText,
  offerFromUrl,
  offerSystem,
  proposeOfferSummary,
  type ToolSpec,
} from "./prompt";
import { addUsage, type ProviderId, type Usage } from "./providers";

export type Decision = "accepted" | "refused" | "stale";

/** The proposals of one propose_edits call, for the conversation's history. */
export interface BatchRecord {
  proposals: Proposal[];
  errors: string[];
  decisions: Record<string, Decision>;
  /** The decisions were told to the assistant. */
  reported?: boolean;
}

export interface Conversation {
  version: 1;
  /** The document's id, or OVERVIEW (lib/db.ts). */
  id: string;
  system: string;
  items: Item[];
  /** Fingerprints of the state last sent (context.ts). */
  sent: Record<string, string>;
  /** By tool call id. */
  batches: Record<string, BatchRecord>;
  createdAt: string;
  updatedAt: string;
}

export function newConversation(id: string, system: string): Conversation {
  const stamp = now();
  return {
    version: 1,
    id,
    system,
    items: [],
    sent: {},
    batches: {},
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export async function loadConversation(
  id: string,
): Promise<Conversation | null> {
  const saved = await idb.get<Conversation>("chats", id).catch(() => undefined);
  return saved?.version === 1 && saved.id === id ? saved : null;
}

export function saveConversation(conversation: Conversation) {
  return idb
    .put("chats", conversation.id, { ...conversation, updatedAt: now() })
    .catch(() => {});
}

export function deleteConversation(id: string) {
  return idb.delete("chats", id).catch(() => {});
}

/** Native content may be replayed when every past turn came from this very model. */
function replayable(items: Item[], provider: ProviderId, model: string) {
  return items.every(
    (item) =>
      item.kind !== "assistant" ||
      item.failed !== undefined ||
      (item.native?.provider === provider && item.native.model === model),
  );
}

export interface Target {
  provider: ProviderId;
  model: string;
  key: string;
}

export interface Draft {
  text: string;
  activity: Activity | null;
}

/** What a tool call did: the result told to the assistant, and whether it should try again. */
export interface Handled {
  result: ToolResult;
  batch?: BatchRecord;
  retry: boolean;
}

const stopped = () => t("Arrêté.", "Stopped.");

/**
 * One turn: the person's message, then the assistant's answer, its tool
 * calls handled, and again when a call failed (at most three rounds).
 */
export async function runTurn(options: {
  conversation: Conversation;
  user: Extract<Item, { kind: "user" }>;
  target: Target;
  tools: ToolSpec[];
  signal: AbortSignal;
  onDraft: (draft: Draft) => void;
  onChange: (conversation: Conversation) => void;
  handle: (call: ToolCall) => Handled;
}) {
  const { target, signal } = options;
  let conversation: Conversation = {
    ...options.conversation,
    items: [...options.conversation.items, options.user],
  };
  const commit = (next: Conversation) => {
    conversation = next;
    options.onChange(next);
    void saveConversation(next);
  };
  commit(conversation);

  for (let round = 0; round < 3; round++) {
    let draft = "";
    let replay = replayable(conversation.items, target.provider, target.model);
    let result: Awaited<ReturnType<typeof turn>> | null = null;
    for (let attempt = 0; attempt < 2 && !result; attempt++) {
      draft = "";
      try {
        result = await turn({
          ...target,
          system: conversation.system,
          items: conversation.items,
          tools: options.tools,
          replay,
          maxTokens: 16000,
          signal,
          onText: (delta) => {
            draft += delta;
            options.onDraft({ text: draft, activity: "writing" });
          },
          onActivity: (activity) => options.onDraft({ text: draft, activity }),
        });
      } catch (error) {
        const again =
          !signal.aborted &&
          attempt === 0 &&
          error instanceof AiError &&
          (error.retry || (error.replay && replay));
        if (again) {
          if (error instanceof AiError && error.replay) replay = false;
          continue;
        }
        const failed = signal.aborted
          ? stopped()
          : error instanceof AiError
            ? error.message
            : String(error);
        commit({
          ...conversation,
          items: [
            ...conversation.items,
            {
              kind: "assistant",
              id: newId(),
              text: draft,
              calls: [],
              provider: target.provider,
              model: target.model,
              stop: "end",
              at: now(),
              failed,
            },
          ],
        });
        return;
      }
    }
    if (!result) return;

    const assistant: Extract<Item, { kind: "assistant" }> = {
      kind: "assistant",
      id: newId(),
      text: result.text,
      calls: result.calls,
      native: {
        provider: target.provider,
        model: target.model,
        data: result.native,
      },
      provider: target.provider,
      model: target.model,
      usage: result.usage,
      stop: result.stop,
      at: now(),
    };
    commit({ ...conversation, items: [...conversation.items, assistant] });
    if (!result.calls.length) return;

    // Every call is answered, even when it can't be used.
    const handled = result.calls.map((call): Handled => {
      if (result.stop === "length")
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              "Your answer was cut off before this call was complete, so nothing was shown. Propose fewer changes at a time.",
          },
          retry: true,
        };
      if (result.stop === "refusal")
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: "Not applied.",
          },
          retry: false,
        };
      return options.handle(call);
    });
    const batches = { ...conversation.batches };
    handled.forEach((h, i) => {
      if (h.batch) batches[result.calls[i].id] = h.batch;
    });
    commit({
      ...conversation,
      batches,
      items: [
        ...conversation.items,
        {
          kind: "results",
          id: newId(),
          results: handled.map((h) => h.result),
          at: now(),
        },
      ],
    });
    if (result.stop === "refusal" || !handled.some((h) => h.retry)) return;
  }
}

/** Cost of the turns since the person's last message, for the line under it. */
export function turnUsage(
  items: Item[],
  from: number,
): { usage?: Usage; provider?: ProviderId; model?: string } {
  let usage: Usage | undefined;
  let last: Extract<Item, { kind: "assistant" }> | undefined;
  for (const item of items.slice(from)) {
    if (item.kind === "user") break;
    if (item.kind === "assistant" && item.usage) {
      usage = addUsage(usage, item.usage);
      last = item;
    }
  }
  return { usage, provider: last?.provider, model: last?.model };
}

/** A one-off request, outside any conversation. */
async function once(options: {
  target: Target;
  system: string;
  prompt: string;
  tools: ToolSpec[];
  readUrls?: boolean;
  signal: AbortSignal;
  maxTokens: number;
  onActivity?: (activity: Activity) => void;
  onText?: (text: string) => void;
  /** Stop as soon as this tool is called. */
  until?: string;
}): Promise<{ text: string; call?: ToolCall; usage?: Usage; stop: Stop }> {
  const { target } = options;
  const items: Item[] = [
    { kind: "user", id: newId(), text: options.prompt, context: "", at: now() },
  ];
  let text = "";
  let usage: Usage | undefined;
  // A provider may pause while it reads a page: it is sent back to carry on.
  for (let round = 0; round < 4; round++) {
    const result = await turn({
      ...target,
      system: options.system,
      items,
      tools: options.tools,
      readUrls: options.readUrls,
      replay: true,
      maxTokens: options.maxTokens,
      signal: options.signal,
      onText: (delta) => {
        text += delta;
        options.onText?.(text);
      },
      onActivity: (activity) => options.onActivity?.(activity),
    });
    usage = addUsage(usage, result.usage);
    const call = result.calls.find((c) => c.name === options.until);
    if (call || result.stop !== "pause")
      return { text, call, usage, stop: result.stop };
    items.push({
      kind: "assistant",
      id: newId(),
      text: result.text,
      calls: [],
      native: {
        provider: target.provider,
        model: target.model,
        data: result.native,
      },
      provider: target.provider,
      model: target.model,
      stop: result.stop,
      at: now(),
    });
  }
  return { text, usage, stop: "pause" };
}

/** Read an offer, from its address (with the provider's own tool) or from its text. */
export async function summarizeOffer(
  target: Target,
  source: { url: string } | { text: string },
  signal: AbortSignal,
  onActivity?: (activity: Activity) => void,
) {
  const result = await once({
    target,
    system: offerSystem,
    prompt:
      "url" in source
        ? offerFromUrl(source.url)
        : offerFromText(source.text.slice(0, 30000)),
    tools: [proposeOfferSummary],
    readUrls: "url" in source,
    signal,
    maxTokens: 8000,
    onActivity,
    until: proposeOfferSummary.name,
  });
  return { input: result.call?.input, text: result.text, usage: result.usage };
}

/** A plain one-off answer (importing a CV). */
export async function complete(
  target: Target,
  system: string,
  prompt: string,
  signal: AbortSignal,
  onText?: (text: string) => void,
) {
  const result = await once({
    target,
    system,
    prompt,
    tools: [],
    signal,
    maxTokens: 32000,
    onText,
  });
  if (result.stop === "length")
    throw new AiError(
      t(
        "La réponse de l'IA était trop longue et a été coupée.",
        "The AI's answer was too long and got cut off.",
      ),
    );
  return { text: result.text, usage: result.usage };
}
