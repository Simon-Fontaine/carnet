/**
 * The unified Carnet AI assistant: one coherent, context-aware agent across
 * every page and the document editor.
 *
 * - On workspace pages: uses the shared `@carnet` conversation thread and
 *   automatically adapts context & starters to the current page.
 * - Inside the document editor: defaults to this document's own thread
 *   (`doc.id`) with a 1-click header switcher to `"Job search"` (`@carnet`),
 *   keeping full agent tools available in both scopes and live blue-diff
 *   canvas proposals when editing the open document.
 */
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "~/components/icons";
import { toastError, undoToast } from "~/components/overlays";
import { Segmented } from "~/components/ui";
import { t, tPlural, uiLang } from "~/i18n";
import { saveDoc } from "~/lib/actions";
import { takeAsk, useAssistant } from "~/lib/assistant";
import { OVERVIEW } from "~/lib/db";
import type { Pagination } from "~/lib/paginate";
import { getStore, useStore } from "~/lib/store";
import type { Application, Doc } from "~/lib/types";
import { usePathname } from "~/router";
import {
  ActionBatchCard,
  CreateDocCard,
  DraftCard,
  ProfileBatchCard,
} from "./action-card";
import { BatchCard, proposeBatch } from "./answer";
import {
  type BatchRecord,
  type Conversation,
  type Decision,
  type Handled,
  saveConversation,
  type Target,
} from "./chat";
import { useConnection } from "./connection";
import { type ContextPart, workspaceParts } from "./context";
import { accept as acceptDocEdit, type Proposal } from "./edits";
import {
  AssistantFrame,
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
import { PasteMode } from "./paste-mode";
import { agentPrompt, readMessage, unifiedStarters } from "./prompt";
import { providers } from "./providers";
import {
  unifiedToolSpecs,
  validateActionBatch,
  validateCreateDoc,
  validateProfileBatch,
} from "./tools";

export interface EditorBridge {
  doc: Doc;
  application: Application | null;
  pagination: Pagination;
  proposals: Proposal[];
  decisions: Record<string, Decision>;
  onProposals: (proposals: Proposal[]) => void;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
}

export interface AssistantProps {
  editor?: EditorBridge;
  onClose: () => void;
}

const URL_RE = /https?:\/\/\S+/i;

/** Summarize any newly decided proposals so the assistant knows what the person accepted/refused. */
function unreportedDecisions(conversation: Conversation) {
  const lines: string[] = [];
  const next: Conversation = {
    ...conversation,
    batches: { ...conversation.batches },
    actionBatches: { ...(conversation.actionBatches ?? {}) },
    profileBatches: { ...(conversation.profileBatches ?? {}) },
    docProposals: { ...(conversation.docProposals ?? {}) },
  };

  for (const [id, batch] of Object.entries(next.batches)) {
    if (batch.reported || !Object.keys(batch.decisions).length) continue;
    const list = (d: Decision) =>
      batch.proposals
        .filter((p) => batch.decisions[p.id] === d)
        .map((p) => p.label);
    const acc = list("accepted");
    const ref = list("refused");
    if (acc.length) lines.push(`Accepted: ${acc.join("; ")}.`);
    if (ref.length) lines.push(`Refused: ${ref.join("; ")}.`);
    next.batches[id] = { ...batch, reported: true };
  }

  for (const [id, batch] of Object.entries(next.actionBatches ?? {})) {
    if (batch.reported || !Object.keys(batch.decisions).length) continue;
    const list = (d: Decision) =>
      batch.proposals
        .filter((p) => batch.decisions[p.id] === d)
        .map((p) => p.label);
    const acc = list("accepted");
    const ref = list("refused");
    if (acc.length) lines.push(`Accepted actions: ${acc.join("; ")}.`);
    if (ref.length) lines.push(`Refused actions: ${ref.join("; ")}.`);
    if (next.actionBatches)
      next.actionBatches[id] = { ...batch, reported: true };
  }

  for (const [id, batch] of Object.entries(next.profileBatches ?? {})) {
    if (batch.reported || !Object.keys(batch.decisions).length) continue;
    const list = (d: Decision) =>
      batch.proposals
        .filter((p) => batch.decisions[p.id] === d)
        .map((p) => p.label);
    const acc = list("accepted");
    const ref = list("refused");
    if (acc.length) lines.push(`Accepted profile updates: ${acc.join("; ")}.`);
    if (ref.length) lines.push(`Refused profile updates: ${ref.join("; ")}.`);
    if (next.profileBatches)
      next.profileBatches[id] = { ...batch, reported: true };
  }

  for (const [id, rec] of Object.entries(next.docProposals ?? {})) {
    if (rec.reported || !rec.decision) continue;
    lines.push(
      rec.decision === "accepted"
        ? `Created document: "${rec.proposal.spec.title}" [${rec.createdDocId ?? ""}].`
        : `Refused creating document: "${rec.proposal.spec.title}".`,
    );
    if (next.docProposals) next.docProposals[id] = { ...rec, reported: true };
  }

  return { report: lines.join("\n"), conversation: next };
}

function UnifiedChat({
  editor,
  scope,
  setScope,
  target,
  head,
  onPaste,
}: {
  editor?: EditorBridge;
  scope: "doc" | "workspace";
  setScope: (next: "doc" | "workspace") => void;
  target: Target;
  head: Head;
  onPaste: () => void;
}) {
  const store = useStore();
  const pathname = usePathname();
  const connection = useConnection();
  const { ask } = useAssistant();
  const threadId = editor && scope === "doc" ? editor.doc.id : OVERVIEW;
  const editorKind = editor && scope === "doc" ? editor.doc.kind : undefined;
  const chat = useChat(
    threadId,
    () => agentPrompt(uiLang(), "api", editorKind),
    target,
  );
  const { conversation, setConversation } = chat;
  const noticed = connection.prefs.noticeSeen;
  const pendingRef = useRef<Proposal[]>(editor?.proposals ?? []);
  pendingRef.current = editor?.proposals ?? [];

  // Sync live editor proposal decisions into the active document conversation.
  const editorDecisions = editor?.decisions;
  const liveDocId = editor?.doc.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: syncs editor decisions into saved batches
  useEffect(() => {
    if (!conversation || !editorDecisions || !liveDocId) return;
    let changed = false;
    const batches: Record<string, BatchRecord> = {};
    for (const [id, batch] of Object.entries(conversation.batches)) {
      if (batch.documentId && batch.documentId !== liveDocId) {
        batches[id] = batch;
        continue;
      }
      const decisions = { ...batch.decisions };
      for (const p of batch.proposals) {
        const d = editorDecisions[p.id];
        if (d && decisions[p.id] !== d) {
          decisions[p.id] = d;
          changed = true;
        }
      }
      batches[id] = { ...batch, decisions };
    }
    if (!changed) return;
    const next = { ...conversation, batches };
    setConversation(next);
    void saveConversation(next);
  }, [editorDecisions, liveDocId]);

  const mutateConversation = (recipe: (c: Conversation) => Conversation) => {
    setConversation((prev) => {
      if (!prev) return prev;
      const next = recipe(prev);
      void saveConversation(next);
      return next;
    });
  };

  /** Apply one external-doc proposal directly to its draft document (with Undo). */
  const acceptExternalDocEdit = (callId: string, proposalId: string) => {
    if (!conversation) return;
    const batch = conversation.batches[callId];
    const proposal = batch?.proposals.find((p) => p.id === proposalId);
    const targetDocId = batch?.documentId;
    if (!batch || !proposal || !targetDocId) return;
    const currentStore = getStore();
    const doc = currentStore.documents.find((d) => d.id === targetDocId);
    if (!doc || doc.sentAt) {
      mutateConversation((c) => ({
        ...c,
        batches: {
          ...c.batches,
          [callId]: {
            ...c.batches[callId],
            decisions: {
              ...c.batches[callId].decisions,
              [proposalId]: "stale",
            },
          },
        },
      }));
      return;
    }
    const before = structuredClone(doc);
    const nextDoc = acceptDocEdit(doc, proposal, {
      profile: currentStore.profile,
      settings: currentStore.settings,
    });
    if (!nextDoc) {
      mutateConversation((c) => ({
        ...c,
        batches: {
          ...c.batches,
          [callId]: {
            ...c.batches[callId],
            decisions: {
              ...c.batches[callId].decisions,
              [proposalId]: "stale",
            },
          },
        },
      }));
      return;
    }
    try {
      saveDoc(nextDoc);
      mutateConversation((c) => ({
        ...c,
        batches: {
          ...c.batches,
          [callId]: {
            ...c.batches[callId],
            decisions: {
              ...c.batches[callId].decisions,
              [proposalId]: "accepted",
            },
          },
        },
      }));
      undoToast(proposal.label, () => {
        saveDoc(before);
        mutateConversation((c) => ({
          ...c,
          batches: {
            ...c.batches,
            [callId]: {
              ...c.batches[callId],
              decisions: {
                ...c.batches[callId].decisions,
                [proposalId]: "refused",
              },
            },
          },
        }));
      });
    } catch (error) {
      toastError(error);
    }
  };

  const refuseExternalDocEdit = (callId: string, proposalId: string) => {
    mutateConversation((c) => ({
      ...c,
      batches: {
        ...c.batches,
        [callId]: {
          ...c.batches[callId],
          decisions: {
            ...c.batches[callId].decisions,
            [proposalId]: "refused",
          },
        },
      },
    }));
  };

  const handle = (call: ToolCall, currentPrompt = ""): Handled => {
    const currentStore = getStore();
    if (call.name === "propose_edits") {
      const obj =
        call.input && typeof call.input === "object"
          ? (call.input as { documentId?: unknown; edits?: unknown })
          : null;
      const rawEdits = Array.isArray(obj?.edits) ? obj.edits : null;
      if (!rawEdits) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              'Nothing shown: expected {"edits": [ ... ]} with valid operations.',
          },
          retry: true,
        };
      }
      const requestedId =
        typeof obj?.documentId === "string" && obj.documentId.trim()
          ? obj.documentId.trim()
          : undefined;
      const targetsOpenEditor =
        Boolean(editor) && (!requestedId || requestedId === editor?.doc.id);
      const targetDoc = targetsOpenEditor
        ? editor?.doc
        : requestedId
          ? currentStore.documents.find((d) => d.id === requestedId)
          : undefined;
      if (!targetDoc) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              "No target document found. Pass documentId of a draft document from the Documents index, or call create_document first.",
          },
          retry: true,
        };
      }
      if (targetDoc.sentAt) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `Document "${targetDoc.title}" was already sent and is read-only. Propose creating a new draft with create_document instead.`,
          },
          retry: true,
        };
      }
      const app = targetDoc.applicationId
        ? (currentStore.applications.find(
            (a) => a.id === targetDoc.applicationId,
          ) ?? null)
        : null;
      const pending = targetsOpenEditor ? pendingRef.current : [];
      const { proposals, errors } = proposeBatch(
        targetDoc,
        pending,
        rawEdits,
        app,
        call.id,
      );
      if (!proposals.length) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `No edit could be applied:\n${errors.join("\n")}\nUse only keys from the document state.`,
          },
          retry: true,
        };
      }
      if (targetsOpenEditor && editor) {
        const nextPending = [...pendingRef.current, ...proposals];
        pendingRef.current = nextPending;
        editor.onProposals(nextPending);
      }
      const note = errors.length ? ` Skipped: ${errors.join(" ")}` : "";
      return {
        result: {
          callId: call.id,
          name: call.name,
          content: targetsOpenEditor
            ? `Shown ${proposals.length} proposed changes on the page, waiting for the person's decision.${note}`
            : `Shown ${proposals.length} proposed changes for "${targetDoc.title}" in a review card, waiting for the person's decision.${note}`,
        },
        batch: {
          documentId: targetsOpenEditor ? undefined : targetDoc.id,
          proposals,
          errors,
          decisions: {},
        },
        retry: false,
      };
    }

    if (call.name === "propose_actions") {
      const { proposals, errors } = validateActionBatch(
        call.input,
        currentStore,
        call.id,
      );
      if (!proposals.length) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `No action could be proposed:\n${errors.join("\n")}`,
          },
          retry: true,
        };
      }
      const note = errors.length ? ` Skipped: ${errors.join(" ")}` : "";
      return {
        result: {
          callId: call.id,
          name: call.name,
          content: `Shown ${proposals.length} proposed actions in a review card, waiting for the person's decision.${note}`,
        },
        actionBatch: { proposals, errors, decisions: {} },
        retry: false,
      };
    }

    if (call.name === "propose_profile_edits") {
      const said = [
        ...(conversation?.items ?? [])
          .filter((i) => i.kind === "user")
          .map((i) => i.text),
        currentPrompt,
      ]
        .filter(Boolean)
        .join("\n");
      const { proposals, errors } = validateProfileBatch(
        call.input,
        currentStore,
        said,
        call.id,
      );
      if (!proposals.length) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `No profile edit could be proposed:\n${errors.join("\n")}`,
          },
          retry: true,
        };
      }
      const note = errors.length ? ` Skipped: ${errors.join(" ")}` : "";
      return {
        result: {
          callId: call.id,
          name: call.name,
          content: `Shown ${proposals.length} proposed profile updates in a review card, waiting for the person's decision.${note}`,
        },
        profileBatch: { proposals, errors, decisions: {} },
        retry: false,
      };
    }

    if (call.name === "create_document") {
      const { proposal, error } = validateCreateDoc(
        call.input,
        currentStore,
        call.id,
      );
      if (!proposal) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: error ?? "Invalid create_document arguments.",
          },
          retry: true,
        };
      }
      return {
        result: {
          callId: call.id,
          name: call.name,
          content: `Shown proposal to create ${proposal.spec.kind} "${proposal.spec.title}" in a review card, waiting for the person's decision.`,
        },
        docProposal: { proposal },
        retry: false,
      };
    }

    if (call.name === "draft_message") {
      const draft = readMessage(call.input);
      if (!draft) {
        return {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              'Nothing shown: expected {"application": "", "subject": "", "body": "…"} with a body.',
          },
          retry: true,
        };
      }
      return {
        result: {
          callId: call.id,
          name: call.name,
          content:
            "Shown to the person in a card, to copy, open in their e-mail app, or log as a follow-up.",
        },
        retry: false,
      };
    }

    return {
      result: {
        callId: call.id,
        name: call.name,
        isError: true,
        content: `Unknown tool ${call.name}.`,
      },
      retry: true,
    };
  };

  const send = (message: string) => {
    const text = message.trim();
    if (!conversation || !noticed || !text) return false;
    if (editor && scope === "doc" && editor.proposals.length > 0) return false;

    const { report, conversation: updated } = unreportedDecisions(conversation);
    const editorCtx =
      editor && scope === "doc"
        ? {
            doc: editor.doc,
            application: editor.application,
            pagination: editor.pagination,
          }
        : undefined;
    const parts: ContextPart[] = [
      ...workspaceParts(getStore(), pathname, editorCtx),
      ...(report
        ? [
            {
              name: "decisions",
              heading: "Decisions since your last message",
              value: report,
              always: true,
            },
          ]
        : []),
    ];

    let proposedDoc = 0;
    let proposedCards = 0;
    let drafted = 0;

    return chat.send({
      text,
      conversation: updated,
      parts,
      tools: unifiedToolSpecs,
      readUrls: providers[target.provider].readsUrls && URL_RE.test(text),
      handle: (call) => {
        const handled = handle(call, text);
        if (handled.batch && !handled.batch.documentId)
          proposedDoc += handled.batch.proposals.length;
        else if (
          handled.batch ||
          handled.actionBatch ||
          handled.profileBatch ||
          handled.docProposal
        )
          proposedCards++;
        else if (call.name === "draft_message" && !handled.result.isError)
          drafted++;
        return handled;
      },
      done: () =>
        proposedDoc
          ? tPlural("ai.proposedOnPage", proposedDoc)
          : drafted
            ? t("ai.messageDraftedReadyToCopy")
            : proposedCards
              ? t("ai.proposalsReadyToReview")
              : t("ai.theAssistantAnswered"),
    });
  };

  // A request handed over by a page (e.g. Today's "Draft a follow-up") runs once ready.
  const ready = Boolean(conversation) && noticed && !chat.busy;
  // biome-ignore lint/correctness/useExhaustiveDependencies: sends a handed-over request once when ready
  useEffect(() => {
    if (!ask || !ready) return;
    const text = takeAsk();
    if (text) send(text);
  }, [ask, ready]);

  const switcher = editor ? (
    <Segmented
      value={scope}
      onChange={setScope}
      label={t("ai.thread.scopeLabel")}
      size="sm"
      fullWidth
      options={[
        { value: "doc", label: t("ai.thread.thisDocument") },
        { value: "workspace", label: t("ai.thread.jobSearch") },
      ]}
    />
  ) : undefined;

  const header = head({
    onNew: chat.restart,
    canNew: chat.canRestart,
    subheader: switcher,
  });
  if (!conversation)
    return (
      <>
        {header}
        <Loading />
      </>
    );

  const editorCtx =
    editor && scope === "doc"
      ? {
          doc: editor.doc,
          application: editor.application,
          pagination: editor.pagination,
        }
      : undefined;
  const livePendingIds = new Set(editor?.proposals.map((p) => p.id) ?? []);
  const waitingEditorReview = Boolean(
    editor && scope === "doc" && editor.proposals.length > 0,
  );

  return (
    <>
      {header}
      <Thread
        conversation={conversation}
        draft={chat.draft}
        status={chat.status}
        call={(call) => {
          if (call.name === "propose_edits") {
            const batch = conversation.batches[call.id];
            if (!batch) return null;
            const isLive =
              Boolean(editor) &&
              (!batch.documentId || batch.documentId === editor?.doc.id);
            if (isLive && editor) {
              return (
                <BatchCard
                  batch={batch}
                  pendingIds={livePendingIds}
                  decisions={editor.decisions}
                  onAccept={editor.onAccept}
                  onReject={editor.onReject}
                  onAcceptAll={editor.onAcceptAll}
                />
              );
            }
            const extPending = new Set(
              batch.proposals
                .filter((p) => !batch.decisions[p.id])
                .map((p) => p.id),
            );
            const targetDoc = batch.documentId
              ? store.documents.find((d) => d.id === batch.documentId)
              : undefined;
            return (
              <BatchCard
                batch={batch}
                pendingIds={extPending}
                decisions={batch.decisions}
                documentTitle={targetDoc?.title}
                openDocHref={
                  batch.documentId ? `/editor/${batch.documentId}` : undefined
                }
                onAccept={(pid) => acceptExternalDocEdit(call.id, pid)}
                onReject={(pid) => refuseExternalDocEdit(call.id, pid)}
                onAcceptAll={() => {
                  for (const p of batch.proposals) {
                    if (!batch.decisions[p.id])
                      acceptExternalDocEdit(call.id, p.id);
                  }
                }}
              />
            );
          }

          if (call.name === "propose_actions") {
            const batch = conversation.actionBatches?.[call.id];
            if (!batch) return null;
            return (
              <ActionBatchCard
                batch={batch}
                onDecide={(pid, decision) =>
                  mutateConversation((c) => ({
                    ...c,
                    actionBatches: {
                      ...c.actionBatches,
                      [call.id]: {
                        ...batch,
                        decisions: {
                          ...(c.actionBatches?.[call.id]?.decisions ??
                            batch.decisions),
                          [pid]: decision,
                        },
                      },
                    },
                  }))
                }
              />
            );
          }

          if (call.name === "propose_profile_edits") {
            const batch = conversation.profileBatches?.[call.id];
            if (!batch) return null;
            return (
              <ProfileBatchCard
                batch={batch}
                onDecide={(pid, decision) =>
                  mutateConversation((c) => ({
                    ...c,
                    profileBatches: {
                      ...c.profileBatches,
                      [call.id]: {
                        ...batch,
                        decisions: {
                          ...(c.profileBatches?.[call.id]?.decisions ??
                            batch.decisions),
                          [pid]: decision,
                        },
                      },
                    },
                  }))
                }
              />
            );
          }

          if (call.name === "create_document") {
            const record = conversation.docProposals?.[call.id];
            if (!record) return null;
            return (
              <CreateDocCard
                record={record}
                onDecide={(decision, createdDocId) =>
                  mutateConversation((c) => ({
                    ...c,
                    docProposals: {
                      ...c.docProposals,
                      [call.id]: {
                        ...record,
                        decision,
                        createdDocId,
                      },
                    },
                  }))
                }
              />
            );
          }

          if (call.name === "draft_message") {
            const draft = readMessage(call.input);
            return draft ? <DraftCard draft={draft} /> : null;
          }

          return null;
        }}
        before={
          <>
            {!noticed && <Notice target={target} />}
            {noticed && editor && scope === "doc" && editor.application && (
              <OfferCard application={editor.application} target={target} />
            )}
            {!conversation.items.length && noticed && (
              <EmptyState
                editor={editor && scope === "doc" ? editor : undefined}
                pathname={pathname}
                starters={unifiedStarters(store, pathname, editorCtx).slice(
                  0,
                  3,
                )}
                onPick={send}
              />
            )}
          </>
        }
      />
      <Composer
        target={target}
        send={send}
        busy={chat.busy}
        stop={chat.stop}
        disabled={!noticed || waitingEditorReview}
        hint={
          waitingEditorReview ? t("ai.decideOnTheProposedChanges") : undefined
        }
        placeholder={
          editor && scope === "doc"
            ? t("ai.askForAChangeOr")
            : t("ai.askAQuestionAskFor")
        }
        onPaste={onPaste}
      />
    </>
  );
}

/** Calm, context-grounded empty state with 2–3 tactile starter cards. */
function EmptyState({
  editor,
  pathname,
  starters,
  onPick,
}: {
  editor?: EditorBridge;
  pathname: string;
  starters: ReturnType<typeof unifiedStarters>;
  onPick: (message: string) => void;
}) {
  const store = useStore();
  let badge: { icon: IconName; label: string } | null = null;
  let heading = t("ai.empty.workspaceTitle");
  let body = t("ai.introUnified");

  if (editor) {
    const company =
      editor.application?.company &&
      !editor.doc.title
        .toLowerCase()
        .includes(editor.application.company.toLowerCase())
        ? editor.application.company
        : undefined;
    badge = {
      icon: "documents",
      label: [editor.doc.title, company].filter(Boolean).join(" · "),
    };
    heading =
      editor.doc.kind === "cv"
        ? t("ai.empty.cvTitle")
        : t("ai.empty.letterTitle");
    body = editor.doc.kind === "cv" ? t("ai.introCv") : t("ai.introLetter");
  } else {
    const appMatch = /^\/applications\/([^/]+)$/.exec(pathname);
    const focused = appMatch
      ? store.applications.find((a) => a.id === appMatch[1])
      : undefined;
    if (focused) {
      badge = {
        icon: "applications",
        label: [focused.company, focused.position].filter(Boolean).join(" · "),
      };
      heading = focused.company;
    } else if (pathname.startsWith("/profile")) {
      badge = { icon: "profile", label: t("nav.profile") };
      heading = t("ai.empty.profileTitle");
    }
  }

  return (
    <div className="my-auto flex flex-col gap-4 py-4">
      <div className="flex flex-col gap-1.5">
        {badge && (
          <span className="inline-flex max-w-full items-center gap-1.5 self-start rounded-full border border-line bg-sunken/70 px-2.5 py-0.5 text-xs font-medium text-ink-2">
            <Icon
              name={badge.icon}
              size="xs"
              className="shrink-0 text-accent"
            />
            <span className="truncate">{badge.label}</span>
          </span>
        )}
        <h3 className="text-md font-semibold tracking-tight text-ink">
          {heading}
        </h3>
        <p className="text-sm leading-relaxed text-ink-2">{body}</p>
      </div>
      <Starters list={starters} onPick={onPick} variant="cards" />
    </div>
  );
}

export default function Assistant({ editor, onClose }: AssistantProps) {
  const [scope, setScope] = useState<"doc" | "workspace">(
    editor ? "doc" : "workspace",
  );
  return (
    <AssistantFrame
      onClose={onClose}
      chat={(target, head, onPaste) => (
        <UnifiedChat
          key={editor && scope === "doc" ? editor.doc.id : OVERVIEW}
          editor={editor}
          scope={scope}
          setScope={setScope}
          target={target}
          head={head}
          onPaste={onPaste}
        />
      )}
      paste={(onBack) => <PasteMode editor={editor} onBack={onBack} />}
    />
  );
}
