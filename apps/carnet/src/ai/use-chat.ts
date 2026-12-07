/**
 * Conversation lifecycle hook: loads from IndexedDB, syncs across tabs via
 * BroadcastChannel, sends turns with abort-safe state guards, and supports
 * undoable thread restart.
 */
import { useEffect, useRef, useState } from "react";
import { toastError, undoToast } from "~/components/overlays";
import { t, useUiLang } from "~/i18n";
import { onBroadcast } from "~/lib/db";
import { newId, now } from "~/lib/store";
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
} from "./chat";
import { keyOf } from "./connection";
import { type ContextPart, contextBlock } from "./context";
import type { ToolCall } from "./llm";
import type { ToolSpec } from "./prompt";

/** One turn to send: the person's text, the state and what the tools do. */
export interface Turn {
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
export function useChat(
  id: string,
  system: () => string,
  target: Target,
  options?: {
    onRestart?: () => void;
    onRestore?: (before: Conversation) => void;
  },
) {
  const lang = useUiLang();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState("");
  const controller = useRef<AbortController | null>(null);
  const instructions = useRef(system);
  instructions.current = system;
  const hooksRef = useRef(options);
  hooksRef.current = options;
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
    setDraft(null);
    load();
    const stopSync = onBroadcast((msg) => {
      if (msg.type === "chats" && msg.id === id && !busyRef.current) load();
    });
    return () => {
      live = false;
      stopSync();
      controller.current?.abort();
      controller.current = null;
    };
  }, [id, lang]);

  const busy = draft !== null;

  /** Sends a turn; false when it can't go (busy, or no key). */
  const send = (turnReq: Turn) => {
    const key = keyOf(target.provider);
    if (busy || !key) return false;
    const { text: context, sent: nextSent } = contextBlock(
      turnReq.parts,
      turnReq.conversation.sent,
    );
    const abort = new AbortController();
    controller.current = abort;
    const isCurrent = () => controller.current === abort;
    setStatus("");
    setDraft({ text: "", activity: "thinking" });
    void runTurn({
      conversation: turnReq.conversation,
      nextSent,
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
      onDraft: (next) => {
        if (isCurrent()) setDraft(next);
      },
      onChange: (next) => {
        if (isCurrent()) setConversation(next);
      },
      handle: turnReq.handle,
    })
      .catch(toastError)
      .finally(() => {
        if (!isCurrent()) return;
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
    hooksRef.current?.onRestart?.();
    undoToast(t("ai.newConversation"), () => {
      setConversation(before);
      void saveConversation(before);
      hooksRef.current?.onRestore?.(before);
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
