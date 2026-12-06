/**
 * The conversation about a document, with a connected AI: the changes it
 * proposes go on the page, to accept or refuse one by one, and the next
 * message tells it what became of them.
 */
import { useEffect, useRef } from "react";
import { t, uiLang } from "~/i18n";
import { getStore } from "~/lib/store";
import { BatchCard, proposeBatch } from "./answer";
import {
  type Conversation,
  type Decision,
  type Handled,
  saveConversation,
  type Target,
} from "./chat";
import { useConnection } from "./connection";
import { contextParts } from "./context";
import {
  Composer,
  type Head,
  Loading,
  Notice,
  Starters,
  Thread,
  useChat,
} from "./frame";
import type { ToolCall } from "./llm";
import { OfferCard } from "./offer-card";
import type { AssistantProps } from "./panel";
import { proposeEdits, starters, systemPrompt } from "./prompt";

const verdicts: Record<Decision | "none", string> = {
  accepted: "Accepted",
  refused: "Refused",
  stale: "Could not be applied (the document had changed)",
  none: "Not decided (dropped)",
};

export function Chat({
  props,
  target,
  head,
}: {
  props: AssistantProps;
  target: Target;
  head: Head;
}) {
  const connection = useConnection();
  const chat = useChat(
    props.doc.id,
    () => systemPrompt(props.doc.kind, uiLang()),
    target,
  );
  const { conversation, setConversation } = chat;
  const latest = useRef(props);
  latest.current = props;
  const pending = useRef(props.proposals);
  pending.current = props.proposals;

  // Decisions made on the page are kept with the conversation.
  useEffect(() => {
    if (!conversation) return;
    let changed = false;
    const batches: Conversation["batches"] = {};
    for (const [id, batch] of Object.entries(conversation.batches)) {
      const decisions = { ...batch.decisions };
      for (const p of batch.proposals) {
        const decision = props.decisions[p.id];
        if (decision && decisions[p.id] !== decision) {
          decisions[p.id] = decision;
          changed = true;
        }
      }
      batches[id] = { ...batch, decisions };
    }
    if (!changed) return;
    const next = { ...conversation, batches };
    setConversation(next);
    void saveConversation(next);
  }, [props.decisions, conversation, setConversation]);

  const reviewing = props.proposals.length > 0;
  const noticed = connection.prefs.noticeSeen;

  const handle = (call: ToolCall): Handled => {
    const { doc, application } = latest.current;
    const edits = (call.input as { edits?: unknown } | null)?.edits;
    if (call.name !== "propose_edits")
      return {
        result: {
          callId: call.id,
          name: call.name,
          isError: true,
          content: `Unknown tool ${call.name}.`,
        },
        retry: true,
      };
    if (!Array.isArray(edits))
      return {
        result: {
          callId: call.id,
          name: call.name,
          isError: true,
          content: JSON.stringify({
            INVALID_JSON:
              typeof call.input === "string"
                ? call.input.slice(0, 2000)
                : 'Expected {"edits": [...]}',
          }),
        },
        retry: true,
      };
    const { proposals, errors } = proposeBatch(
      doc,
      pending.current,
      edits,
      application,
      call.id,
    );
    if (proposals.length) {
      pending.current = [...pending.current, ...proposals];
      latest.current.onProposals(pending.current);
    }
    const shown = proposals
      .map(
        (p, i) =>
          `#${i + 1} ${p.edit.op}${"key" in p.edit ? ` ${p.edit.key}` : ""}`,
      )
      .join("; ");
    const content = [
      proposals.length
        ? `Shown to the person for review: ${proposals.length} change(s) (${shown}). Their next message will tell you what they decided.`
        : "Nothing was shown to the person.",
      errors.length
        ? `Not usable: ${errors.join(" | ")}. Correct them in a new propose_edits call if they matter.`
        : "",
      edits.length > 15 ? "Only the first 15 changes were used." : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      result: {
        callId: call.id,
        name: call.name,
        content,
        isError: proposals.length === 0,
      },
      batch: { proposals, errors, decisions: {} },
      retry: errors.length > 0,
    };
  };

  const send = (message: string) => {
    const text = message.trim();
    if (!conversation || reviewing || !noticed || !text) return false;
    const { doc, application, pagination, decisions } = latest.current;
    const profile = doc.frozen?.profile ?? getStore().profile;
    const parts = contextParts(doc, profile, application, pagination);
    const batches = { ...conversation.batches };
    const told: string[] = [];
    for (const [id, batch] of Object.entries(batches)) {
      if (batch.reported || !batch.proposals.length) continue;
      for (const p of batch.proposals) {
        const decision = decisions[p.id] ?? batch.decisions[p.id] ?? "none";
        told.push(
          `- ${verdicts[decision]}: ${p.label} (${p.edit.op}${"key" in p.edit ? ` ${p.edit.key}` : ""})`,
        );
      }
      batches[id] = { ...batch, reported: true };
    }
    if (told.length)
      parts.push({
        name: "decisions",
        heading: "The person's decisions on your last proposals",
        value: told.join("\n"),
        always: true,
      });
    let proposed = 0;
    return chat.send({
      text,
      conversation: { ...conversation, batches },
      parts,
      tools: [proposeEdits],
      handle: (call) => {
        const handled = handle(call);
        proposed += handled.batch?.proposals.length ?? 0;
        return handled;
      },
      done: () =>
        proposed
          ? t(
              `${proposed} modification${proposed > 1 ? "s" : ""} proposée${proposed > 1 ? "s" : ""}, en bleu sur la page.`,
              `${proposed} proposed change${proposed > 1 ? "s" : ""}, in blue on the page.`,
            )
          : t("L'assistant a répondu.", "The assistant answered."),
    });
  };

  const header = head(chat.menu);
  if (!conversation)
    return (
      <>
        {header}
        <Loading />
      </>
    );

  return (
    <>
      {header}
      <Thread
        conversation={conversation}
        draft={chat.draft}
        status={chat.status}
        call={(call) => {
          const batch = conversation.batches[call.id];
          return batch ? <BatchCard batch={batch} props={props} /> : null;
        }}
        before={
          <>
            {!noticed && <Notice target={target} />}
            {props.application && (
              <OfferCard application={props.application} target={target} />
            )}
            {!conversation.items.length && noticed && (
              <div className="flex flex-col gap-2">
                <p className="text-ink-2">
                  {t(
                    `Que voulez-vous faire de ${props.doc.kind === "cv" ? "ce CV" : "cette lettre"} ? L'assistant propose des modifications que vous acceptez ou refusez une à une.`,
                    `What would you like to do with this ${props.doc.kind === "cv" ? "CV" : "letter"}? The assistant proposes changes you accept or refuse one by one.`,
                  )}
                </p>
                <Starters
                  list={starters(
                    props.doc,
                    props.application,
                    props.pagination,
                  )}
                  onPick={send}
                />
              </div>
            )}
          </>
        }
      />
      <Composer
        target={target}
        send={send}
        busy={chat.busy}
        stop={chat.stop}
        disabled={reviewing || !noticed}
        hint={
          reviewing &&
          t(
            "Acceptez ou refusez d'abord les modifications proposées (en bleu sur la page).",
            "First accept or refuse the proposed changes (in blue on the page).",
          )
        }
        placeholder={t(
          "Demandez une modification, posez une question…",
          "Ask for a change, ask a question…",
        )}
      />
    </>
  );
}
