/**
 * Pure proposal state machine and Tier B tool dispatcher.
 *
 * Keeps decision updates, Undo reversion (back to pending rather than refused),
 * per-proposal reporting, live-editor reload re-hydration, and failed-turn
 * retry trimming pure and directly unit-testable outside React.
 */
import type { Doc, Store } from "~/lib/types";
import type { Conversation, Decision, Handled, ProposalEntry } from "./chat";
import { type Proposal, proposeBatch } from "./edits";
import type { ToolCall } from "./llm";
import { readMessage } from "./prompt";
import {
  validateActionBatch,
  validateCreateDoc,
  validateProfileBatch,
} from "./tools";

type BatchEntry = Extract<
  ProposalEntry,
  { kind: "doc_edits" | "actions" | "profile" }
>;

const BATCH_PREFIX: Record<
  BatchEntry["kind"],
  { acc: string; ref: string; undone: string }
> = {
  doc_edits: {
    acc: "Accepted",
    ref: "Refused",
    undone: "Undone, pending again",
  },
  actions: {
    acc: "Accepted actions",
    ref: "Refused actions",
    undone: "Undone actions, pending again",
  },
  profile: {
    acc: "Accepted profile updates",
    ref: "Refused profile updates",
    undone: "Undone profile updates, pending again",
  },
};

/**
 * Summarize newly decided proposals (per proposal id, so partial acceptance
 * across multiple turns is always reported cleanly) and mark them reported.
 * A decision undone once reported is reported too: pending again.
 */
export function unreportedDecisions(conversation: Conversation): {
  report: string;
  conversation: Conversation;
} {
  const lines: string[] = [];
  const nextProposals: Record<string, ProposalEntry> = {
    ...conversation.proposals,
  };
  let changed = false;

  for (const [id, entry] of Object.entries(nextProposals)) {
    if (entry.kind === "draft_message") continue;

    if (entry.kind === "create_doc") {
      if (!entry.decision) {
        if (!entry.reportedDecision) continue;
        // Undone: the document it created is deleted.
        const { reportedDecision: _r, ...pending } = entry;
        lines.push(
          `Undone creating document: "${entry.proposal.spec.title}" (deleted, pending again).`,
        );
        nextProposals[id] = pending;
        changed = true;
        continue;
      }
      if (
        entry.decision === "stale" ||
        entry.decision === entry.reportedDecision
      )
        continue;
      lines.push(
        entry.decision === "accepted"
          ? `Created document: "${entry.proposal.spec.title}" [${entry.createdDocId ?? ""}].`
          : `Refused creating document: "${entry.proposal.spec.title}".`,
      );
      nextProposals[id] = { ...entry, reportedDecision: entry.decision };
      changed = true;
      continue;
    }

    const reported = { ...(entry.reported ?? {}) };
    const acc: string[] = [];
    const ref: string[] = [];
    const undone: string[] = [];
    let batchChanged = false;

    for (const p of entry.proposals) {
      const current = entry.decisions[p.id];
      if (current === undefined && reported[p.id]) {
        undone.push(p.label);
        delete reported[p.id];
        batchChanged = true;
        continue;
      }
      if (current !== "accepted" && current !== "refused") continue;
      if (reported[p.id] === current) continue;
      if (current === "accepted") acc.push(p.label);
      else ref.push(p.label);
      reported[p.id] = current;
      batchChanged = true;
    }

    if (batchChanged) {
      const labels = BATCH_PREFIX[entry.kind];
      if (acc.length) lines.push(`${labels.acc}: ${acc.join("; ")}.`);
      if (ref.length) lines.push(`${labels.ref}: ${ref.join("; ")}.`);
      if (undone.length) lines.push(`${labels.undone}: ${undone.join("; ")}.`);
      nextProposals[id] = { ...entry, reported };
      changed = true;
    }
  }

  return {
    report: lines.join("\n"),
    conversation: changed
      ? { ...conversation, proposals: nextProposals }
      : conversation,
  };
}

/**
 * Update one or more proposal decisions on a batch entry. Passing `undefined`
 * reverts a proposal back to pending (used by Undo) and drops any saved link.
 */
export function updateBatchDecisions(
  conversation: Conversation,
  callId: string,
  updates: Record<string, Decision | undefined>,
  links?: Record<string, string | undefined>,
): Conversation {
  const entry = conversation.proposals[callId];
  if (
    !entry ||
    (entry.kind !== "doc_edits" &&
      entry.kind !== "actions" &&
      entry.kind !== "profile")
  )
    return conversation;

  const decisions = { ...entry.decisions };
  let changed = false;
  for (const [pid, decision] of Object.entries(updates)) {
    if (decision === undefined) {
      if (pid in decisions) {
        delete decisions[pid];
        changed = true;
      }
    } else if (decisions[pid] !== decision) {
      decisions[pid] = decision;
      changed = true;
    }
  }

  let nextEntry: ProposalEntry = { ...entry, decisions };

  if (entry.kind === "actions" && links) {
    const nextLinks = { ...(entry.links ?? {}) };
    for (const [pid, href] of Object.entries(links)) {
      if (href === undefined) {
        if (pid in nextLinks) {
          delete nextLinks[pid];
          changed = true;
        }
      } else if (nextLinks[pid] !== href) {
        nextLinks[pid] = href;
        changed = true;
      }
    }
    nextEntry = { ...entry, decisions, links: nextLinks };
  } else if (entry.kind === "actions" && entry.links) {
    // Undoing an action clears its persisted "Open" link as well.
    let linksChanged = false;
    const nextLinks = { ...entry.links };
    for (const [pid, decision] of Object.entries(updates)) {
      if (decision !== "accepted" && pid in nextLinks) {
        delete nextLinks[pid];
        linksChanged = true;
      }
    }
    if (linksChanged) {
      nextEntry = { ...entry, decisions, links: nextLinks };
      changed = true;
    }
  }

  if (!changed) return conversation;
  return {
    ...conversation,
    proposals: { ...conversation.proposals, [callId]: nextEntry },
  };
}

/**
 * Update a `create_document` entry's decision. Passing `undefined` reverts it
 * back to pending and clears `createdDocId` (used by Undo).
 */
export function updateCreateDocDecision(
  conversation: Conversation,
  callId: string,
  decision: Decision | undefined,
  createdDocId?: string,
): Conversation {
  const entry = conversation.proposals[callId];
  if (entry?.kind !== "create_doc") return conversation;
  const nextDocId = decision === "accepted" ? createdDocId : undefined;
  if (entry.decision === decision && entry.createdDocId === nextDocId)
    return conversation;
  return {
    ...conversation,
    proposals: {
      ...conversation.proposals,
      [callId]: {
        ...entry,
        decision,
        createdDocId: nextDocId,
      },
    },
  };
}

/** Persist whether a drafted follow-up message was logged (reverts on Undo). */
export function setDraftLogged(
  conversation: Conversation,
  callId: string,
  draft: Extract<ProposalEntry, { kind: "draft_message" }>["draft"],
  logged: boolean,
): Conversation {
  const existing = conversation.proposals[callId];
  if (existing?.kind === "draft_message" && Boolean(existing.logged) === logged)
    return conversation;
  return {
    ...conversation,
    proposals: {
      ...conversation.proposals,
      [callId]: { kind: "draft_message", draft, logged },
    },
  };
}

/** Sync live-editor decisions into all `doc_edits` batches targeting `docId`. */
export function syncLiveEditorDecisions(
  conversation: Conversation,
  docId: string,
  editorDecisions: Record<string, Decision>,
): Conversation | null {
  let changed = false;
  const nextProposals: Record<string, ProposalEntry> = {
    ...conversation.proposals,
  };
  for (const [callId, entry] of Object.entries(conversation.proposals)) {
    if (entry.kind !== "doc_edits") continue;
    if (entry.documentId && entry.documentId !== docId) continue;
    const decisions = { ...entry.decisions };
    let batchChanged = false;
    for (const p of entry.proposals) {
      const d = editorDecisions[p.id];
      if (d && decisions[p.id] !== d) {
        decisions[p.id] = d;
        batchChanged = true;
      }
    }
    if (batchChanged) {
      nextProposals[callId] = { ...entry, decisions };
      changed = true;
    }
  }
  return changed ? { ...conversation, proposals: nextProposals } : null;
}

/**
 * Pending live-editor proposals persisted in a document's conversation, for
 * restoring blue-diff highlights and ReviewBar controls after a reload.
 */
export function pendingEditorProposals(
  conversation: Conversation,
  docId: string,
  localDecisions: Record<string, Decision> = {},
): Proposal[] {
  const pending: Proposal[] = [];
  const seen = new Set<string>();
  for (const item of conversation.items) {
    if (item.kind !== "assistant") continue;
    for (const call of item.calls) {
      if (call.name !== "propose_edits") continue;
      const entry = conversation.proposals[call.id];
      if (entry?.kind !== "doc_edits") continue;
      if (entry.documentId && entry.documentId !== docId) continue;
      for (const p of entry.proposals) {
        if (seen.has(p.id)) continue;
        if (entry.decisions[p.id] || localDecisions[p.id]) continue;
        seen.add(p.id);
        pending.push(p);
      }
    }
  }
  return pending;
}

/**
 * Prepare a failed trailing turn for clean retry: removes the last user turn
 * and any intermediate read-tool/failed items after it, returning the user text
 * to re-send with fresh context.
 */
export function stripTrailingFailedTurn(conversation: Conversation): {
  prompt: string;
  conversation: Conversation;
} | null {
  const items = conversation.items;
  const last = items.at(-1);
  if (last?.kind !== "assistant" || !last.failed) return null;

  let userIndex = -1;
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].kind === "user") {
      userIndex = i;
      break;
    }
  }
  if (userIndex < 0) return null;
  const userItem = items[userIndex];
  if (userItem.kind !== "user") return null;

  const trimmedItems = items.slice(0, userIndex);
  // Drop any proposal entries produced inside the discarded trailing turn.
  const keptCallIds = new Set<string>();
  for (const item of trimmedItems) {
    if (item.kind === "assistant") {
      for (const c of item.calls) keptCallIds.add(c.id);
    }
  }
  const proposals: Record<string, ProposalEntry> = {};
  for (const [callId, entry] of Object.entries(conversation.proposals)) {
    if (keptCallIds.has(callId)) proposals[callId] = entry;
  }

  return {
    prompt: userItem.text,
    conversation: {
      ...conversation,
      items: trimmedItems,
      proposals,
      // Reset sent fingerprints so the retried turn includes any state changed since before.
      sent: {},
    },
  };
}

/** Validate and stage a Tier B proposal tool call without mutating the store. */
export function handleToolCall(options: {
  call: ToolCall;
  store: Store;
  conversation: Conversation | null;
  currentPrompt?: string;
  editorDoc?: Doc;
  pendingEditor?: Proposal[];
}): { handled: Handled; liveProposals?: Proposal[] } {
  const { call, store, conversation, currentPrompt = "" } = options;

  if (call.name === "propose_edits") {
    const obj =
      call.input && typeof call.input === "object"
        ? (call.input as { documentId?: unknown; edits?: unknown })
        : null;
    const rawEdits = Array.isArray(obj?.edits) ? obj.edits : null;
    if (!rawEdits) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              'Nothing shown: expected {"edits": [ ... ]} with valid operations.',
          },
          retry: true,
        },
      };
    }
    const requestedId =
      typeof obj?.documentId === "string" && obj.documentId.trim()
        ? obj.documentId.trim()
        : undefined;
    const targetsOpenEditor =
      Boolean(options.editorDoc) &&
      (!requestedId || requestedId === options.editorDoc?.id);
    const targetDoc = targetsOpenEditor
      ? options.editorDoc
      : requestedId
        ? store.documents.find((d) => d.id === requestedId)
        : undefined;
    if (!targetDoc) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              "No target document found. Pass documentId of a draft document from the Documents index, or call create_document first.",
          },
          retry: true,
        },
      };
    }
    if (targetDoc.sentAt) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `Document "${targetDoc.title}" was already sent and is read-only. Propose creating a new draft with create_document instead.`,
          },
          retry: true,
        },
      };
    }
    const app = targetDoc.applicationId
      ? (store.applications.find((a) => a.id === targetDoc.applicationId) ??
        null)
      : null;
    const pending = targetsOpenEditor ? (options.pendingEditor ?? []) : [];
    const { proposals, errors } = proposeBatch(
      targetDoc,
      pending,
      rawEdits,
      app,
      call.id,
      store,
    );
    if (!proposals.length) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `No edit could be applied:\n${errors.join("\n")}\nUse only keys from the document state.`,
          },
          retry: true,
        },
      };
    }
    const note = errors.length ? ` Skipped: ${errors.join(" ")}` : "";
    return {
      handled: {
        result: {
          callId: call.id,
          name: call.name,
          content: targetsOpenEditor
            ? `Shown ${proposals.length} proposed changes on the page, waiting for the person's decision.${note}`
            : `Shown ${proposals.length} proposed changes for "${targetDoc.title}" in a review card, waiting for the person's decision.${note}`,
        },
        proposal: {
          kind: "doc_edits",
          // Always named: the workspace thread is read on other pages and in
          // other documents too.
          documentId: targetDoc.id,
          proposals,
          errors,
          decisions: {},
        },
        retry: false,
      },
      liveProposals: targetsOpenEditor ? [...pending, ...proposals] : undefined,
    };
  }

  if (call.name === "propose_actions") {
    const { proposals, errors } = validateActionBatch(
      call.input,
      store,
      call.id,
    );
    if (!proposals.length) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `No action could be proposed:\n${errors.join("\n")}`,
          },
          retry: true,
        },
      };
    }
    const note = errors.length ? ` Skipped: ${errors.join(" ")}` : "";
    return {
      handled: {
        result: {
          callId: call.id,
          name: call.name,
          content: `Shown ${proposals.length} proposed actions in a review card, waiting for the person's decision.${note}`,
        },
        proposal: { kind: "actions", proposals, errors, decisions: {} },
        retry: false,
      },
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
      store,
      said,
      call.id,
    );
    if (!proposals.length) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: `No profile edit could be proposed:\n${errors.join("\n")}`,
          },
          retry: true,
        },
      };
    }
    const note = errors.length ? ` Skipped: ${errors.join(" ")}` : "";
    return {
      handled: {
        result: {
          callId: call.id,
          name: call.name,
          content: `Shown ${proposals.length} proposed profile updates in a review card, waiting for the person's decision.${note}`,
        },
        proposal: { kind: "profile", proposals, errors, decisions: {} },
        retry: false,
      },
    };
  }

  if (call.name === "create_document") {
    const { proposal, error } = validateCreateDoc(call.input, store, call.id);
    if (!proposal) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content: error ?? "Invalid create_document arguments.",
          },
          retry: true,
        },
      };
    }
    return {
      handled: {
        result: {
          callId: call.id,
          name: call.name,
          content: `Shown proposal to create ${proposal.spec.kind} "${proposal.spec.title}" in a review card, waiting for the person's decision.`,
        },
        proposal: { kind: "create_doc", proposal },
        retry: false,
      },
    };
  }

  if (call.name === "draft_message") {
    const draft = readMessage(call.input);
    if (!draft) {
      return {
        handled: {
          result: {
            callId: call.id,
            name: call.name,
            isError: true,
            content:
              'Nothing shown: expected {"application": "", "subject": "", "body": "…"} with a body.',
          },
          retry: true,
        },
      };
    }
    return {
      handled: {
        result: {
          callId: call.id,
          name: call.name,
          content:
            "Shown to the person in a card, to copy, open in their e-mail app, or log as a follow-up.",
        },
        proposal: { kind: "draft_message", draft, logged: false },
        retry: false,
      },
    };
  }

  return {
    handled: {
      result: {
        callId: call.id,
        name: call.name,
        isError: true,
        content: `Unknown tool ${call.name}.`,
      },
      retry: true,
    },
  };
}
