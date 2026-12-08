import { cn } from "@carnet/core/cn";
import { lazy, Suspense, useState } from "react";
import { Icon } from "~/components/icons";
import { InfoPopover } from "~/components/info-popover";
import { InlineField } from "~/components/inline-field";
import {
  attempt,
  ConfirmDialog,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  undoToast,
} from "~/components/overlays";
import { Page } from "~/components/shell";
import { Badge, Button, Card, dotTones, IconButton } from "~/components/ui";
import { t } from "~/i18n";
import {
  deleteApplication,
  restoreApplication,
  setStatus,
  updateApplication,
} from "~/lib/actions";
import {
  type Application,
  type FileRecord,
  openStatuses,
  statuses,
} from "~/lib/types";
import { kindInfo, statusInfo } from "~/lib/vocab";
import { Link, navigate } from "~/router";
import styles from "./application.module.css";
import {
  type Attachment,
  DetailsCard,
  type DocCard,
  DocumentsCard,
  NextStepCard,
  type Shown,
  type Templates,
} from "./application-cards";
import { SendDialog } from "./send-dialog";
import { Timeline } from "./timeline";

export type { Attachment, DocCard, Shown, Templates };

const ApplicationOfferCard = lazy(() =>
  import("~/ai/offer-card").then((m) => ({ default: m.ApplicationOfferCard })),
);

function StatusMenu({
  application,
  shown,
}: {
  application: Application;
  shown: Shown;
}) {
  const info = statusInfo[shown.status];
  return (
    <Popover
      button={(props) => (
        <button type="button" {...props} className={styles.statusBtn}>
          <span
            aria-hidden
            className={cn(styles.statusDot, dotTones[info.tone])}
          />
          <span className={styles.statusLabel}>{info.label}</span>
          <Icon name="chevronDown" size="sm" className={styles.statusChevron} />
        </button>
      )}
    >
      {(close) => (
        <>
          <MenuLabel>{t("report.doc.col.status")}</MenuLabel>
          {statuses.map((status) => (
            <MenuItem
              key={status}
              hint={
                status === "sent" && shown.status === "no_response"
                  ? t("application.shownAsNoResponseAfter", {
                      limit: shown.limit,
                    })
                  : statusInfo[status].hint
              }
              onSelect={() => {
                close();
                if (status === application.status) return;
                const before = application.status;
                attempt(() => {
                  setStatus(application.id, status);
                  undoToast(
                    t("application.status", {
                      label: statusInfo[status].label,
                    }),
                    () => setStatus(application.id, before),
                  );
                });
              }}
            >
              <span className={styles.statusOption}>
                <span
                  aria-hidden
                  className={cn(
                    styles.statusDot,
                    dotTones[statusInfo[status].tone],
                  )}
                />
                {statusInfo[status].label}
                {status === application.status && (
                  <Icon name="check" size="sm" className={styles.statusCheck} />
                )}
              </span>
            </MenuItem>
          ))}
        </>
      )}
    </Popover>
  );
}

export function ApplicationView({
  application,
  shown,
  docs,
  files,
  waitingByLabel,
  library,
  cvTemplates,
  letters,
}: {
  application: Application;
  /** The status shown (see `shownStatus`), with the days without an answer. */
  shown: Shown;
  docs: DocCard[];
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  library: Attachment[];
  cvTemplates: Templates;
  letters: Templates;
}) {
  const [sending, setSending] = useState(false);
  const [composer, setComposer] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const preparing = application.status === "preparing";
  const info = statusInfo[shown.status];
  const safeOffer = /^https?:\/\//i.test(application.offerUrl);
  const removeApplication = () =>
    attempt(() => {
      const snapshot = deleteApplication(application.id);
      navigate("/applications");
      undoToast(
        t("application.applicationDeleted", { company: application.company }),
        () => restoreApplication(snapshot),
      );
    });

  const documents = (
    <DocumentsCard
      application={application}
      docs={docs}
      files={files}
      waitingByLabel={waitingByLabel}
      cvTemplates={cvTemplates}
      letters={letters}
    />
  );
  const timeline = (
    <Card
      title={t("application.timeline")}
      description={t("application.includedInTheJobSearch")}
    >
      <Timeline
        application={application}
        composerOpen={composer}
        setComposerOpen={setComposer}
      />
    </Card>
  );

  return (
    <Page>
      <Link href="/applications" className={styles.backLink}>
        <Icon name="arrowLeft" size="sm" />
        {t("nav.applications")}
      </Link>
      <header className={styles.header}>
        <div className={styles.headerMain}>
          <h1 className={styles.title}>{application.company}</h1>
          <p className={styles.subtitle}>
            {[
              application.position,
              application.location,
              // "Candidature spontanée – …" already says it.
              application.position.startsWith(kindInfo[application.kind].label)
                ? ""
                : kindInfo[application.kind].label,
            ]
              .filter(Boolean)
              .join(" · ")}
            {safeOffer && (
              <a
                href={application.offerUrl}
                target="_blank"
                rel="noreferrer"
                className={styles.offerLink}
              >
                {t("application.viewTheAd")}
                <Icon name="external" size="xs" />
              </a>
            )}
          </p>
          <div className={styles.description}>
            <InlineField
              label=""
              multiline
              value={application.description}
              placeholder={t("application.describeTheJobInA")}
              onSave={(description) =>
                updateApplication(application.id, { description })
              }
            />
          </div>
        </div>
        <div className={styles.headerActions}>
          <StatusMenu application={application} shown={shown} />
          {preparing ? (
            <Button
              variant="primary"
              icon="send"
              onClick={() => setSending(true)}
            >
              {t("application.markAsSent")}
            </Button>
          ) : (
            <Button
              variant="primary"
              icon="plus"
              onClick={() => setComposer(true)}
            >
              {t("application.addToTimeline")}
            </Button>
          )}
          <Popover
            align="end"
            button={(props) => (
              <IconButton
                icon="more"
                label={t("common.moreActions")}
                {...props}
              />
            )}
          >
            {(close) => (
              <>
                {safeOffer && (
                  <MenuItem
                    icon="external"
                    onSelect={() => {
                      close();
                      window.open(
                        application.offerUrl,
                        "_blank",
                        "noopener,noreferrer",
                      );
                    }}
                  >
                    {t("application.openTheOffer")}
                  </MenuItem>
                )}
                {!preparing && (
                  <MenuItem
                    icon="send"
                    hint={t("application.freezeOtherDocumentsYouSent")}
                    onSelect={() => {
                      close();
                      setSending(true);
                    }}
                  >
                    {t("application.addDocumentsYouSent")}
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem
                  icon="trash"
                  danger
                  onSelect={() => {
                    close();
                    if (docs.length > 0 || files.length > 0)
                      setConfirmDelete(true);
                    else removeApplication();
                  }}
                >
                  {t("application.deleteTheApplication")}
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
      </header>

      {shown.status === "no_response" ? (
        <div className={styles.closedBanner}>
          <Badge tone={info.tone}>{info.label}</Badge>
          {t("application.noAnswerForDaysAn", { days: shown.days })}
        </div>
      ) : !openStatuses.includes(shown.status) ? (
        <div className={styles.closedBanner}>
          <Badge tone={info.tone}>{info.label}</Badge>
          {t("application.thisApplicationIsClosedIt")}
        </div>
      ) : null}

      <div className={styles.layoutWrap}>
        <div className={styles.layout}>
          <aside
            aria-label={t("application.referenceSection")}
            className={styles.sideCol}
          >
            <NextStepCard
              key={JSON.stringify(application.next)}
              application={application}
            />
            <Suspense fallback={null}>
              <ApplicationOfferCard application={application} />
            </Suspense>
            <Card
              title={t("common.notes")}
              actions={
                <InfoPopover icon="lock" label={t("application.aboutNotes")}>
                  <p>{t("application.forMeOnlyNeverPrinted")}</p>
                </InfoPopover>
              }
            >
              <InlineField
                label=""
                multiline
                value={application.notes}
                placeholder={t("application.addANote")}
                onSave={(notes) => updateApplication(application.id, { notes })}
              />
            </Card>
          </aside>

          <div className={styles.mainCol}>
            {preparing ? (
              <>
                {documents}
                {timeline}
              </>
            ) : (
              <>
                {timeline}
                {documents}
              </>
            )}
            <DetailsCard application={application} />
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("application.deleteThisApplication")}
        message={t("application.theApplicationToAlongWith", {
          company: application.company,
        })}
        confirmLabel={t("common.delete")}
        danger
        onConfirm={removeApplication}
      />

      <SendDialog
        key={sending ? "open" : "closed"}
        open={sending}
        onClose={() => setSending(false)}
        application={application}
        docs={docs}
        library={library}
        cvTemplates={cvTemplates}
      />
    </Page>
  );
}
