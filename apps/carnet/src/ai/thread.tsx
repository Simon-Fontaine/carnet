/**
 * Assistant conversation thread: groups multi-round assistant turns, renders
 * collapsible Tier A read-tool steps, editorial prose, Tier B review cards,
 * live retry countdown pills, copy button, and failed-turn retry.
 */
import { cn } from "@carnet/core/cn";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "~/components/icons";
import { copyText } from "~/components/overlays";
import { Button, Spinner } from "~/components/ui";
import { t, tPlural, useUiLang } from "~/i18n";
import { useStore } from "~/lib/store";
import { activities, Prose } from "./answer";
import styles from "./assistant.module.css";
import {
  type Conversation,
  type Draft,
  describeReadCall,
  turnUsage,
} from "./chat";
import type { Activity, Item, ToolCall, ToolResult } from "./llm";
import { costOf, formatCost, modelLabel } from "./providers";
import { isReadTool } from "./tools";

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
    <details className={styles.readSteps}>
      <summary className={styles.readStepsSummary}>
        <Icon name="search" size="xs" className={styles.mutedIcon} />
        <span className={styles.truncate}>{summary}</span>
        <Icon
          name="chevronRight"
          size="xs"
          className={styles.readStepsChevron}
        />
      </summary>
      <ul className={styles.readStepsList}>
        {steps.map(({ call, result }) => (
          <li key={call.id} className={styles.readStepRow}>
            <Icon
              name={result?.isError ? "warning" : "check"}
              size="xs"
              className={result?.isError ? styles.stepErr : styles.stepOk}
            />
            <span className={styles.truncate}>
              {describeReadCall(call, store, "done")}
            </span>
            {result?.isError && (
              <span className={styles.stepFailedNote}>
                ({t("ai.step.failed")})
              </span>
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
      className={cn(styles.copyAnswerBtn, copied && styles.copyAnswerCopied)}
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
    <div className={cn(styles.statusPill, retrying && styles.statusPillRetry)}>
      <Spinner size={12} />
      <span className={styles.tabular}>{label}</span>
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
  onRetry,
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
  /** Retry the trailing failed turn when idle. */
  onRetry?: () => void;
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
      <div ref={list} aria-busy={draft !== null} className={styles.thread}>
        {before}
        {blocks.map((block, blockIndex) => {
          if (block.kind === "user") {
            return (
              <div key={block.item.id} className={styles.userBubble}>
                {block.item.text}
              </div>
            );
          }

          const { group } = block;
          const isLastBlock = blockIndex === blocks.length - 1;
          const isStreamingThis = draft !== null && isLastBlock;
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
            <div key={group.id} className={styles.turnGroup}>
              {group.readSteps.length > 0 && (
                <ReadSteps steps={group.readSteps} />
              )}
              {group.parts.map((part, partIndex) => {
                const isLastPart =
                  isLastBlock && partIndex === group.parts.length - 1;
                const cards = part.calls.map((c) => (
                  <Fragment key={c.id}>{call(c)}</Fragment>
                ));
                return (
                  <Fragment key={part.id}>
                    {part.text && <Prose text={part.text} />}
                    {cards}
                    {part.failed && (
                      <div role="alert" className={styles.failedAlert}>
                        <p className={styles.failedText}>
                          <Icon
                            name="warning"
                            size="sm"
                            className={styles.failedIcon}
                          />
                          <span>{part.failed}</span>
                        </p>
                        {isLastPart && !draft && onRetry && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon="undo"
                            onClick={onRetry}
                          >
                            {t("ai.retry")}
                          </Button>
                        )}
                      </div>
                    )}
                  </Fragment>
                );
              })}
              {!isStreamingThis && provider && model && (
                <div className={styles.turnFooter}>
                  <p className={styles.turnMeta}>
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
          <div className={styles.turnGroup}>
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
