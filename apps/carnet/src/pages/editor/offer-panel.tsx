/**
 * Linked application and job offer context right inside the editor's left
 * drawer: company, status, extracted offer summary (keywords, missions,
 * requirements), editable job description/offer text, and private notes.
 */
import { cn } from "@carnet/core/cn";
import { isSafeLink } from "@carnet/core/format";
import { Icon } from "~/components/icons";
import { InlineField } from "~/components/inline-field";
import { Badge, ButtonLink, IconButton } from "~/components/ui";
import { t } from "~/i18n";
import { updateApplication } from "~/lib/actions";
import { describe } from "~/lib/dates";
import { shownStatus } from "~/lib/insights";
import { useStore } from "~/lib/store";
import type { Application } from "~/lib/types";
import { statusInfo } from "~/lib/vocab";
import styles from "./panels.module.css";

export function OfferPanel({
  application,
  onClose,
}: {
  application: Application;
  onClose: () => void;
}) {
  const store = useStore();
  const status = statusInfo[shownStatus(application, store.settings)];
  const offer = application.offer;

  return (
    <div className={styles.panel}>
      <header className={styles.panelHeader}>
        <div className={styles.headerText}>
          <h2 className={styles.panelTitleTruncate}>{application.company}</h2>
          {application.position && (
            <p className={styles.panelSubtitleTruncate}>
              {application.position}
            </p>
          )}
        </div>
        <div className={styles.headerActions}>
          <IconButton
            icon="x"
            size="sm"
            label={t("common.close")}
            onClick={onClose}
          />
        </div>
      </header>

      <div className={styles.offerBody}>
        <div className={styles.wrapRow}>
          <Badge tone={status.tone}>{status.label}</Badge>
          {application.location && (
            <span className={styles.ink2}>{application.location}</span>
          )}
          {offer?.contract && (
            <span className={styles.faint}>· {offer.contract}</span>
          )}
        </div>

        <div className={styles.wrapRow}>
          <ButtonLink
            href={`/applications/${application.id}`}
            size="sm"
            variant="secondary"
            icon="applications"
          >
            {t("editor.openApplication")}
          </ButtonLink>
          {isSafeLink(application.offerUrl) && (
            <ButtonLink
              href={application.offerUrl}
              size="sm"
              variant="ghost"
              icon="external"
            >
              {t("application.viewTheAd")}
            </ButtonLink>
          )}
        </div>

        {application.next && (
          <div className={styles.nextBox}>
            <div className={styles.eyebrow}>{t("application.nextStep")}</div>
            <div className={styles.nextNote}>
              {application.next.note || t("common.todo")}
            </div>
            {application.next.date && (
              <div className={styles.nextDate}>
                {describe(application.next.date, false)}
              </div>
            )}
          </div>
        )}

        {offer && (
          <div className={styles.offerSection}>
            {offer.keywords.length > 0 && (
              <div>
                <div className={cn(styles.eyebrow, styles.eyebrowMb)}>
                  {t("ai.keywords")}
                </div>
                <div className={styles.keywords}>
                  {offer.keywords.map((kw) => (
                    <span key={kw} className={styles.keyword}>
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {offer.missions.length > 0 && (
              <div>
                <div className={cn(styles.eyebrow, styles.eyebrowMbSm)}>
                  {t("ai.missions")}
                </div>
                <ul className={styles.bullets}>
                  {offer.missions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {offer.requirements.length > 0 && (
              <div>
                <div className={cn(styles.eyebrow, styles.eyebrowMbSm)}>
                  {t("editor.requirements")}
                </div>
                <ul className={styles.bullets}>
                  {offer.requirements.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className={styles.offerDivider}>
          <InlineField
            label={t("common.description")}
            multiline
            value={application.description}
            placeholder={t("editor.pasteOfferOrJobNotes")}
            onSave={(description) =>
              updateApplication(application.id, { description })
            }
          />
        </div>

        <div className={styles.offerDivider}>
          <InlineField
            label={t("common.notes")}
            multiline
            value={application.notes}
            onSave={(notes) => updateApplication(application.id, { notes })}
          />
          <p className={styles.privateHint}>
            <Icon name="lock" size="xs" />
            {t("application.forMeOnlyNeverPrinted")}
          </p>
        </div>
      </div>
    </div>
  );
}
