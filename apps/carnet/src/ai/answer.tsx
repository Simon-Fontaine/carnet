/**
 * The assistant's answers, as the panel shows them: the text, what it is
 * doing meanwhile, word-level diffs, and each batch of document edits with
 * what became of them.
 */
import { cn } from "@carnet/core/cn";
import { Fragment, type ReactNode } from "react";
import { Icon } from "~/components/icons";
import { Button, ButtonLink } from "~/components/ui";
import { t, tPlural } from "~/i18n";
import { docProfile } from "~/lib/docs";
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

/** Inline markdown: `code`, **bold**, and *italic*, CSP-safe via React nodes. */
function renderInline(text: string): ReactNode {
  const parts: ReactNode[] = [];
  const token = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let last = 0;
  let idx = 0;
  for (const match of text.matchAll(token)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    const raw = match[0];
    const key = `i:${idx++}`;
    if (raw.startsWith("`")) {
      parts.push(
        <code
          key={key}
          className="rounded-xs bg-sunken px-1 py-0.5 font-mono text-[0.875em] text-ink"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith("**")) {
      parts.push(
        <strong key={key} className="font-semibold text-ink">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else {
      parts.push(
        <em key={key} className="italic">
          {raw.slice(1, -1)}
        </em>,
      );
    }
    last = start + raw.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length <= 1 ? (parts[0] ?? text) : parts;
}

/** The assistant's text: headings, paragraphs, lists, inline emphasis, and code. */
export function Prose({ text }: { text: string }) {
  // Split out fenced code blocks first so internal blank lines stay intact.
  const segments = text.trim().split(/(```[\s\S]*?```)/g);
  let segAt = 0;
  return (
    <div className="flex flex-col gap-2.5 leading-relaxed text-ink">
      {segments.map((segment) => {
        const segOffset = segAt;
        segAt += segment.length;
        if (!segment.trim()) return null;
        if (segment.startsWith("```") && segment.endsWith("```")) {
          const inner = segment
            .slice(3, -3)
            .replace(/^[^\n]*\n/, "")
            .replace(/\n$/, "");
          return (
            <pre
              key={`c:${segOffset}`}
              className="scrollbar-thin overflow-x-auto rounded-md border border-line bg-sunken/80 px-3 py-2 font-mono text-xs leading-relaxed text-ink"
            >
              <code>{inner}</code>
            </pre>
          );
        }
        const blocks = segment.trim().split(/\n{2,}/);
        let blockAt = 0;
        return (
          <Fragment key={`s:${segOffset}`}>
            {blocks.map((block) => {
              const blockOffset = blockAt;
              blockAt += block.length + 2;
              const trimmed = block.trim();
              if (!trimmed) return null;
              const key = `${segOffset}:${blockOffset}`;
              const heading = /^#{1,3}\s+(.+)$/.exec(trimmed);
              if (heading) {
                return (
                  <h3 key={key} className="font-semibold text-ink">
                    {renderInline(heading[1])}
                  </h3>
                );
              }
              const lines = trimmed.split("\n").filter((l) => l.trim());
              const unordered =
                lines.length > 0 && lines.every((l) => /^\s*[-•*]\s+/.test(l));
              if (unordered) {
                let lineAt = 0;
                return (
                  <ul key={key} className="list-disc space-y-1 pl-5">
                    {lines.map((l) => {
                      const lk = `${key}:${lineAt}`;
                      lineAt += l.length + 1;
                      return (
                        <li key={lk}>
                          {renderInline(l.replace(/^\s*[-•*]\s+/, ""))}
                        </li>
                      );
                    })}
                  </ul>
                );
              }
              const ordered =
                lines.length > 0 &&
                lines.every((l) => /^\s*\d+[.)]\s+/.test(l));
              if (ordered) {
                let lineAt = 0;
                return (
                  <ol key={key} className="list-decimal space-y-1 pl-5">
                    {lines.map((l) => {
                      const lk = `${key}:${lineAt}`;
                      lineAt += l.length + 1;
                      return (
                        <li key={lk}>
                          {renderInline(l.replace(/^\s*\d+[.)]\s+/, ""))}
                        </li>
                      );
                    })}
                  </ol>
                );
              }
              return (
                <p key={key} className="whitespace-pre-line">
                  {renderInline(trimmed)}
                </p>
              );
            })}
          </Fragment>
        );
      })}
    </div>
  );
}

export function Diff({ before, after }: { before: string; after: string }) {
  let at = 0;
  return (
    <p className="text-sm leading-relaxed text-ink">
      {wordDiff(before, after).map((piece) => {
        const key = `${piece.kind}:${at}`;
        at += piece.text.length;
        if (piece.kind === "same") return <span key={key}>{piece.text}</span>;
        if (piece.kind === "del")
          return (
            <del
              key={key}
              className="rounded-xs bg-red-soft px-0.5 text-red decoration-red/60"
            >
              {piece.text}
            </del>
          );
        return (
          <ins
            key={key}
            className="rounded-xs bg-green-soft px-0.5 text-green no-underline"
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
    <li className="px-3 py-3">
      <div className="text-xs font-medium text-ink-3">{proposal.label}</div>
      {proposal.before || proposal.after ? (
        <div className="mt-1.5 rounded-md bg-sunken/50 px-2.5 py-1.5">
          <Diff before={proposal.before} after={proposal.after} />
        </div>
      ) : null}
      {proposal.edit.reason && (
        <p className="mt-1.5 text-sm text-ink-2">{proposal.edit.reason}</p>
      )}
      {proposal.unknown.length > 0 && (
        <p className="mt-2 flex items-start gap-2 rounded-md border border-amber/25 bg-amber-soft/75 px-2.5 py-2 text-xs leading-relaxed text-ink">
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
        <div className="mt-2.5 flex items-center gap-2">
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
            "mt-2 inline-flex items-center gap-1 text-xs font-medium",
            status === "accepted" ? "text-green" : "text-ink-3",
          )}
        >
          {status === "accepted" && <Icon name="check" size="xs" />}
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
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      {batch.proposals.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-line bg-sunken/45 px-3 py-2">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-ink">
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
    docProfile(doc, store).profile,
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
  const context = {
    profile: store.profile,
    photoSha: store.photoSha,
    snapshots: store.snapshots,
    settings: store.settings,
  };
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
