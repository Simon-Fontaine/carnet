/**
 * The assistant's answers, as the panel shows them: the text, what it is
 * doing meanwhile, word-level diffs, and each batch of document edits with
 * what became of them.
 */
import { cn } from "@carnet/core/cn";
import { Icon } from "~/components/icons";
import { Button, ButtonLink } from "~/components/ui";
import { t, tPlural } from "~/i18n";
import { getStore } from "~/lib/store";
import type { Application, Doc } from "~/lib/types";
import type { BatchRecord, Decision } from "./chat";
import { wordDiff } from "./diff";
import { corpusOf, type Proposal, preview, propose } from "./edits";
import type { Activity } from "./llm";
import { restorePlaceholders } from "./privacy";

export const activities: Record<Activity, () => string> = {
  thinking: () => t("ai.thinking"),
  writing: () => t("ai.writing"),
  proposing: () => t("ai.preparingTheChanges"),
  reading: () => t("ai.reading"),
  retrying: () => t("ai.retrying"),
};

/** The assistant's text: paragraphs and simple lists, as plain text. */
export function Prose({ text }: { text: string }) {
  const blocks = text
    .replace(/\*\*/g, "")
    .trim()
    .split(/\n{2,}/);
  return (
    <div className="flex flex-col gap-2 leading-relaxed">
      {blocks.map((block, i) => {
        const lines = block.split("\n").filter((l) => l.trim());
        const list =
          lines.length > 0 &&
          lines.every((l) => /^\s*([-•*]|\d+[.)])\s+/.test(l));
        const key = `${i}:${block.slice(0, 12)}`;
        if (list)
          return (
            <ul key={key} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: lines of a fixed text
                <li key={j}>{l.replace(/^\s*([-•*]|\d+[.)])\s+/, "")}</li>
              ))}
            </ul>
          );
        return (
          <p key={key} className="whitespace-pre-line">
            {block}
          </p>
        );
      })}
    </div>
  );
}

export function Diff({ before, after }: { before: string; after: string }) {
  let at = 0;
  return (
    <p className="mt-1 text-sm leading-relaxed">
      {wordDiff(before, after).map((piece) => {
        const key = `${piece.kind}:${at}`;
        at += piece.text.length;
        if (piece.kind === "same") return <span key={key}>{piece.text}</span>;
        if (piece.kind === "del")
          return (
            <del
              key={key}
              className="rounded-sm bg-red-soft px-0.5 text-red decoration-red/60"
            >
              {piece.text}
            </del>
          );
        return (
          <ins
            key={key}
            className="rounded-sm bg-green-soft px-0.5 text-green no-underline"
          >
            {piece.text}
          </ins>
        );
      })}
    </p>
  );
}

type Status = Decision | "pending" | "expired";

const statusText: Record<Exclude<Status, "pending">, () => string> = {
  accepted: () => t("ai.accepted"),
  refused: () => t("ai.refused"),
  stale: () => t("ai.noLongerApplied"),
  expired: () => t("ai.notDecided"),
};

function ProposalRow({
  proposal,
  status,
  onAccept,
  onReject,
}: {
  proposal: Proposal;
  status: Status;
  onAccept: () => void;
  onReject: () => void;
}) {
  return (
    <li className="px-3 py-2.5">
      <div className="text-xs font-medium text-ink-3">{proposal.label}</div>
      {proposal.before || proposal.after ? (
        <Diff before={proposal.before} after={proposal.after} />
      ) : null}
      {proposal.edit.reason && (
        <p className="mt-1 text-sm text-ink-2">{proposal.edit.reason}</p>
      )}
      {proposal.unknown.length > 0 && (
        <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-amber-soft px-2 py-1.5 text-sm text-ink">
          <Icon
            name="warning"
            size="sm"
            className="mt-0.5 shrink-0 text-amber"
          />
          <span>
            {tPlural("ai.unknownTerms", proposal.unknown.length, {
              terms: proposal.unknown
                .map((term) => t("ai.quotedTerm", { term }))
                .join(", "),
            })}
          </span>
        </p>
      )}
      {status === "pending" ? (
        <div className="mt-2 flex gap-2">
          <Button
            size="sm"
            variant="primary"
            icon="check"
            onClick={onAccept}
            aria-label={t("ai.accept", { label: proposal.label })}
          >
            {t("common.accept")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onReject}
            aria-label={t("ai.refuse", { label: proposal.label })}
          >
            {t("ai.refuse2")}
          </Button>
        </div>
      ) : (
        <p
          className={cn(
            "mt-1.5 text-sm",
            status === "accepted" ? "text-green" : "text-ink-3",
          )}
        >
          {status === "accepted" && (
            <Icon name="check" size="sm" className="mr-1 inline" />
          )}
          {statusText[status]()}
        </p>
      )}
    </li>
  );
}

export function BatchCard({
  batch,
  pendingIds,
  decisions,
  onAccept,
  onReject,
  onAcceptAll,
  documentTitle,
  openDocHref,
}: {
  batch: BatchRecord;
  pendingIds: Set<string>;
  decisions: Record<string, Decision>;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
  onAcceptAll?: () => void;
  documentTitle?: string;
  openDocHref?: string;
}) {
  const waiting = batch.proposals.filter((p) => pendingIds.has(p.id)).length;
  if (!batch.proposals.length && !batch.errors.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface shadow-sm">
      {batch.proposals.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <Icon name="sparkles" size="sm" className="shrink-0 text-blue" />
            <span className="truncate">
              {documentTitle
                ? `${documentTitle} · ${tPlural("ai.proposedChanges", batch.proposals.length)}`
                : tPlural("ai.proposedChanges", batch.proposals.length)}
            </span>
          </span>
          {waiting > 1 && onAcceptAll && (
            <Button
              size="sm"
              variant="ghost"
              icon="check"
              onClick={onAcceptAll}
            >
              {t("ai.acceptAll")}
            </Button>
          )}
        </div>
      )}
      <ul className="divide-y divide-line">
        {batch.proposals.map((p) => (
          <ProposalRow
            key={p.id}
            proposal={p}
            status={
              pendingIds.has(p.id)
                ? "pending"
                : (decisions[p.id] ?? batch.decisions[p.id] ?? "expired")
            }
            onAccept={() => onAccept(p.id)}
            onReject={() => onReject(p.id)}
          />
        ))}
      </ul>
      {openDocHref && (
        <div className="border-t border-line px-3 py-2">
          <ButtonLink href={openDocHref} size="sm" variant="ghost" icon="pen">
            {t("ai.openInEditor")}
          </ButtonLink>
        </div>
      )}
      {batch.errors.length > 0 && (
        <details className="border-t border-line px-3 py-2 text-sm text-ink-3">
          <summary className="cursor-pointer">
            {tPlural("ai.unusableProposals", batch.errors.length)}
          </summary>
          <ul className="mt-1 list-disc pl-4 font-mono text-xs break-all">
            {batch.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function corpusFor(doc: Doc, application: Application | null) {
  const store = getStore();
  return corpusOf(
    doc.frozen?.profile ?? store.profile,
    doc,
    application?.company,
    application?.position,
    application?.location,
  );
}

/** Restore local-only placeholders inside proposed letter edits before diffing/applying. */
function restoreEditPlaceholders(
  rawEdits: unknown[],
  doc: Doc,
  application: Application | null,
) {
  if (doc.kind !== "letter") return rawEdits;
  const store = getStore();
  return rawEdits.map((item) => {
    if (!item || typeof item !== "object") return item;
    const obj = item as Record<string, unknown>;
    if (typeof obj.text !== "string" || !obj.text.includes("{{")) return item;
    return {
      ...obj,
      text: restorePlaceholders(obj.text, store, application, doc.lang),
    };
  });
}

/**
 * The assistant's changes (15 at most), checked against the document with
 * the pending proposals applied.
 */
export function proposeBatch(
  doc: Doc,
  pending: Proposal[],
  edits: unknown[],
  application: Application | null,
  source: string,
) {
  const store = getStore();
  const context = { profile: store.profile, settings: store.settings };
  const cleaned = restoreEditPlaceholders(edits.slice(0, 15), doc, application);
  const { proposals, errors } = propose(
    preview(doc, pending, context),
    cleaned,
    {
      ...context,
      corpus: corpusFor(doc, application),
      source,
    },
  );
  return { proposals, errors };
}
