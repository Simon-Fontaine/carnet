/**
 * Conversations and the unified agent loop.
 *
 * Stored locally in IndexedDB ("chats"; never in backups) and synchronized
 * across open tabs via BroadcastChannel. Both multi-turn chats (`runTurn`)
 * and one-off tasks (`summarizeOffer`, `complete`) share the same retry and
 * backoff transport (`callWithRetry`) covering HTTP 429, 5xx, truncated
 * streams, and provider `pause` turns (server-side URL fetching).
 */
import { t, type UiLang, uiLang } from "~/i18n";
import { broadcast, idb } from "~/lib/db";
import { getStore, newId, now } from "~/lib/store";
import type { Store } from "~/lib/types";
import type { Proposal } from "./edits";
import {
  type Activity,
  AiError,
  type Item,
  retryDelayMs,
  type Stop,
  sleepAbortable,
  type ToolCall,
  type ToolResult,
  type TurnResult,
  turn,
} from "./llm";
import {
  offerFromText,
  offerFromUrl,
  offerSystem,
  PROMPT_VERSION,
  proposeOfferSummary,
  type ToolSpec,
} from "./prompt";
import { addUsage, type ProviderId, type Usage } from "./providers";
import {
  type ActionProposal,
  type CreateDocProposal,
  isReadTool,
  type ProfileProposal,
  runReadTool,
} from "./tools";

export type Decision = "accepted" | "refused" | "stale";

/** The proposals of one propose_edits call, for the conversation's history. */
export interface BatchRecord {
  /** Target document id (set when targeting a draft outside the open editor). */
  documentId?: string;
  proposals: Proposal[];
  errors: string[];
  decisions: Record<string, Decision>;
  /** The decisions were told to the assistant. */
  reported?: boolean;
}

/** The proposals of one propose_actions call. */
export interface ActionBatchRecord {
  proposals: ActionProposal[];
  errors: string[];
  decisions: Record<string, Decision>;
  reported?: boolean;
}

/** The proposals of one propose_profile_edits call. */
export interface ProfileBatchRecord {
  proposals: ProfileProposal[];
  errors: string[];
  decisions: Record<string, Decision>;
  reported?: boolean;
}

/** The proposal of one create_document call. */
export interface CreateDocRecord {
  proposal: CreateDocProposal;
  decision?: Decision;
  createdDocId?: string;
  reported?: boolean;
}

export interface Conversation {
  version: 1;
  /** The document's id, or OVERVIEW (lib/db.ts). */
  id: string;
  /** Bumped when agent instructions/tools evolve so existing threads upgrade cleanly. */
  promptVersion?: number;
  /** Interface language the system prompt was built for. */
  lang?: UiLang;
  system: string;
  items: Item[];
  /** Fingerprints of the state last sent (context.ts). */
  sent: Record<string, string>;
  /** Document edit batches, by tool call id. */
  batches: Record<string, BatchRecord>;
  /** App action batches, by tool call id. */
  actionBatches?: Record<string, ActionBatchRecord>;
  /** Profile edit batches, by tool call id. */
  profileBatches?: Record<string, ProfileBatchRecord>;
  /** Document creation proposals, by tool call id. */
  docProposals?: Record<string, CreateDocRecord>;
  createdAt: string;
  updatedAt: string;
}

export function newConversation(
  id: string,
  system: string,
  lang: UiLang = uiLang(),
): Conversation {
  const stamp = now();
  return {
    version: 1,
    id,
    promptVersion: PROMPT_VERSION,
    lang,
    system,
    items: [],
    sent: {},
    batches: {},
    actionBatches: {},
    profileBatches: {},
    docProposals: {},
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export async function loadConversation(
  id: string,
  freshSystem?: () => string,
  lang: UiLang = uiLang(),
): Promise<Conversation | null> {
  const saved = await idb.get<Conversation>("chats", id).catch(() => undefined);
  if (saved?.version !== 1 || saved.id !== id) return null;
  if (
    freshSystem &&
    (saved.promptVersion !== PROMPT_VERSION || saved.lang !== lang)
  ) {
    return {
      ...saved,
      promptVersion: PROMPT_VERSION,
      lang,
      system: freshSystem(),
      // Reset state fingerprints on prompt upgrade so fresh context is sent cleanly.
      sent: saved.promptVersion !== PROMPT_VERSION ? {} : saved.sent,
    };
  }
  return saved;
}

export function saveConversation(conversation: Conversation) {
  return idb
    .put("chats", conversation.id, { ...conversation, updatedAt: now() })
    .then(() => broadcast({ type: "chats", id: conversation.id }))
    .catch(() => {});
}

export function deleteConversation(id: string) {
  return idb
    .delete("chats", id)
    .then(() => broadcast({ type: "chats", id }))
    .catch(() => {});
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
  /** Human-readable detail for the active step (e.g. which record is read). */
  detail?: string;
  /** Epoch timestamp (ms) when an automatic 429/5xx retry will run. */
  retryAt?: number;
}

/** Human-readable description of a Tier A read-tool call, for status pills. */
export function describeReadCall(
  call: ToolCall,
  store: Store,
  mode: "live" | "done",
): string {
  const input =
    call.input && typeof call.input === "object"
      ? (call.input as Record<string, unknown>)
      : {};
  const id = typeof input.id === "string" ? input.id.trim() : "";

  if (call.name === "get_application") {
    const name = store.applications.find((a) => a.id === id)?.company;
    if (mode === "live")
      return name ? t("ai.step.readingApplication", { name }) : t("ai.reading");
    return name
      ? t("ai.step.applicationNamed", { name })
      : t("ai.step.application");
  }
  if (call.name === "get_document") {
    const name = store.documents.find((d) => d.id === id)?.title;
    if (mode === "live")
      return name ? t("ai.step.readingDocument", { name }) : t("ai.reading");
    return name ? t("ai.step.documentNamed", { name }) : t("ai.step.document");
  }
  if (call.name === "get_profile") {
    return mode === "live" ? t("ai.step.readingProfile") : t("ai.step.profile");
  }
  if (call.name === "list_activities") {
    return mode === "live"
      ? t("ai.step.readingActivities")
      : t("ai.step.activities");
  }
  return mode === "live" ? t("ai.reading") : call.name;
}

/** What a terminal proposal tool call did. */
export interface Handled {
  result: ToolResult;
  batch?: BatchRecord;
  actionBatch?: ActionBatchRecord;
  profileBatch?: ProfileBatchRecord;
  docProposal?: CreateDocRecord;
  retry: boolean;
}

const stopped = () => t("ai.stopped");

/**
 * Shared transport wrapper with exponential backoff + jitter + Retry-After
 * for HTTP 429, 5xx, and truncated streams, plus replay-fallback on 400.
 */
async function callWithRetry(options: {
  target: Target;
  system: string;
  items: Item[];
  tools: ToolSpec[];
  readUrls?: boolean;
  replay: boolean;
  maxTokens: number;
  signal: AbortSignal;
  onReset: () => void;
  onText: (delta: string) => void;
  onActivity: (activity: Activity) => void;
  onRetry?: (delayMs: number) => void;
}): Promise<TurnResult> {
  let replay = options.replay;
  const maxAttempts = 3;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    options.onReset();
    try {
      return await turn({
        ...options.target,
        system: options.system,
        items: options.items,
        tools: options.tools,
        readUrls: options.readUrls,
        replay,
        maxTokens: options.maxTokens,
        signal: options.signal,
        onText: options.onText,
        onActivity: options.onActivity,
      });
    } catch (error) {
      if (options.signal.aborted) throw error;
      if (error instanceof AiError && error.replay && replay) {
        replay = false;
        continue;
      }
      const canRetry =
        attempt < maxAttempts - 1 && error instanceof AiError && error.retry;
      if (!canRetry) throw error;
      const delay = retryDelayMs(attempt, error);
      options.onRetry?.(delay);
      options.onActivity("retrying");
      await sleepAbortable(delay, options.signal);
    }
  }
  throw new AiError(t("ai.theAisAnswerCouldntBe"));
}

/**
 * One unified agent turn:
 * - Executes Tier A read tools automatically (up to 6 read/pause steps).
 * - Hands Tier B proposal tools to `options.handle` and stops for user review.
 * - Retries 429 / 5xx / truncated streams with abortable backoff.
 */
export async function runTurn(options: {
  conversation: Conversation;
  user: Extract<Item, { kind: "user" }>;
  target: Target;
  tools: ToolSpec[];
  readUrls?: boolean;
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

  let readRounds = 0;
  let retryRounds = 0;
  let hasVisibleOutput = false;

  // Appends a standalone failed marker (filtered out on future turns) so prior
  // tool_use / tool_result pairs stay balanced for provider replay.
  const failTurn = (message: string) => {
    commit({
      ...conversation,
      items: [
        ...conversation.items,
        {
          kind: "assistant",
          id: newId(),
          text: "",
          calls: [],
          provider: target.provider,
          model: target.model,
          stop: "end",
          at: now(),
          failed: message,
        },
      ],
    });
  };

  for (let round = 0; round < 8; round++) {
    let draft = "";
    let result: TurnResult;
    try {
      result = await callWithRetry({
        target,
        system: conversation.system,
        items: conversation.items,
        tools: options.tools,
        readUrls: options.readUrls,
        replay: replayable(conversation.items, target.provider, target.model),
        maxTokens: 16000,
        signal,
        onReset: () => {
          draft = "";
        },
        onText: (delta) => {
          draft += delta;
          options.onDraft({ text: draft, activity: "writing" });
        },
        onActivity: (activity) => {
          if (activity !== "retrying")
            options.onDraft({ text: draft, activity });
        },
        onRetry: (delayMs) => {
          options.onDraft({
            text: draft,
            activity: "retrying",
            retryAt: Date.now() + delayMs,
          });
        },
      });
    } catch (error) {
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

    if (result.text.trim()) hasVisibleOutput = true;

    // Server-side pause (e.g. Anthropic web_fetch): continue seamlessly.
    if (result.stop === "pause" && !result.calls.length) {
      if (readRounds++ >= 6) {
        if (!hasVisibleOutput) failTurn(t("ai.emptyReply"));
        return;
      }
      options.onDraft({ text: "", activity: "reading" });
      continue;
    }
    if (!result.calls.length) {
      if (!hasVisibleOutput)
        failTurn(
          result.stop === "refusal"
            ? t("ai.refusedByModel")
            : t("ai.emptyReply"),
        );
      return;
    }

    const batches = { ...conversation.batches };
    const actionBatches = { ...(conversation.actionBatches ?? {}) };
    const profileBatches = { ...(conversation.profileBatches ?? {}) };
    const docProposals = { ...(conversation.docProposals ?? {}) };

    let allRead = true;
    let shouldRetry = false;

    const results: ToolResult[] = result.calls.map((call) => {
      if (result.stop === "length") {
        allRead = false;
        shouldRetry = true;
        return {
          callId: call.id,
          name: call.name,
          isError: true,
          content:
            "Your answer was cut off before this call was complete, so nothing was shown. Propose fewer changes at a time.",
        };
      }
      if (result.stop === "refusal") {
        allRead = false;
        return {
          callId: call.id,
          name: call.name,
          isError: true,
          content: "Not applied.",
        };
      }
      if (isReadTool(call.name)) {
        const currentStore = getStore();
        options.onDraft({
          text: "",
          activity: "reading",
          detail: describeReadCall(call, currentStore, "live"),
        });
        return runReadTool(call, currentStore);
      }
      allRead = false;
      const handled = options.handle(call);
      if (handled.batch) batches[call.id] = handled.batch;
      if (handled.actionBatch) actionBatches[call.id] = handled.actionBatch;
      if (handled.profileBatch) profileBatches[call.id] = handled.profileBatch;
      if (handled.docProposal) docProposals[call.id] = handled.docProposal;
      if (
        handled.batch ||
        handled.actionBatch ||
        handled.profileBatch ||
        handled.docProposal ||
        (call.name === "draft_message" && !handled.result.isError)
      )
        hasVisibleOutput = true;
      if (handled.retry) shouldRetry = true;
      return handled.result;
    });

    commit({
      ...conversation,
      batches,
      actionBatches,
      profileBatches,
      docProposals,
      items: [
        ...conversation.items,
        {
          kind: "results",
          id: newId(),
          results,
          at: now(),
        },
      ],
    });

    if (result.stop === "refusal") {
      if (!hasVisibleOutput) failTurn(t("ai.refusedByModel"));
      return;
    }
    if (allRead) {
      if (readRounds++ >= 6) {
        if (!hasVisibleOutput) failTurn(t("ai.emptyReply"));
        return;
      }
      continue;
    }
    if (shouldRetry && retryRounds++ < 2) continue;
    if (!hasVisibleOutput)
      failTurn(shouldRetry ? t("ai.proposalFailed") : t("ai.emptyReply"));
    return;
  }
  if (!hasVisibleOutput) failTurn(t("ai.emptyReply"));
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

/** A one-off request, outside any conversation, sharing retry/backoff handling. */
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
    let roundText = "";
    const result = await callWithRetry({
      target,
      system: options.system,
      items,
      tools: options.tools,
      readUrls: options.readUrls,
      replay: true,
      maxTokens: options.maxTokens,
      signal: options.signal,
      onReset: () => {
        roundText = "";
      },
      onText: (delta) => {
        roundText += delta;
        options.onText?.(text + roundText);
      },
      onActivity: (activity) => options.onActivity?.(activity),
    });
    text += roundText;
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
  if (result.stop === "length") throw new AiError(t("ai.theAisAnswerWasToo"));
  return { text: result.text, usage: result.usage };
}
