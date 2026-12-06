/**
 * The assistant's answers, as the panel shows them: the text, what it is
 * doing meanwhile, and each batch of changes it proposed, with what became
 * of them.
 */
import { cn } from "@carnet/core/cn";
import { Icon } from "~/components/icons";
import { Button } from "~/components/ui";
import { t } from "~/i18n";
import { getStore } from "~/lib/store";
import type { Application, Doc } from "~/lib/types";
import type { BatchRecord, Decision } from "./chat";
import { wordDiff } from "./diff";
import { corpusOf, type Proposal, preview, propose } from "./edits";
import type { Activity } from "./llm";
import type { AssistantProps } from "./panel";

export const activities: Record<Activity, () => string> = {
  thinking: () => t("Réflexion…", "Thinking…"),
  writing: () => t("Rédaction…", "Writing…"),
  proposing: () =>
    t("Préparation des modifications…", "Preparing the changes…"),
  reading: () => t("Lecture de l'offre…", "Reading the offer…"),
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

function Diff({ before, after }: { before: string; after: string }) {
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
  accepted: () => t("Acceptée", "Accepted"),
  refused: () => t("Refusée", "Refused"),
  stale: () => t("Ne s'appliquait plus", "No longer applied"),
  expired: () => t("Non décidée", "Not decided"),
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
  const { edit } = proposal;
  const removing =
    edit.op === "remove_bullet" || edit.op === "remove_paragraph";
  return (
    <li className={cn("px-3 py-2.5", status !== "pending" && "opacity-70")}>
      <div className="text-sm font-medium text-ink-2">{proposal.label}</div>
      {removing && proposal.before ? (
        <p className="mt-1 text-sm text-red line-through decoration-red/60">
          {proposal.before}
        </p>
      ) : (
        (proposal.before || proposal.after) && (
          <Diff before={proposal.before} after={proposal.after} />
        )
      )}
      {edit.reason && <p className="mt-1 text-sm text-ink-3">{edit.reason}</p>}
      {proposal.unknown.length > 0 && (
        <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-amber-soft px-2 py-1.5 text-sm text-ink">
          <Icon
            name="warning"
            size="sm"
            className="mt-0.5 shrink-0 text-amber"
          />
          <span>
            {proposal.unknown.length > 1
              ? t(
                  `À vérifier : ${proposal.unknown.map((w) => `« ${w} »`).join(", ")} ne figurent nulle part dans votre profil.`,
                  `Check: ${proposal.unknown.map((w) => `"${w}"`).join(", ")} appear nowhere in your profile.`,
                )
              : t(
                  `À vérifier : « ${proposal.unknown[0]} » ne figure nulle part dans votre profil.`,
                  `Check: "${proposal.unknown[0]}" appears nowhere in your profile.`,
                )}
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
            aria-label={t(
              `Accepter : ${proposal.label}`,
              `Accept: ${proposal.label}`,
            )}
          >
            {t("Accepter", "Accept")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={onReject}
            aria-label={t(
              `Refuser : ${proposal.label}`,
              `Refuse: ${proposal.label}`,
            )}
          >
            {t("Refuser", "Refuse")}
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
  props,
}: {
  batch: BatchRecord;
  props: AssistantProps;
}) {
  const pending = new Set(props.proposals.map((p) => p.id));
  const waiting = batch.proposals.filter((p) => pending.has(p.id)).length;
  if (!batch.proposals.length && !batch.errors.length) return null;
  return (
    <div className="rounded-lg border border-line bg-surface shadow-sm">
      {batch.proposals.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <Icon name="sparkles" size="sm" className="text-blue" />
            {t(
              `${batch.proposals.length} modification${batch.proposals.length > 1 ? "s" : ""} proposée${batch.proposals.length > 1 ? "s" : ""}`,
              `${batch.proposals.length} proposed change${batch.proposals.length > 1 ? "s" : ""}`,
            )}
          </span>
          {waiting > 1 && (
            <Button
              size="sm"
              variant="ghost"
              icon="check"
              onClick={props.onAcceptAll}
            >
              {t("Tout accepter", "Accept all")}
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
              pending.has(p.id)
                ? "pending"
                : (props.decisions[p.id] ?? batch.decisions[p.id] ?? "expired")
            }
            onAccept={() => props.onAccept(p.id)}
            onReject={() => props.onReject(p.id)}
          />
        ))}
      </ul>
      {batch.errors.length > 0 && (
        <details className="border-t border-line px-3 py-2 text-sm text-ink-3">
          <summary className="cursor-pointer">
            {t(
              `${batch.errors.length} proposition${batch.errors.length > 1 ? "s" : ""} inutilisable${batch.errors.length > 1 ? "s" : ""}`,
              `${batch.errors.length} unusable proposal${batch.errors.length > 1 ? "s" : ""}`,
            )}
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
  const { proposals, errors } = propose(
    preview(doc, pending, context),
    edits.slice(0, 15),
    {
      ...context,
      corpus: corpusFor(doc, application),
      source,
    },
  );
  return { proposals, errors };
}
