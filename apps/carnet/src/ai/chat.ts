/**
 * Conversations and the unified agent loop.
 *
 * Stored locally in IndexedDB ("chats"; never in backups) and synchronized
 * across open tabs via BroadcastChannel. All proposal review cards share a
 * single discriminated `proposals` map (v2, migrating legacy v1 threads on
 * read). Both multi-turn chats (`runTurn`) and one-off tasks (`summarizeOffer`,
 * `complete`) share the same retry and backoff transport (`callWithRetry`).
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
  type MessageDraft,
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

/** The proposals of one `propose_edits` call, for the conversation's history. */
export interface BatchRecord {
  /**
   * The document the edits are for. Older batches lack it when they were for
   * the open document: in a document's own thread, they are that document's.
   */
  documentId?: string;
  proposals: Proposal[];
  errors: string[];
  decisions: Record<string, Decision>;
  /** Decisions already told to the assistant, keyed by proposal id. */
  reported?: Record<string, Decision>;
}

/** The proposals of one `propose_actions` call. */
export interface ActionBatchRecord {
  proposals: ActionProposal[];
  errors: string[];
  decisions: Record<string, Decision>;
  /** Target route persisted per accepted action so "Open" survives reload. */
  links?: Record<string, string>;
  reported?: Record<string, Decision>;
}

/** The proposals of one `propose_profile_edits` call. */
export interface ProfileBatchRecord {
  proposals: ProfileProposal[];
  errors: string[];
  decisions: Record<string, Decision>;
  reported?: Record<string, Decision>;
}

/** The proposal of one `create_document` call. */
export interface CreateDocRecord {
  proposal: CreateDocProposal;
  decision?: Decision;
  createdDocId?: string;
  reportedDecision?: Decision;
}

/** State of one `draft_message` card (persists "Follow-up logged" across reload). */
export interface DraftMessageRecord {
  draft: MessageDraft;
  logged?: boolean;
}

/** Unified discriminated record for every Tier B card, keyed by tool call id. */
export type ProposalEntry =
  | ({ kind: "doc_edits" } & BatchRecord)
  | ({ kind: "actions" } & ActionBatchRecord)
  | ({ kind: "profile" } & ProfileBatchRecord)
  | ({ kind: "create_doc" } & CreateDocRecord)
  | ({ kind: "draft_message" } & DraftMessageRecord);

export const CONVERSATION_VERSION = 2;

export interface Conversation {
  version: 2;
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
  /** Unified proposal and card state, by tool call id. */
  proposals: Record<string, ProposalEntry>;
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
    version: CONVERSATION_VERSION,
    id,
    promptVersion: PROMPT_VERSION,
    lang,
    system,
    items: [],
    sent: {},
    proposals: {},
    createdAt: stamp,
    updatedAt: stamp,
  };
}

/** Convert a v1 conversation (4 separate proposal maps) or v2 record to current v2 shape. */
export function migrateConversation(
  raw: unknown,
  expectedId?: string,
): Conversation | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || (expectedId && obj.id !== expectedId))
    return null;
  if (typeof obj.system !== "string" || !Array.isArray(obj.items)) return null;

  const sent =
    obj.sent && typeof obj.sent === "object"
      ? (obj.sent as Record<string, string>)
      : {};
  const createdAt = typeof obj.createdAt === "string" ? obj.createdAt : now();
  const updatedAt =
    typeof obj.updatedAt === "string" ? obj.updatedAt : createdAt;
  const base = {
    version: CONVERSATION_VERSION as 2,
    id: obj.id,
    promptVersion:
      typeof obj.promptVersion === "number" ? obj.promptVersion : undefined,
    lang: typeof obj.lang === "string" ? (obj.lang as UiLang) : undefined,
    system: obj.system,
    items: obj.items as Item[],
    sent,
    createdAt,
    updatedAt,
  };

  if (obj.version === CONVERSATION_VERSION) {
    const proposals =
      obj.proposals && typeof obj.proposals === "object"
        ? (obj.proposals as Record<string, ProposalEntry>)
        : {};
    return { ...base, proposals };
  }

  if (obj.version === 1) {
    const proposals: Record<string, ProposalEntry> = {};
    const toReported = (
      decisions: Record<string, Decision>,
      flag: unknown,
    ): Record<string, Decision> | undefined =>
      flag === true && Object.keys(decisions).length > 0
        ? { ...decisions }
        : undefined;

    if (obj.batches && typeof obj.batches === "object") {
      for (const [callId, rec] of Object.entries(
        obj.batches as Record<string, BatchRecord & { reported?: unknown }>,
      )) {
        if (!rec || !Array.isArray(rec.proposals)) continue;
        const decisions = rec.decisions ?? {};
        proposals[callId] = {
          kind: "doc_edits",
          documentId: rec.documentId,
          proposals: rec.proposals,
          errors: rec.errors ?? [],
          decisions,
          reported: toReported(decisions, rec.reported),
        };
      }
    }
    if (obj.actionBatches && typeof obj.actionBatches === "object") {
      for (const [callId, rec] of Object.entries(
        obj.actionBatches as Record<
          string,
          ActionBatchRecord & { reported?: unknown }
        >,
      )) {
        if (!rec || !Array.isArray(rec.proposals)) continue;
        const decisions = rec.decisions ?? {};
        proposals[callId] = {
          kind: "actions",
          proposals: rec.proposals,
          errors: rec.errors ?? [],
          decisions,
          reported: toReported(decisions, rec.reported),
        };
      }
    }
    if (obj.profileBatches && typeof obj.profileBatches === "object") {
      for (const [callId, rec] of Object.entries(
        obj.profileBatches as Record<
          string,
          ProfileBatchRecord & { reported?: unknown }
        >,
      )) {
        if (!rec || !Array.isArray(rec.proposals)) continue;
        const decisions = rec.decisions ?? {};
        proposals[callId] = {
          kind: "profile",
          proposals: rec.proposals,
          errors: rec.errors ?? [],
          decisions,
          reported: toReported(decisions, rec.reported),
        };
      }
    }
    if (obj.docProposals && typeof obj.docProposals === "object") {
      for (const [callId, rec] of Object.entries(
        obj.docProposals as Record<
          string,
          CreateDocRecord & { reported?: unknown }
        >,
      )) {
        if (!rec?.proposal) continue;
        proposals[callId] = {
          kind: "create_doc",
          proposal: rec.proposal,
          decision: rec.decision,
          createdDocId: rec.createdDocId,
          reportedDecision: rec.reported === true ? rec.decision : undefined,
        };
      }
    }
    return { ...base, proposals };
  }

  return null;
}

export async function loadConversation(
  id: string,
  freshSystem?: () => string,
  lang: UiLang = uiLang(),
): Promise<Conversation | null> {
  const raw = await idb.get<unknown>("chats", id).catch(() => undefined);
  const saved = migrateConversation(raw, id);
  if (!saved) return null;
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
  proposal?: ProposalEntry;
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
  let attempt = 0;
  while (attempt < maxAttempts) {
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
        // Falling back to plain-text replay should not consume a rate-limit retry attempt.
        replay = false;
        continue;
      }
      const canRetry =
        attempt < maxAttempts - 1 && error instanceof AiError && error.retry;
      if (!canRetry) throw error;
      const delay = retryDelayMs(attempt, error);
      attempt++;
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
 * - Advances `sent` fingerprints only after the provider accepts round 0 so
 *   failed turns never drop unsent context diffs on retry.
 */
export async function runTurn(options: {
  conversation: Conversation;
  user: Extract<Item, { kind: "user" }>;
  nextSent?: Record<string, string>;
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
  let sentCommitted = false;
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
    const nextSent =
      !sentCommitted && options.nextSent ? options.nextSent : conversation.sent;
    sentCommitted = true;
    commit({
      ...conversation,
      sent: nextSent,
      items: [...conversation.items, assistant],
    });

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
      if (!hasVisibleOutput) {
        failTurn(
          result.stop === "refusal"
            ? t("ai.refusedByModel")
            : result.stop === "length"
              ? t("ai.theAisAnswerWasToo")
              : t("ai.emptyReply"),
        );
      }
      return;
    }

    const proposals = { ...conversation.proposals };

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
      if (handled.proposal) {
        proposals[call.id] = handled.proposal;
        hasVisibleOutput = true;
      }
      if (handled.retry) shouldRetry = true;
      return handled.result;
    });

    commit({
      ...conversation,
      proposals,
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
