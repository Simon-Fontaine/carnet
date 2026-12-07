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
import styles from "./cards.module.css";
import type { BatchRecord, Decision } from "./chat";
import { wordDiff } from "./diff";
import type { Proposal } from "./edits";
import type { Activity } from "./llm";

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
        <code key={key} className={styles.inlineCode}>
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith("**")) {
      parts.push(
        <strong key={key} className={styles.inlineStrong}>
          {raw.slice(2, -2)}
        </strong>,
      );
    } else {
      parts.push(
        <em key={key} className={styles.inlineEm}>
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
    <div className={styles.prose}>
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
            <pre key={`c:${segOffset}`} className={styles.codeBlock}>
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
                  <h3 key={key} className={styles.proseHeading}>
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
                  <ul key={key} className={styles.proseUl}>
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
                  <ol key={key} className={styles.proseOl}>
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
                <p key={key} className={styles.proseP}>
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
    <p className={styles.diff}>
      {wordDiff(before, after).map((piece) => {
        const key = `${piece.kind}:${at}`;
        at += piece.text.length;
        if (piece.kind === "same") return <span key={key}>{piece.text}</span>;
        if (piece.kind === "del")
          return (
            <del key={key} className={styles.diffDel}>
              {piece.text}
            </del>
          );
        return (
          <ins key={key} className={styles.diffIns}>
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
    <li className={styles.cardRow}>
      <div className={styles.rowLabel}>{proposal.label}</div>
      {proposal.before || proposal.after ? (
        <div className={styles.diffBox}>
          <Diff before={proposal.before} after={proposal.after} />
        </div>
      ) : null}
      {proposal.edit.reason && (
        <p className={styles.rowReason}>{proposal.edit.reason}</p>
      )}
      {proposal.unknown.length > 0 && (
        <p className={styles.unknownWarn}>
          <Icon name="warning" size="sm" className={styles.unknownIcon} />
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
        <div className={styles.rowActions}>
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
            styles.rowStatus,
            status === "accepted" && styles.rowStatusAccepted,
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
    <div className={styles.card}>
      {batch.proposals.length > 0 && (
        <div className={styles.cardHeader}>
          <span className={styles.cardHeaderTitle}>
            <Icon name="sparkles" size="sm" className={styles.iconBlue} />
            <span className={styles.truncate}>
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
      <ul className={styles.cardList}>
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
        <div className={styles.cardFooter}>
          <ButtonLink href={openDocHref} size="sm" variant="ghost" icon="pen">
            {t("ai.openInEditor")}
          </ButtonLink>
        </div>
      )}
      {batch.errors.length > 0 && (
        <details className={styles.errorsDetails}>
          <summary className={styles.errorsSummary}>
            {tPlural("ai.unusableProposals", batch.errors.length)}
          </summary>
          <ul className={styles.errorsList}>
            {batch.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
