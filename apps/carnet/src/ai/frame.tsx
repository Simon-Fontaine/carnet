/**
 * The unified assistant's frame: calm header with direct New/Close controls,
 * optional full-width thread switcher, first-use privacy notice, connection
 * onboarding, structured thread renderer (editorial prose, read-tool step
 * accordions, live retry countdown), unified composer with inline model
 * switcher, and the `useChat` hook with cross-tab synchronization.
 */
import { cn } from "@carnet/core/cn";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "~/components/icons";
import {
  copyText,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  toastError,
  undoToast,
} from "~/components/overlays";
import { Button, ButtonLink, IconButton, Spinner } from "~/components/ui";
import { t, tPlural, uiLang, useUiLang } from "~/i18n";
import { onBroadcast } from "~/lib/db";
import { newId, now, useStore } from "~/lib/store";
import { navigate } from "~/router";
import { activities, Prose } from "./answer";
import {
  type Conversation,
  type Draft,
  deleteConversation,
  describeReadCall,
  type Handled,
  loadConversation,
  newConversation,
  runTurn,
  saveConversation,
  type Target,
  turnUsage,
} from "./chat";
import { keyOf, setPrefs, startOpenRouter, useConnection } from "./connection";
import { type ContextPart, contextBlock } from "./context";
import type { Activity, Item, ToolCall, ToolResult } from "./llm";
import type { Starter, ToolSpec } from "./prompt";
import {
  costOf,
  formatCost,
  modelLabel,
  providerIds,
  providers,
  typicalCost,
} from "./providers";
import { isReadTool } from "./tools";

/** Items a conversation adds to the header's overflow menu. */
export type MenuItems = (close: () => void) => ReactNode;

export interface HeadOptions {
  /** Direct "New conversation" button in the top bar. */
  onNew?: () => void;
  /** Whether the "New conversation" button is active (non-empty & idle). */
  canNew?: boolean;
  /** Optional extra items in the overflow options menu. */
  items?: MenuItems;
  /** Optional subheader below the top bar (e.g. Editor thread switcher). */
  subheader?: ReactNode;
}

export type Head = (options?: HeadOptions) => ReactNode;

const estimate = (target: Target) =>
  typicalCost(target.provider, target.model, uiLang());

export function Notice({ target }: { target: Target }) {
  const name = providers[target.provider].label;
  const price = estimate(target);
  return (
    <div className="rounded-lg border border-line bg-sunken/50 p-4 text-sm">
      <div className="flex items-center gap-2 font-medium text-ink">
        <Icon name="lock" size="sm" className="shrink-0 text-accent" />
        <span>{t("ai.beforeYouStart")}</span>
      </div>
      <ul className="mt-2.5 list-disc space-y-1.5 pl-4 leading-relaxed text-ink-2">
        <li>{t("ai.yourMessagesAndWhatThe", { name })}</li>
        <li>
          {t("ai.handlesThemUnderItsOwn", { name })}
          {price
            ? t("ai.perMessageWith", {
                price,
                model: modelLabel(target.provider, target.model),
              })
            : "."}
        </li>
        <li>{t("ai.theAssistantProposesYouDecide")}</li>
      </ul>
      <Button
        size="sm"
        variant="primary"
        className="mt-3.5"
        onClick={() => setPrefs({ noticeSeen: true })}
      >
        {t("ai.gotIt")}
      </Button>
    </div>
  );
}

function Connect({ onPaste }: { onPaste: () => void }) {
  return (
    <div className="flex flex-1 flex-col justify-center gap-4 px-5 py-6">
      <div className="flex flex-col items-start gap-2.5">
        <span className="flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
          <Icon name="sparkles" size="lg" />
        </span>
        <p className="text-sm leading-relaxed text-ink-2">
          {t("ai.connectAnAiToTalk")}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Button
          variant="primary"
          className="w-full"
          onClick={() =>
            void startOpenRouter("saved", location.pathname).catch(toastError)
          }
        >
          {t("ai.signInWithOpenrouter")}
        </Button>
        <p className="text-xs leading-relaxed text-ink-3">
          {t("ai.oneAccountForClaudeGpt")}
        </p>
        <ButtonLink href="/settings#assistant" className="w-full">
          {t("ai.useAnAnthropicOpenaiOr")}
        </ButtonLink>
        <Button
          variant="ghost"
          icon="copy"
          className="w-full"
          onClick={onPaste}
        >
          {t("ai.noConnectionCopyAndPaste")}
        </Button>
      </div>
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center text-ink-3">
      <Spinner />
    </div>
  );
}

/**
 * The assistant's frame: a conversation with the AI connected, else a way to
 * connect one, or copy and paste with another AI chat.
 */
export function AssistantFrame({
  onClose,
  chat,
  paste,
}: {
  onClose: () => void;
  chat: (target: Target, head: Head, onPaste: () => void) => ReactNode;
  paste: (onBack: (() => void) | null) => ReactNode;
}) {
  useUiLang();
  const connection = useConnection();
  const [pasting, setPasting] = useState(false);
  const active = connection.active;
  // The key is read when a request leaves, never kept in the page's state.
  const target: Target | null = active ? { ...active, key: "" } : null;

  const head: Head = (options) => (
    <div className="border-b border-line bg-surface">
      <header className="flex h-12 items-center gap-2 pr-2 pl-4">
        <Icon name="sparkles" size="sm" className="shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold tracking-tight text-ink">
            {t("nav.assistant")}
          </h2>
          {pasting && (
            <p className="truncate text-xs text-ink-3">
              {t("ai.copyAndPasteWithAnother")}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {options?.onNew && (
            <IconButton
              icon="newChat"
              size="sm"
              label={t("ai.newConversation")}
              disabled={!options.canNew}
              onClick={options.onNew}
            />
          )}
          <Popover
            align="end"
            button={(p) => (
              <IconButton
                icon="more"
                size="sm"
                label={t("ai.assistantOptions")}
                {...p}
              />
            )}
          >
            {(close) => (
              <>
                {options?.items?.(close)}
                <MenuItem
                  icon="copy"
                  onSelect={() => {
                    close();
                    setPasting(!pasting);
                  }}
                >
                  {pasting
                    ? t("ai.backToConversation")
                    : t("ai.copyAndPasteWithAnother")}
                </MenuItem>
                <MenuSeparator />
                <MenuItem
                  icon="settings"
                  onSelect={() => {
                    close();
                    navigate("/settings#assistant");
                  }}
                >
                  {t("ai.assistantSettings")}
                </MenuItem>
              </>
            )}
          </Popover>
          <IconButton
            icon="x"
            size="sm"
            label={t("ai.closeTheAssistant")}
            onClick={onClose}
          />
        </div>
      </header>
      {options?.subheader && (
        <div className="px-3 pb-2.5">{options.subheader}</div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {pasting ? (
        <>
          {head()}
          {paste(target ? () => setPasting(false) : null)}
        </>
      ) : !connection.loaded ? (
        <>
          {head()}
          <Loading />
        </>
      ) : target ? (
        chat(target, head, () => setPasting(true))
      ) : (
        <>
          {head()}
          <Connect onPaste={() => setPasting(true)} />
        </>
      )}
    </div>
  );
}

/** One turn to send: the person's text, the state and what the tools do. */
interface Turn {
  text: string;
  conversation: Conversation;
  parts: ContextPart[];
  tools: ToolSpec[];
  readUrls?: boolean;
  handle: (call: ToolCall) => Handled;
  /** What screen readers hear once the answer is in. */
  done: () => string;
}

/** A conversation: loaded once, synced across tabs, sent turn by turn. */
export function useChat(id: string, system: () => string, target: Target) {
  const lang = useUiLang();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState("");
  const controller = useRef<AbortController | null>(null);
  const instructions = useRef(system);
  instructions.current = system;
  const busyRef = useRef(false);
  busyRef.current = draft !== null;

  useEffect(() => {
    let live = true;
    const load = () => {
      void loadConversation(id, () => instructions.current(), lang).then(
        (saved) => {
          if (live)
            setConversation(
              saved ?? newConversation(id, instructions.current(), lang),
            );
        },
      );
    };
    setConversation(null);
    load();
    const stopSync = onBroadcast((msg) => {
      if (msg.type === "chats" && msg.id === id && !busyRef.current) load();
    });
    return () => {
      live = false;
      stopSync();
      controller.current?.abort();
    };
  }, [id, lang]);

  const busy = draft !== null;

  /** Sends a turn; false when it can't go (busy, or no key). */
  const send = (turnReq: Turn) => {
    const key = keyOf(target.provider);
    if (busy || !key) return false;
    const { text: context, sent } = contextBlock(
      turnReq.parts,
      turnReq.conversation.sent,
    );
    const abort = new AbortController();
    controller.current = abort;
    setStatus("");
    setDraft({ text: "", activity: "thinking" });
    void runTurn({
      conversation: { ...turnReq.conversation, sent },
      user: {
        kind: "user",
        id: newId(),
        text: turnReq.text,
        context,
        at: now(),
      },
      target: { ...target, key },
      tools: turnReq.tools,
      readUrls: turnReq.readUrls,
      signal: abort.signal,
      onDraft: setDraft,
      onChange: setConversation,
      handle: turnReq.handle,
    })
      .catch(toastError)
      .finally(() => {
        setDraft(null);
        controller.current = null;
        setStatus(turnReq.done());
      });
    return true;
  };

  const restart = () => {
    if (!conversation || busy) return;
    const before = conversation;
    void deleteConversation(before.id);
    setConversation(newConversation(before.id, instructions.current(), lang));
    undoToast(t("ai.newConversation"), () => {
      setConversation(before);
      void saveConversation(before);
    });
  };

  return {
    conversation,
    setConversation,
    draft,
    busy,
    status,
    send,
    stop: () => controller.current?.abort(),
    restart,
    canRestart: !busy && Boolean(conversation?.items.length),
  };
}

interface ReadStep {
  call: ToolCall;
  result?: ToolResult;
}

/** Compact collapsible pill for Tier A read-tool calls performed in a turn. */
function ReadSteps({ steps }: { steps: ReadStep[] }) {
  const store = useStore();
  if (!steps.length) return null;
  const summary =
    steps.length === 1
      ? describeReadCall(steps[0].call, store, "done")
      : tPlural("ai.step.count", steps.length);
  return (
    <details className="group/steps self-start">
      <summary className="inline-flex list-none items-center gap-1.5 rounded-md border border-line/80 bg-sunken/60 px-2 py-1 text-xs text-ink-2 transition-colors hover:border-line-strong hover:text-ink [&::-webkit-details-marker]:hidden">
        <Icon name="search" size="xs" className="shrink-0 text-ink-3" />
        <span className="truncate">{summary}</span>
        <Icon
          name="chevronRight"
          size="xs"
          className="shrink-0 text-ink-3 transition-transform duration-150 group-open/steps:rotate-90"
        />
      </summary>
      <ul className="mt-1.5 flex flex-col gap-1 rounded-md border border-line/70 bg-sunken/40 px-2.5 py-2 text-xs text-ink-2">
        {steps.map(({ call, result }) => (
          <li key={call.id} className="flex items-center gap-1.5">
            <Icon
              name={result?.isError ? "warning" : "check"}
              size="xs"
              className={cn(
                "shrink-0",
                result?.isError ? "text-amber" : "text-green",
              )}
            />
            <span className="truncate">
              {describeReadCall(call, store, "done")}
            </span>
            {result?.isError && (
              <span className="text-ink-3">({t("ai.step.failed")})</span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Subtle non-shifting copy button in the assistant message footer. */
function CopyAnswerButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);
  const copy = async () => {
    if (!(await copyText(text, t("ai.answerCopied")))) return;
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={t("ai.copyAnswer")}
      title={t("ai.copyAnswer")}
      className={cn(
        "inline-flex size-6 items-center justify-center rounded-xs text-ink-3 transition-opacity duration-150 hover:bg-hover hover:text-ink focus-visible:opacity-100 pointer-coarse:opacity-100",
        copied
          ? "text-green opacity-100"
          : "opacity-0 group-hover/msg:opacity-100",
      )}
    >
      <Icon name={copied ? "check" : "copy"} size="xs" />
    </button>
  );
}

/** Live countdown pill while waiting on a 429 / 5xx retry, or calm status pill otherwise. */
function LiveStatusPill({
  draft,
  labels,
}: {
  draft: Draft;
  labels?: Partial<Record<Activity, () => string>>;
}) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    draft.retryAt
      ? Math.max(0, Math.ceil((draft.retryAt - Date.now()) / 1000))
      : 0,
  );
  useEffect(() => {
    if (!draft.retryAt) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      const next = Math.max(
        0,
        Math.ceil(((draft.retryAt ?? 0) - Date.now()) / 1000),
      );
      setSecondsLeft(next);
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [draft.retryAt]);

  const activity = draft.activity ?? "thinking";
  const retrying = activity === "retrying";
  const label = retrying
    ? secondsLeft > 0
      ? t("ai.retryingIn", { seconds: secondsLeft })
      : t("ai.retrying")
    : draft.detail || (labels?.[activity] ?? activities[activity])();

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 self-start rounded-full border px-2.5 py-1 text-xs",
        retrying
          ? "border-amber/30 bg-amber-soft text-amber"
          : "border-line bg-sunken/70 text-ink-2",
      )}
    >
      <Spinner size={12} />
      <span className="tabular-nums">{label}</span>
    </div>
  );
}

interface AssistantGroup {
  id: string;
  readSteps: ReadStep[];
  parts: { id: string; text: string; calls: ToolCall[]; failed?: string }[];
  turnStart: number;
}

/** Group sequential assistant + tool-result items between user prompts into calm turns. */
function groupTurnItems(items: Item[]) {
  const blocks: (
    | { kind: "user"; item: Extract<Item, { kind: "user" }> }
    | { kind: "assistant"; group: AssistantGroup }
  )[] = [];
  let current: AssistantGroup | null = null;
  let turnStart = 0;

  items.forEach((item, index) => {
    if (item.kind === "user") {
      current = null;
      turnStart = index + 1;
      blocks.push({ kind: "user", item });
      return;
    }
    if (item.kind === "assistant") {
      if (!current) {
        current = {
          id: item.id,
          readSteps: [],
          parts: [],
          turnStart,
        };
        blocks.push({ kind: "assistant", group: current });
      }
      const nextResults = items[index + 1];
      const resultMap = new Map<string, ToolResult>();
      if (nextResults?.kind === "results") {
        for (const r of nextResults.results) resultMap.set(r.callId, r);
      }
      const visibleCalls: ToolCall[] = [];
      for (const c of item.calls) {
        if (isReadTool(c.name)) {
          current.readSteps.push({ call: c, result: resultMap.get(c.id) });
        } else {
          visibleCalls.push(c);
        }
      }
      if (item.text || item.failed || visibleCalls.length) {
        current.parts.push({
          id: item.id,
          text: item.text,
          calls: visibleCalls,
          failed: item.failed,
        });
      }
    }
  });

  return blocks;
}

/** The messages, grouped per turn with collapsible read steps, editorial prose, and live status. */
export function Thread({
  conversation,
  draft,
  status,
  before,
  call,
  labels,
}: {
  conversation: Conversation;
  draft: Draft | null;
  status: string;
  /** Above the messages: notice, offer card, empty state… */
  before?: ReactNode;
  /** How a Tier B tool call shows in the conversation. */
  call: (call: ToolCall) => ReactNode;
  /** What the assistant is doing, when it differs from the usual words. */
  labels?: Partial<Record<Activity, () => string>>;
}) {
  const lang = useUiLang();
  const list = useRef<HTMLDivElement>(null);
  const count = conversation.items.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on new content
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [count, draft?.text, draft?.activity]);

  const blocks = groupTurnItems(conversation.items);

  return (
    <>
      <div
        ref={list}
        aria-busy={draft !== null}
        className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 text-base"
      >
        {before}
        {blocks.map((block, blockIndex) => {
          if (block.kind === "user") {
            return (
              <div
                key={block.item.id}
                className="ml-auto max-w-[85%] rounded-lg rounded-br-xs border border-accent-line/35 bg-accent-soft/75 px-3.5 py-2 leading-relaxed whitespace-pre-line text-ink"
              >
                {block.item.text}
              </div>
            );
          }

          const { group } = block;
          const isStreamingThis =
            draft !== null && blockIndex === blocks.length - 1;
          const { usage, provider, model } = isStreamingThis
            ? {}
            : turnUsage(conversation.items, group.turnStart);
          const cost =
            usage && provider && model
              ? costOf(provider, model, usage)
              : undefined;
          const copyableText = group.parts
            .map((p) => p.text.trim())
            .filter(Boolean)
            .join("\n\n");

          return (
            <div key={group.id} className="group/msg flex flex-col gap-2.5">
              {group.readSteps.length > 0 && (
                <ReadSteps steps={group.readSteps} />
              )}
              {group.parts.map((part) => {
                const cards = part.calls.map((c) => (
                  <Fragment key={c.id}>{call(c)}</Fragment>
                ));
                return (
                  <Fragment key={part.id}>
                    {part.text && <Prose text={part.text} />}
                    {cards}
                    {part.failed && (
                      <p className="flex items-start gap-2 rounded-md border border-red/25 bg-red-soft/60 px-3 py-2 text-sm text-red">
                        <Icon
                          name="warning"
                          size="sm"
                          className="mt-0.5 shrink-0"
                        />
                        <span>{part.failed}</span>
                      </p>
                    )}
                  </Fragment>
                );
              })}
              {!isStreamingThis && provider && model && (
                <div className="flex min-h-6 items-center justify-between gap-2">
                  <p className="text-xs text-ink-3">
                    {modelLabel(provider, model)}
                    {cost !== undefined && ` · ${formatCost(cost, lang)}`}
                  </p>
                  {copyableText && <CopyAnswerButton text={copyableText} />}
                </div>
              )}
            </div>
          );
        })}
        {draft && (
          <div className="flex flex-col gap-2.5">
            {draft.text && <Prose text={draft.text} />}
            <LiveStatusPill draft={draft} labels={labels} />
          </div>
        )}
      </div>
      <p role="status" className="sr-only">
        {status}
      </p>
    </>
  );
}

/** Ready-made requests: tactile cards in the empty state, compact pills in paste mode. */
export function Starters({
  list,
  onPick,
  selected,
  variant = "chips",
}: {
  list: Starter[];
  onPick: (message: string) => void;
  selected?: string;
  variant?: "cards" | "chips";
}) {
  if (variant === "cards") {
    return (
      <div className="flex flex-col gap-1.5">
        {list.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s.message)}
            className="group flex w-full items-center justify-between gap-2.5 rounded-lg border border-line bg-surface px-3 py-2.5 text-left text-sm text-ink shadow-sm transition-colors duration-150 hover:border-line-strong hover:bg-hover"
          >
            <span className="min-w-0 leading-snug">{s.label}</span>
            <Icon
              name="arrowRight"
              size="xs"
              className="shrink-0 text-ink-3 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-accent"
            />
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={
            selected === undefined ? undefined : selected === s.message
          }
          onClick={() => onPick(s.message)}
          className={cn(
            "rounded-full border px-3 py-1 text-left text-sm text-ink transition-colors",
            selected === s.message
              ? "border-accent bg-accent-soft"
              : "border-line bg-surface hover:border-line-strong hover:bg-hover",
          )}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** Compact inline model switcher inside the composer toolbar. */
function ModelSwitcher({ target, busy }: { target: Target; busy: boolean }) {
  const lang = useUiLang();
  const connection = useConnection();
  const connected = providerIds.filter((pid) =>
    Boolean(connection.places[pid]),
  );
  const price = estimate(target);

  return (
    <Popover
      side="top"
      align="start"
      className="scrollbar-thin max-h-72 w-64 overflow-y-auto"
      button={(p) => (
        <button
          type="button"
          disabled={busy}
          aria-label={t("ai.chooseModel")}
          title={
            price
              ? `${providers[target.provider].label}${t("ai.perMessage", { price })}`
              : providers[target.provider].label
          }
          className="inline-flex h-7 max-w-48 items-center gap-1 rounded-sm px-2 text-xs font-medium text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink disabled:opacity-50"
          {...p}
        >
          <span className="truncate">
            {modelLabel(target.provider, target.model)}
          </span>
          <Icon name="chevronDown" size="xs" className="shrink-0 text-ink-3" />
        </button>
      )}
    >
      {(close) => (
        <>
          {connected.map((pid, idx) => (
            <Fragment key={pid}>
              {idx > 0 && <MenuSeparator />}
              <MenuLabel>{providers[pid].label}</MenuLabel>
              {providers[pid].models.map((m) => {
                const active = pid === target.provider && m.id === target.model;
                const cost = typicalCost(pid, m.id, lang);
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setPrefs({
                        provider: pid,
                        models: { ...connection.prefs.models, [pid]: m.id },
                      });
                      close();
                    }}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm transition-colors hover:bg-hover pointer-coarse:py-2",
                      active && "bg-accent-soft/60",
                    )}
                  >
                    <span className="flex h-[1lh] w-3.5 shrink-0 items-center justify-center">
                      {active && (
                        <Icon name="check" size="xs" className="text-accent" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block truncate text-ink",
                          active && "font-medium",
                        )}
                      >
                        {m.label}
                      </span>
                      {m.note && (
                        <span className="block text-xs text-ink-3">
                          {t(m.note)}
                        </span>
                      )}
                    </span>
                    {cost && (
                      <span className="shrink-0 text-xs text-ink-3 tabular-nums">
                        {cost}
                      </span>
                    )}
                  </button>
                );
              })}
            </Fragment>
          ))}
          <MenuSeparator />
          <MenuItem
            icon="settings"
            onSelect={() => {
              close();
              navigate("/settings#assistant");
            }}
          >
            {t("ai.manageModels")}
          </MenuItem>
        </>
      )}
    </Popover>
  );
}

/**
 * Unified composer box: borderless auto-resizing textarea on top, compact
 * toolbar underneath with inline Model Switcher, optional Paste Mode trigger,
 * and an always-visible solid Send / Stop button.
 */
export function Composer({
  target,
  send,
  busy,
  stop,
  disabled,
  hint,
  placeholder,
  onPaste,
}: {
  target: Target;
  /** False when the message couldn't go: it stays in the field. */
  send: (text: string) => boolean;
  busy: boolean;
  stop: () => void;
  disabled: boolean;
  hint?: ReactNode;
  placeholder: string;
  onPaste?: () => void;
}) {
  const [input, setInput] = useState("");
  const submit = () => {
    if (send(input)) setInput("");
  };
  const canSend = Boolean(input.trim()) && !disabled;

  return (
    <form
      className="border-t border-line bg-surface px-3 pt-2.5 pb-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {hint && <p className="mb-2 text-xs text-ink-2">{hint}</p>}
      <div
        className={cn(
          "rounded-lg border transition-colors duration-150",
          disabled
            ? "border-line bg-sunken/70"
            : "border-line bg-surface shadow-sm hover:border-line-strong focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25",
        )}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              submit();
            }
          }}
          rows={1}
          maxLength={4000}
          disabled={disabled}
          aria-label={t("ai.messageToTheAssistant")}
          placeholder={placeholder}
          className="block max-h-40 min-h-10 w-full resize-none border-0 bg-transparent px-3 pt-2.5 pb-1 text-base leading-relaxed text-ink outline-none placeholder:text-ink-3 focus:outline-none focus-visible:outline-none disabled:text-ink-2 field-sizing-content"
        />
        <div className="flex items-center justify-between gap-2 px-1.5 pt-0.5 pb-1.5">
          <div className="flex min-w-0 items-center gap-0.5">
            <ModelSwitcher target={target} busy={busy} />
            {onPaste && (
              <IconButton
                icon="copy"
                size="sm"
                label={t("ai.pasteMode")}
                onClick={onPaste}
                className="rounded-sm"
              />
            )}
          </div>
          <div className="flex shrink-0 items-center">
            {busy ? (
              <button
                type="button"
                onClick={stop}
                aria-label={t("common.stop")}
                title={t("common.stop")}
                className="inline-flex size-7 items-center justify-center rounded-full bg-ink text-bg shadow-sm transition-colors duration-150 hover:bg-ink/85 pointer-coarse:size-8"
              >
                <Icon name="stop" size="xs" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label={t("ai.send")}
                title={t("ai.send")}
                className={cn(
                  "inline-flex size-7 items-center justify-center rounded-full transition-colors duration-150 pointer-coarse:size-8",
                  canSend
                    ? "bg-accent text-accent-ink shadow-sm hover:bg-accent-hover"
                    : "border border-line bg-sunken text-ink-3",
                )}
              >
                <Icon name="arrowUp" size="sm" />
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
