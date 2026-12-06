/**
 * The unified assistant's frame: header, optional thread switcher, first-use
 * privacy notice, connection prompt, thread renderer, composer, and the
 * `useChat` hook with cross-tab synchronization.
 */
import { cn } from "@carnet/core/cn";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "~/components/icons";
import {
  MenuItem,
  MenuSeparator,
  Popover,
  toastError,
  undoToast,
} from "~/components/overlays";
import {
  Button,
  ButtonLink,
  IconButton,
  Spinner,
  Textarea,
} from "~/components/ui";
import { t, uiLang, useUiLang } from "~/i18n";
import { onBroadcast } from "~/lib/db";
import { newId, now } from "~/lib/store";
import { navigate } from "~/router";
import { activities, Prose } from "./answer";
import {
  type Conversation,
  type Draft,
  deleteConversation,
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
import type { Activity, ToolCall } from "./llm";
import type { Starter, ToolSpec } from "./prompt";
import {
  costOf,
  formatCost,
  modelLabel,
  providers,
  typicalCost,
} from "./providers";

/** Items a conversation adds to the header's menu. */
export type MenuItems = (close: () => void) => ReactNode;
export type Head = (items?: MenuItems, subheader?: ReactNode) => ReactNode;

const estimate = (target: Target) =>
  typicalCost(target.provider, target.model, uiLang());

export function Notice({ target }: { target: Target }) {
  const name = providers[target.provider].label;
  const price = estimate(target);
  return (
    <div className="rounded-lg border border-line bg-sunken/60 p-3 text-sm">
      <p className="font-medium text-ink">{t("ai.beforeYouStart")}</p>
      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-2">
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
        className="mt-3"
        onClick={() => setPrefs({ noticeSeen: true })}
      >
        {t("ai.gotIt")}
      </Button>
    </div>
  );
}

function Connect({ onPaste }: { onPaste: () => void }) {
  return (
    <div className="flex flex-col gap-3 p-4">
      <p className="text-ink-2">{t("ai.connectAnAiToTalk")}</p>
      <Button
        variant="primary"
        onClick={() =>
          void startOpenRouter("saved", location.pathname).catch(toastError)
        }
      >
        {t("ai.signInWithOpenrouter")}
      </Button>
      <p className="text-sm text-ink-3">{t("ai.oneAccountForClaudeGpt")}</p>
      <ButtonLink href="/settings#assistant">
        {t("ai.useAnAnthropicOpenaiOr")}
      </ButtonLink>
      <Button variant="ghost" icon="copy" onClick={onPaste}>
        {t("ai.noConnectionCopyAndPaste")}
      </Button>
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
  chat: (target: Target, head: Head) => ReactNode;
  paste: (onBack: (() => void) | null) => ReactNode;
}) {
  useUiLang();
  const connection = useConnection();
  const [pasting, setPasting] = useState(false);
  const active = connection.active;
  // The key is read when a request leaves, never kept in the page's state.
  const target: Target | null = active ? { ...active, key: "" } : null;

  const head: Head = (items, subheader) => (
    <div className="border-b border-line">
      <header className="flex items-center gap-2 py-2 pr-2 pl-4">
        <Icon name="sparkles" className="text-accent" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{t("nav.assistant")}</h2>
          <p className="truncate text-xs text-ink-3">
            {pasting
              ? t("ai.copyAndPasteWithAnother")
              : active
                ? `${modelLabel(active.provider, active.model)} · ${providers[active.provider].label}`
                : t("ai.notConnectedYet")}
          </p>
        </div>
        <Popover
          align="end"
          button={(p) => (
            <IconButton
              icon="more"
              label={t("ai.assistantOptions")}
              {...p}
            />
          )}
        >
          {(close) => (
            <>
              {items?.(close)}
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
          label={t("ai.closeTheAssistant")}
          onClick={onClose}
        />
      </header>
      {subheader && <div className="px-4 pb-2.5">{subheader}</div>}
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
        chat(target, head)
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

  /** "Nouvelle conversation", in the header's menu. */
  const menu: MenuItems = (close) => (
    <MenuItem
      icon="chat"
      disabled={busy || !conversation?.items.length}
      onSelect={() => {
        close();
        restart();
      }}
    >
      {t("ai.newConversation")}
    </MenuItem>
  );

  return {
    conversation,
    setConversation,
    draft,
    busy,
    status,
    send,
    stop: () => controller.current?.abort(),
    menu,
  };
}

/** The messages, each turn's cost under its last answer, and the answer coming in. */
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
  /** Above the messages: the notice, the starters… */
  before?: ReactNode;
  /** How a tool call shows in the conversation. */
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
  }, [count, draft?.text]);

  const rendered: ReactNode[] = [];
  let turnStart = 0;
  conversation.items.forEach((item, index) => {
    if (item.kind === "user") {
      turnStart = index + 1;
      rendered.push(
        <div
          key={item.id}
          className="ml-8 self-end rounded-lg rounded-br-sm bg-accent-soft px-3 py-2 whitespace-pre-line text-ink"
        >
          {item.text}
        </div>,
      );
      return;
    }
    if (item.kind !== "assistant") return;
    const next = conversation.items
      .slice(index + 1)
      .find((i) => i.kind !== "results");
    const last = !next || next.kind === "user";
    const { usage, provider, model } = last
      ? turnUsage(conversation.items, turnStart)
      : {};
    const cost =
      usage && provider && model ? costOf(provider, model, usage) : undefined;
    const cards = item.calls.map((c) => (
      <Fragment key={c.id}>{call(c)}</Fragment>
    ));
    const hasContent = Boolean(item.text || item.failed || cards.some(Boolean));
    if (!hasContent && !last) return;
    rendered.push(
      <div key={item.id} className="flex flex-col gap-2">
        {item.text && <Prose text={item.text} />}
        {cards}
        {item.failed && (
          <p className="flex items-start gap-1.5 text-sm text-red">
            <Icon name="warning" size="sm" className="mt-0.5 shrink-0" />
            {item.failed}
          </p>
        )}
        {last && provider && model && (
          <p className="text-xs text-ink-3">
            {modelLabel(provider, model)}
            {cost !== undefined && ` · ${formatCost(cost, lang)}`}
          </p>
        )}
      </div>,
    );
  });

  const activity = draft?.activity ?? "thinking";
  return (
    <>
      <div
        ref={list}
        aria-busy={draft !== null}
        className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 text-base"
      >
        {before}
        {rendered}
        {draft && (
          <div className="flex flex-col gap-2">
            {draft.text && <Prose text={draft.text} />}
            <p className="flex items-center gap-2 text-sm text-ink-3">
              <Spinner size={13} />
              {(labels?.[activity] ?? activities[activity])()}
            </p>
          </div>
        )}
      </div>
      <p role="status" className="sr-only">
        {status}
      </p>
    </>
  );
}

/** Ready-made requests; `selected` marks the one chosen (copy and paste). */
export function Starters({
  list,
  onPick,
  selected,
}: {
  list: Starter[];
  onPick: (message: string) => void;
  selected?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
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

/** The field to write in, Send or Stop, and what a message costs. */
export function Composer({
  target,
  send,
  busy,
  stop,
  disabled,
  hint,
  placeholder,
}: {
  target: Target;
  /** False when the message couldn't go: it stays in the field. */
  send: (text: string) => boolean;
  busy: boolean;
  stop: () => void;
  disabled: boolean;
  hint?: ReactNode;
  placeholder: string;
}) {
  const [input, setInput] = useState("");
  const submit = () => {
    if (send(input)) setInput("");
  };
  const price = estimate(target);
  return (
    <form
      className="border-t border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {hint && <p className="mb-2 text-sm text-ink-3">{hint}</p>}
      <div className="flex items-end gap-2">
        <Textarea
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
          maxLength={4000}
          disabled={disabled}
          aria-label={t("ai.messageToTheAssistant")}
          placeholder={placeholder}
          className="max-h-40 min-h-10 flex-1"
        />
        {busy ? (
          <IconButton icon="x" label={t("common.stop")} onClick={stop} />
        ) : (
          <IconButton
            icon="arrowUp"
            type="submit"
            label={t("ai.send")}
            disabled={!input.trim() || disabled}
            className="bg-accent text-accent-ink hover:bg-accent-hover hover:text-accent-ink"
          />
        )}
      </div>
      <p className="mt-1.5 text-xs text-ink-3">
        {modelLabel(target.provider, target.model)} ·{" "}
        {providers[target.provider].label}
        {price && t("ai.perMessage", { price })}
      </p>
    </form>
  );
}
