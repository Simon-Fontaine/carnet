/**
 * Review Cards for Tier B proposal tools:
 * - `DraftCard`: drafted e-mails/follow-ups with local placeholder restoration,
 *   copy, mailto, and 1-click "Log follow-up" with persisted state & Undo.
 * - `ActionBatchCard`: proposed application, event, offer, and activity actions
 *   with derived status previews, optional local-only private inputs, persisted
 *   links, Accept / Refuse, and Undo reverting cleanly back to pending.
 * - `ProfileBatchCard`: proposed master-profile career edits with word diffs,
 *   hallucination checks, Accept / Refuse, and Undo reverting back to pending.
 * - `CreateDocCard`: proposed new CV or cover letter with Accept, Open link,
 *   and Undo reverting back to pending.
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
import styles from "./cards.module.css";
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

export function DraftCard({
  draft,
  logged = false,
  onLoggedChange,
}: {
  draft: MessageDraft;
  logged?: boolean;
  onLoggedChange?: (logged: boolean) => void;
}) {
  const store = useStore();
  const [localLogged, setLocalLogged] = useState(false);
  const isLogged = logged || localLogged;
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

  const setLogged = (next: boolean) => {
    setLocalLogged(next);
    onLoggedChange?.(next);
  };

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
    <div className={styles.card}>
      <p className={styles.cardHeaderSimple}>
        <Icon name="send" size="sm" className={styles.iconAccent} />
        <span className={styles.truncate}>
          {application
            ? [application.company, application.position]
                .filter(Boolean)
                .join(" · ")
            : t("ai.messageToSend")}
        </span>
      </p>
      {subject && (
        <div className={styles.draftSubjectRow}>
          <p className={styles.draftSubjectText}>
            <span className={styles.mutedLabel}>{t("ai.subject")}</span>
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
      <p className={styles.draftBody}>{body}</p>
      <div className={styles.draftFooter}>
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
            disabled={isLogged}
            onClick={logFollowUp}
          >
            {isLogged ? t("ai.followUpLoggedShort") : t("ai.logFollowUp")}
          </Button>
        )}
      </div>
    </div>
  );
}

function ActionRow({
  proposal,
  decision,
  link,
  overrides,
  onOverrides,
  onDecide,
}: {
  proposal: ActionProposal;
  decision?: Decision;
  link?: string;
  overrides: LocalActionOverrides;
  onOverrides: (next: LocalActionOverrides) => void;
  onDecide: (decision: Decision | undefined, navigateTo?: string) => void;
}) {
  const [showPrivate, setShowPrivate] = useState(false);

  const accept = () => {
    try {
      const res = applyActionProposal(proposal, overrides);
      onDecide("accepted", res.navigateTo);
      undoToast(proposal.label, () => {
        res.undo();
        onDecide(undefined);
      });
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <li className={styles.cardRow}>
      <div className={styles.actionTitle}>{proposal.label}</div>
      {proposal.summary && (
        <p className={styles.actionSummary}>{proposal.summary}</p>
      )}
      {proposal.statusTransition && (
        <div className={styles.statusTransition}>
          <Badge tone={statusInfo[proposal.statusTransition.from].tone}>
            {statusInfo[proposal.statusTransition.from].label}
          </Badge>
          <span className={styles.mutedLabel} aria-hidden>
            →
          </span>
          <Badge tone={statusInfo[proposal.statusTransition.to].tone}>
            {statusInfo[proposal.statusTransition.to].label}
          </Badge>
        </div>
      )}
      {proposal.action.action === "save_offer" && (
        <div className={styles.offerPreviewBox}>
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
        <p className={styles.actionReason}>{proposal.reason}</p>
      )}
      {!decision && proposal.localFields && proposal.localFields.length > 0 && (
        <div className={styles.localToggleWrap}>
          {!showPrivate ? (
            <button
              type="button"
              onClick={() => setShowPrivate(true)}
              className={styles.localToggleBtn}
            >
              <Icon name="lock" size="xs" />
              {t("ai.action.addLocalDetails")}
            </button>
          ) : (
            <div className={styles.localFieldsBox}>
              <p className={styles.localHint}>
                <Icon name="lock" size="xs" />
                {t("ai.action.localOnlyHint")}
              </p>
              {proposal.localFields.includes("contact") && (
                <Input
                  value={overrides.contact ?? ""}
                  onChange={(e) =>
                    onOverrides({ ...overrides, contact: e.target.value })
                  }
                  placeholder={t("ai.action.contactPlaceholder")}
                  aria-label={t("ai.action.contactPlaceholder")}
                />
              )}
              {proposal.localFields.includes("place") && (
                <Input
                  value={overrides.place ?? ""}
                  onChange={(e) =>
                    onOverrides({ ...overrides, place: e.target.value })
                  }
                  placeholder={t("common.place")}
                  aria-label={t("common.place")}
                />
              )}
              {proposal.localFields.includes("notes") && (
                <Input
                  value={overrides.notes ?? ""}
                  onChange={(e) =>
                    onOverrides({ ...overrides, notes: e.target.value })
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
        <div className={styles.rowActions}>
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
        <div className={styles.decisionRow}>
          <span
            className={cn(
              styles.decisionLabel,
              decision === "accepted" && styles.decisionAccepted,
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
  onDecide: (
    updates: Record<string, Decision | undefined>,
    links?: Record<string, string | undefined>,
  ) => void;
}) {
  const [overridesById, setOverridesById] = useState<
    Record<string, LocalActionOverrides>
  >({});
  const pending = batch.proposals.filter((p) => !batch.decisions[p.id]);
  if (!batch.proposals.length && !batch.errors.length) return null;

  const acceptAll = () => {
    const applied: { id: string; undo: () => void }[] = [];
    const decisions: Record<string, Decision> = {};
    const links: Record<string, string | undefined> = {};
    for (const p of pending) {
      try {
        const res = applyActionProposal(p, overridesById[p.id]);
        applied.push({ id: p.id, undo: res.undo });
        decisions[p.id] = "accepted";
        if (res.navigateTo) links[p.id] = res.navigateTo;
      } catch (error) {
        toastError(error);
      }
    }
    if (!applied.length) return;
    onDecide(decisions, links);
    undoToast(tPlural("ai.proposedActionsCount", applied.length), () => {
      const revert: Record<string, Decision | undefined> = {};
      const clearLinks: Record<string, string | undefined> = {};
      for (const item of [...applied].reverse()) {
        item.undo();
        revert[item.id] = undefined;
        clearLinks[item.id] = undefined;
      }
      onDecide(revert, clearLinks);
    });
  };

  return (
    <div className={styles.card}>
      {batch.proposals.length > 0 && (
        <div className={styles.cardHeader}>
          <span className={styles.cardHeaderTitle}>
            <Icon name="sparkles" size="sm" className={styles.iconAccent} />
            {tPlural("ai.proposedActionsCount", batch.proposals.length)}
          </span>
          {pending.length > 1 && (
            <Button size="sm" variant="ghost" icon="check" onClick={acceptAll}>
              {t("ai.acceptAll")}
            </Button>
          )}
        </div>
      )}
      <ul className={styles.cardList}>
        {batch.proposals.map((p) => (
          <ActionRow
            key={p.id}
            proposal={p}
            decision={batch.decisions[p.id]}
            link={batch.links?.[p.id]}
            overrides={overridesById[p.id] ?? {}}
            onOverrides={(next) =>
              setOverridesById((all) => ({ ...all, [p.id]: next }))
            }
            onDecide={(d, href) =>
              onDecide(
                { [p.id]: d },
                d === "accepted" ? { [p.id]: href } : { [p.id]: undefined },
              )
            }
          />
        ))}
      </ul>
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

function ProfileProposalRow({
  proposal,
  decision,
  onDecide,
}: {
  proposal: ProfileProposal;
  decision?: Decision;
  onDecide: (decision: Decision | undefined) => void;
}) {
  const accept = () => {
    try {
      const res = applyProfileProposal(proposal);
      onDecide("accepted");
      undoToast(t("ai.profile.applied"), () => {
        res.undo();
        onDecide(undefined);
      });
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <li className={styles.cardRow}>
      <div className={styles.rowLabel}>{proposal.label}</div>
      <div className={styles.diffBox}>
        <Diff before={proposal.before} after={proposal.after} />
      </div>
      {proposal.reason && <p className={styles.rowReason}>{proposal.reason}</p>}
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
      {!decision ? (
        <div className={styles.rowActions}>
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
            styles.rowStatus,
            decision === "accepted" && styles.rowStatusAccepted,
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
  onDecide: (updates: Record<string, Decision | undefined>) => void;
}) {
  const pending = batch.proposals.filter((p) => !batch.decisions[p.id]);
  if (!batch.proposals.length && !batch.errors.length) return null;

  const acceptAll = () => {
    const applied: { id: string; undo: () => void }[] = [];
    const decisions: Record<string, Decision> = {};
    for (const p of pending) {
      try {
        const res = applyProfileProposal(p);
        applied.push({ id: p.id, undo: res.undo });
        decisions[p.id] = "accepted";
      } catch (error) {
        toastError(error);
      }
    }
    if (!applied.length) return;
    onDecide(decisions);
    undoToast(t("ai.profile.applied"), () => {
      const revert: Record<string, Decision | undefined> = {};
      for (const item of [...applied].reverse()) {
        item.undo();
        revert[item.id] = undefined;
      }
      onDecide(revert);
    });
  };

  return (
    <div className={styles.card}>
      <div className={styles.cardHeader}>
        <span className={styles.cardHeaderTitle}>
          <Icon name="profile" size="sm" className={styles.iconAccent} />
          {tPlural("ai.profile.proposedCount", batch.proposals.length)}
        </span>
        {pending.length > 1 && (
          <Button size="sm" variant="ghost" icon="check" onClick={acceptAll}>
            {t("ai.acceptAll")}
          </Button>
        )}
      </div>
      <ul className={styles.cardList}>
        {batch.proposals.map((p) => (
          <ProfileProposalRow
            key={p.id}
            proposal={p}
            decision={batch.decisions[p.id]}
            onDecide={(d) => onDecide({ [p.id]: d })}
          />
        ))}
      </ul>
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

export function CreateDocCard({
  record,
  onDecide,
}: {
  record: CreateDocRecord;
  onDecide: (decision: Decision | undefined, createdDocId?: string) => void;
}) {
  const { proposal, decision, createdDocId } = record;
  const spec = proposal.spec;

  const accept = () => {
    try {
      const res = applyCreateDoc(proposal);
      onDecide("accepted", res.doc.id);
      undoToast(t("ai.doc.created", { title: res.doc.title }), () => {
        res.undo();
        onDecide(undefined);
      });
    } catch (error) {
      toastError(error);
    }
  };

  return (
    <div className={styles.card}>
      <div className={styles.cardHeaderSimple}>
        <Icon name="documents" size="sm" className={styles.iconAccent} />
        <span className={styles.truncate}>
          {spec.kind === "cv" ? t("common.newCv") : t("ai.doc.newLetter")}
        </span>
      </div>
      <div className={styles.createBody}>
        <p className={styles.createTitle}>{spec.title}</p>
        <p className={styles.createMeta}>
          {[displayLang(spec.lang, uiLang()), proposal.applicationName]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {spec.subject && (
          <p className={styles.createSubject}>
            <span className={styles.mutedLabel}>{t("ai.subject")}</span>
            {spec.subject}
          </p>
        )}
        {spec.paragraphs && spec.paragraphs.length > 0 && (
          <p className={styles.createParagraphs}>
            {spec.paragraphs.join("\n\n")}
          </p>
        )}
        {proposal.reason && (
          <p className={styles.createReason}>{proposal.reason}</p>
        )}
        {!decision ? (
          <div className={styles.rowActions}>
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
          <div className={styles.decisionRow}>
            <span
              className={cn(
                styles.decisionLabel,
                decision === "accepted" && styles.decisionAccepted,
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
