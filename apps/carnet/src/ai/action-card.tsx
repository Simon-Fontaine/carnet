/**
 * Review Cards for Tier B proposal tools:
 * - `DraftCard`: drafted e-mails/follow-ups with local placeholder restoration,
 *   copy, mailto, and 1-click "Log follow-up" with Undo.
 * - `ActionBatchCard`: proposed application, event, offer, and activity actions
 *   with derived status previews, optional local-only private inputs, Accept /
 *   Refuse and Undo.
 * - `ProfileBatchCard`: proposed master-profile career edits with word diffs,
 *   hallucination checks, Accept / Refuse and Undo.
 * - `CreateDocCard`: proposed new CV or cover letter with Accept + Undo + Open.
 */
import { cn } from "@carnet/core/cn";
import { useState } from "react";
import { Icon } from "~/components/icons";
import { displayLang } from "~/components/lang-select";
import { copyText, toastError, undoToast } from "~/components/overlays";
import {
  Badge,
  Button,
  ButtonLink,
  buttonClass,
  IconButton,
  Input,
} from "~/components/ui";
import { t, tPlural, uiLang } from "~/i18n";
import { followedUp, undoFollowUp } from "~/lib/actions";
import { useStore } from "~/lib/store";
import { statusInfo } from "~/lib/vocab";
import { Diff } from "./answer";
import type {
  ActionBatchRecord,
  CreateDocRecord,
  Decision,
  ProfileBatchRecord,
} from "./chat";
import { OfferLists } from "./offer-card";
import { emailIn, restorePlaceholders } from "./privacy";
import type { MessageDraft } from "./prompt";
import {
  type ActionProposal,
  applyActionProposal,
  applyCreateDoc,
  applyProfileProposal,
  type LocalActionOverrides,
  type ProfileProposal,
} from "./tools";

export function DraftCard({ draft }: { draft: MessageDraft }) {
  const store = useStore();
  const [logged, setLogged] = useState(false);
  const application = store.applications.find(
    (a) => a.id === draft.application,
  );
  const body = restorePlaceholders(
    draft.body,
    store,
    application,
    application?.lang,
  ).trim();
  const subject = restorePlaceholders(
    draft.subject,
    store,
    application,
    application?.lang,
  ).trim();
  const to = application ? emailIn(application.contact) : "";
  const mailto = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const logFollowUp = () => {
    if (!application) return;
    try {
      const snap = followedUp(application.id, subject || "");
      setLogged(true);
      undoToast(t("ai.followUpLogged"), () => {
        undoFollowUp(snap);
        setLogged(false);
      });
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      <p className="flex items-center gap-1.5 border-b border-line bg-sunken/45 px-3 py-2 text-sm font-medium text-ink">
        <Icon name="send" size="sm" className="shrink-0 text-accent" />
        <span className="truncate">
          {application
            ? [application.company, application.position]
                .filter(Boolean)
                .join(" · ")
            : t("ai.messageToSend")}
        </span>
      </p>
      {subject && (
        <div className="flex items-center gap-2 border-b border-line py-1.5 pr-1.5 pl-3 text-sm">
          <p className="min-w-0 flex-1 text-ink">
            <span className="text-ink-3">{t("ai.subject")}</span>
            {subject}
          </p>
          <IconButton
            icon="copy"
            size="sm"
            label={t("ai.copyTheSubject")}
            onClick={() => void copyText(subject, t("ai.subjectCopied"))}
          />
        </div>
      )}
      <p className="px-3 py-3 text-sm leading-relaxed whitespace-pre-line text-ink">
        {body}
      </p>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-sunken/30 px-3 py-2">
        <Button
          size="sm"
          variant="primary"
          icon="copy"
          onClick={() => void copyText(body, t("ai.messageCopied"))}
        >
          {t("ai.copyTheMessage")}
        </Button>
        {subject && (
          <a href={mailto} className={buttonClass("ghost", "sm")}>
            <Icon name="send" size="sm" />
            {t("ai.openInYourEMail")}
          </a>
        )}
        {application && (
          <Button
            size="sm"
            variant="ghost"
            icon="check"
            disabled={logged}
            onClick={logFollowUp}
          >
            {logged ? t("ai.followUpLoggedShort") : t("ai.logFollowUp")}
          </Button>
        )}
      </div>
    </div>
  );
}

function ActionRow({
  proposal,
  decision,
  onDecide,
}: {
  proposal: ActionProposal;
  decision?: Decision;
  onDecide: (decision: Decision) => void;
}) {
  const [overrides, setOverrides] = useState<LocalActionOverrides>({});
  const [showPrivate, setShowPrivate] = useState(false);
  const [link, setLink] = useState<string | undefined>();

  const accept = () => {
    try {
      const res = applyActionProposal(proposal, overrides);
      setLink(res.navigateTo);
      onDecide("accepted");
      undoToast(proposal.label, () => {
        res.undo();
        onDecide("refused");
      });
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <li className="px-3 py-3">
      <div className="text-sm font-medium text-ink">{proposal.label}</div>
      {proposal.summary && (
        <p className="mt-1 text-sm text-ink-2">{proposal.summary}</p>
      )}
      {proposal.statusTransition && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <Badge tone={statusInfo[proposal.statusTransition.from].tone}>
            {statusInfo[proposal.statusTransition.from].label}
          </Badge>
          <span className="text-ink-3" aria-hidden>
            →
          </span>
          <Badge tone={statusInfo[proposal.statusTransition.to].tone}>
            {statusInfo[proposal.statusTransition.to].label}
          </Badge>
        </div>
      )}
      {proposal.action.action === "save_offer" && (
        <div className="mt-2 rounded-md border border-line bg-sunken/50 p-2.5">
          <OfferLists
            offer={{
              missions: proposal.action.missions,
              requirements: proposal.action.requirements,
              keywords: proposal.action.keywords,
              language: proposal.action.language,
              contract: proposal.action.contract,
              source: proposal.action.source,
              savedAt: "",
            }}
          />
        </div>
      )}
      {proposal.reason && (
        <p className="mt-1 text-sm text-ink-3">{proposal.reason}</p>
      )}
      {!decision && proposal.localFields && proposal.localFields.length > 0 && (
        <div className="mt-2">
          {!showPrivate ? (
            <button
              type="button"
              onClick={() => setShowPrivate(true)}
              className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink"
            >
              <Icon name="lock" size="xs" />
              {t("ai.action.addLocalDetails")}
            </button>
          ) : (
            <div className="flex flex-col gap-2 rounded-md border border-line bg-sunken/50 p-2.5">
              <p className="flex items-center gap-1 text-xs text-ink-3">
                <Icon name="lock" size="xs" />
                {t("ai.action.localOnlyHint")}
              </p>
              {proposal.localFields.includes("contact") && (
                <Input
                  value={overrides.contact ?? ""}
                  onChange={(e) =>
                    setOverrides((o) => ({ ...o, contact: e.target.value }))
                  }
                  placeholder={t("ai.action.contactPlaceholder")}
                  aria-label={t("ai.action.contactPlaceholder")}
                />
              )}
              {proposal.localFields.includes("place") && (
                <Input
                  value={overrides.place ?? ""}
                  onChange={(e) =>
                    setOverrides((o) => ({ ...o, place: e.target.value }))
                  }
                  placeholder={t("common.place")}
                  aria-label={t("common.place")}
                />
              )}
              {proposal.localFields.includes("notes") && (
                <Input
                  value={overrides.notes ?? ""}
                  onChange={(e) =>
                    setOverrides((o) => ({ ...o, notes: e.target.value }))
                  }
                  placeholder={t("common.notes")}
                  aria-label={t("common.notes")}
                />
              )}
            </div>
          )}
        </div>
      )}
      {!decision ? (
        <div className="mt-2.5 flex items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            icon="check"
            onClick={accept}
            aria-label={t("ai.accept", { label: proposal.label })}
          >
            {t("common.accept")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onDecide("refused")}
            aria-label={t("ai.refuse", { label: proposal.label })}
          >
            {t("ai.refuse2")}
          </Button>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-2 text-xs font-medium">
          <span
            className={cn(
              "inline-flex items-center gap-1",
              decision === "accepted" ? "text-green" : "text-ink-3",
            )}
          >
            {decision === "accepted" && <Icon name="check" size="xs" />}
            {decision === "accepted" ? t("ai.accepted") : t("ai.refused")}
          </span>
          {decision === "accepted" && link && (
            <ButtonLink href={link} size="sm" variant="ghost">
              {t("ai.action.open")}
            </ButtonLink>
          )}
        </div>
      )}
    </li>
  );
}

export function ActionBatchCard({
  batch,
  onDecide,
}: {
  batch: ActionBatchRecord;
  onDecide: (id: string, decision: Decision) => void;
}) {
  const pending = batch.proposals.filter((p) => !batch.decisions[p.id]);
  if (!batch.proposals.length && !batch.errors.length) return null;

  const acceptAll = () => {
    const undos: (() => void)[] = [];
    for (const p of pending) {
      try {
        const res = applyActionProposal(p);
        undos.push(res.undo);
        onDecide(p.id, "accepted");
      } catch (error) {
        toastError(error);
      }
    }
    if (undos.length) {
      undoToast(tPlural("ai.proposedActionsCount", undos.length), () => {
        for (const undo of undos.reverse()) undo();
      });
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      {batch.proposals.length > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-line bg-sunken/45 px-3 py-2">
          <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
            <Icon name="sparkles" size="sm" className="text-accent" />
            {tPlural("ai.proposedActionsCount", batch.proposals.length)}
          </span>
          {pending.length > 1 && (
            <Button size="sm" variant="ghost" icon="check" onClick={acceptAll}>
              {t("ai.acceptAll")}
            </Button>
          )}
        </div>
      )}
      <ul className="divide-y divide-line">
        {batch.proposals.map((p) => (
          <ActionRow
            key={p.id}
            proposal={p}
            decision={batch.decisions[p.id]}
            onDecide={(d) => onDecide(p.id, d)}
          />
        ))}
      </ul>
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

function ProfileProposalRow({
  proposal,
  decision,
  onDecide,
}: {
  proposal: ProfileProposal;
  decision?: Decision;
  onDecide: (decision: Decision) => void;
}) {
  const accept = () => {
    try {
      const res = applyProfileProposal(proposal);
      onDecide("accepted");
      undoToast(t("ai.profile.applied"), () => {
        res.undo();
        onDecide("refused");
      });
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <li className="px-3 py-3">
      <div className="text-xs font-medium text-ink-3">{proposal.label}</div>
      <div className="mt-1.5 rounded-md bg-sunken/50 px-2.5 py-1.5">
        <Diff before={proposal.before} after={proposal.after} />
      </div>
      {proposal.reason && (
        <p className="mt-1.5 text-sm text-ink-2">{proposal.reason}</p>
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
      {!decision ? (
        <div className="mt-2.5 flex items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            icon="check"
            onClick={accept}
            aria-label={t("ai.accept", { label: proposal.label })}
          >
            {t("common.accept")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onDecide("refused")}
            aria-label={t("ai.refuse", { label: proposal.label })}
          >
            {t("ai.refuse2")}
          </Button>
        </div>
      ) : (
        <p
          className={cn(
            "mt-2 inline-flex items-center gap-1 text-xs font-medium",
            decision === "accepted" ? "text-green" : "text-ink-3",
          )}
        >
          {decision === "accepted" && <Icon name="check" size="xs" />}
          {decision === "accepted" ? t("ai.accepted") : t("ai.refused")}
        </p>
      )}
    </li>
  );
}

export function ProfileBatchCard({
  batch,
  onDecide,
}: {
  batch: ProfileBatchRecord;
  onDecide: (id: string, decision: Decision) => void;
}) {
  const pending = batch.proposals.filter((p) => !batch.decisions[p.id]);
  if (!batch.proposals.length && !batch.errors.length) return null;

  const acceptAll = () => {
    const undos: (() => void)[] = [];
    for (const p of pending) {
      try {
        const res = applyProfileProposal(p);
        undos.push(res.undo);
        onDecide(p.id, "accepted");
      } catch (error) {
        toastError(error);
      }
    }
    if (undos.length) {
      undoToast(t("ai.profile.applied"), () => {
        for (const undo of undos.reverse()) undo();
      });
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-sunken/45 px-3 py-2">
        <span className="flex items-center gap-1.5 text-sm font-medium text-ink">
          <Icon name="profile" size="sm" className="text-accent" />
          {tPlural("ai.profile.proposedCount", batch.proposals.length)}
        </span>
        {pending.length > 1 && (
          <Button size="sm" variant="ghost" icon="check" onClick={acceptAll}>
            {t("ai.acceptAll")}
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {batch.proposals.map((p) => (
          <ProfileProposalRow
            key={p.id}
            proposal={p}
            decision={batch.decisions[p.id]}
            onDecide={(d) => onDecide(p.id, d)}
          />
        ))}
      </ul>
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

export function CreateDocCard({
  record,
  onDecide,
}: {
  record: CreateDocRecord;
  onDecide: (decision: Decision, createdDocId?: string) => void;
}) {
  const { proposal, decision, createdDocId } = record;
  const spec = proposal.spec;

  const accept = () => {
    try {
      const res = applyCreateDoc(proposal);
      onDecide("accepted", res.doc.id);
      undoToast(t("ai.doc.created", { title: res.doc.title }), () => {
        res.undo();
        onDecide("refused");
      });
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
      <div className="flex items-center gap-1.5 border-b border-line bg-sunken/45 px-3 py-2 text-sm font-medium text-ink">
        <Icon name="documents" size="sm" className="shrink-0 text-accent" />
        <span className="truncate">
          {spec.kind === "cv" ? t("common.newCv") : t("ai.doc.newLetter")}
        </span>
      </div>
      <div className="px-3 py-3 text-sm">
        <p className="font-medium text-ink">{spec.title}</p>
        <p className="mt-0.5 text-xs text-ink-3">
          {[displayLang(spec.lang, uiLang()), proposal.applicationName]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {spec.subject && (
          <p className="mt-1.5 text-ink-2">
            <span className="text-ink-3">{t("ai.subject")}</span>
            {spec.subject}
          </p>
        )}
        {spec.paragraphs && spec.paragraphs.length > 0 && (
          <p className="mt-1.5 line-clamp-4 rounded-md bg-sunken/45 px-2.5 py-2 whitespace-pre-line text-ink-2">
            {spec.paragraphs.join("\n\n")}
          </p>
        )}
        {proposal.reason && (
          <p className="mt-1.5 text-ink-3">{proposal.reason}</p>
        )}
        {!decision ? (
          <div className="mt-2.5 flex items-center gap-2">
            <Button size="sm" variant="primary" icon="check" onClick={accept}>
              {t("ai.doc.createButton")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onDecide("refused")}
            >
              {t("ai.refuse2")}
            </Button>
          </div>
        ) : (
          <div className="mt-2 flex items-center gap-2 text-xs font-medium">
            <span
              className={cn(
                "inline-flex items-center gap-1",
                decision === "accepted" ? "text-green" : "text-ink-3",
              )}
            >
              {decision === "accepted" && <Icon name="check" size="xs" />}
              {decision === "accepted" ? t("ai.accepted") : t("ai.refused")}
            </span>
            {decision === "accepted" && createdDocId && (
              <ButtonLink
                href={`/editor/${createdDocId}`}
                size="sm"
                variant="ghost"
                icon="pen"
              >
                {t("ai.openInEditor")}
              </ButtonLink>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
