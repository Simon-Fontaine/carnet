/**
 * The unified Carnet AI assistant: one coherent, context-aware agent across
 * every page and the document editor.
 *
 * - On workspace pages: uses the shared `@carnet` conversation thread and
 *   automatically adapts context & starters to the current page.
 * - Inside the document editor: defaults to this document's own thread
 *   (`doc.id`) with a 1-click header switcher to `"Job search"` (`@carnet`),
 *   keeping full agent tools available in both scopes and persisting live
 *   blue-diff proposals cleanly across reloads.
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
import { BatchCard } from "./answer";
import styles from "./assistant.module.css";
import {
  type Conversation,
  type Decision,
  saveConversation,
  type Target,
} from "./chat";
import { Composer, Starters } from "./composer";
import { useConnection } from "./connection";
import { type ContextPart, workspaceParts } from "./context";
import { accept as acceptDocEdit, type Proposal } from "./edits";
import { AssistantFrame, type Head, Loading, Notice } from "./frame";
import { OfferCard } from "./offer-card";
import { PasteMode } from "./paste-mode";
import { agentPrompt, readMessage, unifiedStarters } from "./prompt";
import {
  handleToolCall,
  pendingEditorProposals,
  setDraftLogged,
  stripTrailingFailedTurn,
  syncLiveEditorDecisions,
  unreportedDecisions,
  updateBatchDecisions,
  updateCreateDocDecision,
} from "./proposals";
import { providers } from "./providers";
import { Thread } from "./thread";
import { unifiedToolSpecs } from "./tools";
import { useChat } from "./use-chat";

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
  const pendingRef = useRef<Proposal[]>(editor?.proposals ?? []);
  pendingRef.current = editor?.proposals ?? [];
  const editorRef = useRef(editor);
  editorRef.current = editor;

  const chat = useChat(
    threadId,
    () => agentPrompt(uiLang(), "api", editorKind),
    target,
    {
      onRestart: () => {
        const current = editorRef.current;
        if (!current || scope !== "doc") return;
        // Clear pending proposals that belonged to the restarted conversation (keep paste-mode proposals).
        const kept = current.proposals.filter((p) => p.source === "paste");
        if (kept.length !== current.proposals.length) {
          pendingRef.current = kept;
          current.onProposals(kept);
        }
      },
      onRestore: (before) => {
        const current = editorRef.current;
        if (!current || scope !== "doc") return;
        const restored = pendingEditorProposals(
          before,
          current.doc.id,
          current.decisions,
        );
        if (restored.length) {
          const existingIds = new Set(current.proposals.map((p) => p.id));
          const merged = [
            ...current.proposals,
            ...restored.filter((p) => !existingIds.has(p.id)),
          ];
          pendingRef.current = merged;
          current.onProposals(merged);
        }
      },
    },
  );
  const { conversation, setConversation } = chat;
  const noticed = connection.prefs.noticeSeen;

  // Hydrate pending live-editor proposals on load/reload (and reconcile cross-tab decisions).
  const hydratedStampRef = useRef<string>("");
  const liveDocId = editor?.doc.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-hydrates when conversation loads or updates across tabs
  useEffect(() => {
    if (!conversation || !editor || scope !== "doc" || !liveDocId || chat.busy)
      return;
    const stamp = `${conversation.id}:${conversation.updatedAt}`;
    if (hydratedStampRef.current === stamp) return;
    hydratedStampRef.current = stamp;

    const fromThread = pendingEditorProposals(
      conversation,
      liveDocId,
      editor.decisions,
    );
    const pasteOnly = editor.proposals.filter((p) => p.source === "paste");
    const next = [...pasteOnly, ...fromThread];
    const same =
      next.length === editor.proposals.length &&
      next.every((p, i) => p.id === editor.proposals[i]?.id);
    if (!same) {
      pendingRef.current = next;
      editor.onProposals(next);
    }
  }, [conversation, liveDocId, scope, chat.busy]);

  // Sync live editor proposal decisions into the active document conversation.
  const editorDecisions = editor?.decisions;
  // biome-ignore lint/correctness/useExhaustiveDependencies: syncs editor decisions into saved batches
  useEffect(() => {
    if (!conversation || !editorDecisions || !liveDocId) return;
    const synced = syncLiveEditorDecisions(
      conversation,
      liveDocId,
      editorDecisions,
    );
    if (!synced) return;
    setConversation(synced);
    void saveConversation(synced);
  }, [editorDecisions, liveDocId]);

  const mutateConversation = (recipe: (c: Conversation) => Conversation) => {
    setConversation((prev) => {
      if (!prev) return prev;
      const next = recipe(prev);
      if (next !== prev) void saveConversation(next);
      return next;
    });
  };

  /** Apply one external-doc proposal directly to its draft document (with Undo back to pending). */
  const acceptExternalDocEdit = (callId: string, proposalId: string) => {
    if (!conversation) return;
    const entry = conversation.proposals[callId];
    if (entry?.kind !== "doc_edits" || !entry.documentId) return;
    const proposal = entry.proposals.find((p) => p.id === proposalId);
    if (!proposal) return;
    const currentStore = getStore();
    const doc = currentStore.documents.find((d) => d.id === entry.documentId);
    if (!doc || doc.sentAt) {
      mutateConversation((c) =>
        updateBatchDecisions(c, callId, { [proposalId]: "stale" }),
      );
      return;
    }
    const before = structuredClone(doc);
    const nextDoc = acceptDocEdit(doc, proposal, currentStore);
    if (!nextDoc) {
      mutateConversation((c) =>
        updateBatchDecisions(c, callId, { [proposalId]: "stale" }),
      );
      return;
    }
    try {
      saveDoc(nextDoc);
      mutateConversation((c) =>
        updateBatchDecisions(c, callId, { [proposalId]: "accepted" }),
      );
      undoToast(proposal.label, () => {
        saveDoc(before);
        mutateConversation((c) =>
          updateBatchDecisions(c, callId, { [proposalId]: undefined }),
        );
      });
    } catch (error) {
      toastError(error);
    }
  };

  /** Apply all pending external-doc edits atomically with a single snapshot and Undo back to pending. */
  const acceptAllExternalDocEdits = (callId: string) => {
    if (!conversation) return;
    const entry = conversation.proposals[callId];
    if (entry?.kind !== "doc_edits" || !entry.documentId) return;
    const pending = entry.proposals.filter((p) => !entry.decisions[p.id]);
    if (!pending.length) return;
    const currentStore = getStore();
    const doc = currentStore.documents.find((d) => d.id === entry.documentId);
    if (!doc || doc.sentAt) {
      const stale = Object.fromEntries(
        pending.map((p) => [p.id, "stale" as const]),
      );
      mutateConversation((c) => updateBatchDecisions(c, callId, stale));
      return;
    }
    const before = structuredClone(doc);
    let currentDoc = doc;
    const updates: Record<string, Decision> = {};
    const appliedIds: string[] = [];
    for (const p of pending) {
      const next = acceptDocEdit(currentDoc, p, currentStore);
      if (next) {
        currentDoc = next;
        updates[p.id] = "accepted";
        appliedIds.push(p.id);
      } else {
        updates[p.id] = "stale";
      }
    }
    try {
      if (appliedIds.length) saveDoc(currentDoc);
      mutateConversation((c) => updateBatchDecisions(c, callId, updates));
      if (appliedIds.length) {
        undoToast(tPlural("ai.proposedChanges", appliedIds.length), () => {
          saveDoc(before);
          const revert = Object.fromEntries(
            appliedIds.map((id) => [id, undefined]),
          );
          mutateConversation((c) => updateBatchDecisions(c, callId, revert));
        });
      }
    } catch (error) {
      toastError(error);
    }
  };

  const refuseExternalDocEdit = (callId: string, proposalId: string) => {
    mutateConversation((c) =>
      updateBatchDecisions(c, callId, { [proposalId]: "refused" }),
    );
  };

  const sendWithConversation = (message: string, base: Conversation) => {
    const text = message.trim();
    if (!noticed || !text) return false;
    if (editor && scope === "doc" && editor.proposals.length > 0) return false;

    const synced =
      editor && scope === "doc"
        ? (syncLiveEditorDecisions(base, editor.doc.id, editor.decisions) ??
          base)
        : base;
    const { report, conversation: updated } = unreportedDecisions(synced);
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
        const { handled, liveProposals } = handleToolCall({
          call,
          store: getStore(),
          conversation: updated,
          currentPrompt: text,
          editorDoc: editor?.doc,
          pendingEditor: pendingRef.current,
        });
        if (liveProposals && editor) {
          pendingRef.current = liveProposals;
          editor.onProposals(liveProposals);
        }
        const entry = handled.proposal;
        if (entry?.kind === "doc_edits" && liveProposals)
          proposedDoc += entry.proposals.length;
        else if (entry?.kind === "draft_message") drafted++;
        else if (entry) proposedCards++;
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

  const send = (message: string) => {
    if (!conversation) return false;
    return sendWithConversation(message, conversation);
  };

  const retryLast = () => {
    if (!conversation || chat.busy) return;
    const prepared = stripTrailingFailedTurn(conversation);
    if (!prepared) return;
    sendWithConversation(prepared.prompt, prepared.conversation);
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
        onRetry={waitingEditorReview ? undefined : retryLast}
        call={(call) => {
          const entry = conversation.proposals[call.id];

          if (call.name === "propose_edits" && entry?.kind === "doc_edits") {
            // Older batches may name no document: in a document's own thread
            // they are its; in the workspace thread, nobody knows whose.
            const targetId =
              entry.documentId ??
              (conversation.id === OVERVIEW ? undefined : conversation.id);
            if (editor && targetId === editor.doc.id) {
              return (
                <BatchCard
                  batch={entry}
                  pendingIds={livePendingIds}
                  decisions={editor.decisions}
                  onAccept={editor.onAccept}
                  onReject={editor.onReject}
                  onAcceptAll={editor.onAcceptAll}
                />
              );
            }
            // Without a document to apply them to, they can only be read.
            const extPending = new Set(
              entry.documentId
                ? entry.proposals
                    .filter((p) => !entry.decisions[p.id])
                    .map((p) => p.id)
                : [],
            );
            const targetDoc = entry.documentId
              ? store.documents.find((d) => d.id === entry.documentId)
              : undefined;
            return (
              <BatchCard
                batch={entry}
                pendingIds={extPending}
                decisions={entry.decisions}
                documentTitle={targetDoc?.title}
                openDocHref={
                  entry.documentId ? `/editor/${entry.documentId}` : undefined
                }
                onAccept={(pid) => acceptExternalDocEdit(call.id, pid)}
                onReject={(pid) => refuseExternalDocEdit(call.id, pid)}
                onAcceptAll={() => acceptAllExternalDocEdits(call.id)}
              />
            );
          }

          if (call.name === "propose_actions" && entry?.kind === "actions") {
            return (
              <ActionBatchCard
                batch={entry}
                onDecide={(updates, links) =>
                  mutateConversation((c) =>
                    updateBatchDecisions(c, call.id, updates, links),
                  )
                }
              />
            );
          }

          if (
            call.name === "propose_profile_edits" &&
            entry?.kind === "profile"
          ) {
            return (
              <ProfileBatchCard
                batch={entry}
                onDecide={(updates) =>
                  mutateConversation((c) =>
                    updateBatchDecisions(c, call.id, updates),
                  )
                }
              />
            );
          }

          if (call.name === "create_document" && entry?.kind === "create_doc") {
            return (
              <CreateDocCard
                record={entry}
                onDecide={(decision, createdDocId) =>
                  mutateConversation((c) =>
                    updateCreateDocDecision(c, call.id, decision, createdDocId),
                  )
                }
              />
            );
          }

          if (call.name === "draft_message") {
            const draft =
              entry?.kind === "draft_message"
                ? entry.draft
                : readMessage(call.input);
            if (!draft) return null;
            return (
              <DraftCard
                draft={draft}
                logged={
                  entry?.kind === "draft_message" && Boolean(entry.logged)
                }
                onLoggedChange={(logged) =>
                  mutateConversation((c) =>
                    setDraftLogged(c, call.id, draft, logged),
                  )
                }
              />
            );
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
    <div className={styles.emptyState}>
      <div className={styles.emptyHeader}>
        {badge && (
          <span className={styles.contextBadge}>
            <Icon name={badge.icon} size="xs" className={styles.accentIcon} />
            <span className={styles.truncate}>{badge.label}</span>
          </span>
        )}
        <h3 className={styles.emptyTitle}>{heading}</h3>
        <p className={styles.emptyBody}>{body}</p>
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
