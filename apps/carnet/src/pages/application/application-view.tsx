import { cn } from "@carnet/core/cn";
import { lazy, Suspense, useState } from "react";
import { Icon } from "~/components/icons";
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
        <button
          type="button"
          {...props}
          className="flex h-8 items-center gap-2 rounded-md border border-line bg-surface px-2.5 shadow-sm transition-colors hover:border-line-strong"
        >
          <span
            aria-hidden
            className={cn("size-2 rounded-full", dotTones[info.tone])}
          />
          <span className="font-medium">{info.label}</span>
          <Icon name="chevronDown" size="sm" className="text-ink-3" />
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
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    "size-2 rounded-full",
                    dotTones[statusInfo[status].tone],
                  )}
                />
                {statusInfo[status].label}
                {status === application.status && (
                  <Icon
                    name="check"
                    size="sm"
                    className="ml-auto text-accent"
                  />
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
      <Link
        href="/applications"
        className="mb-3 inline-flex items-center gap-1 text-sm text-ink-2 transition-colors hover:text-ink"
      >
        <Icon name="arrowLeft" size="sm" />
        {t("nav.applications")}
      </Link>
      <header className="mb-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight break-words">
            {application.company}
          </h1>
          <p className="mt-1 text-md text-ink-2">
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
                className="ml-3 inline-flex items-center gap-1 text-sm text-accent hover:underline"
              >
                {t("application.viewTheAd")}
                <Icon name="external" size="xs" />
              </a>
            )}
          </p>
          <div className="mt-3 max-w-2xl text-ink-2">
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
        <div className="flex flex-wrap items-center gap-2">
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
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
          <Badge tone={info.tone}>{info.label}</Badge>
          {t("application.noAnswerForDaysAn", { days: shown.days })}
        </div>
      ) : !openStatuses.includes(shown.status) ? (
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
          <Badge tone={info.tone}>{info.label}</Badge>
          {t("application.thisApplicationIsClosedIt")}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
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
        </div>
        <aside className="flex flex-col gap-6">
          <NextStepCard
            key={JSON.stringify(application.next)}
            application={application}
          />
          <DetailsCard application={application} />
          <Suspense fallback={null}>
            <ApplicationOfferCard application={application} />
          </Suspense>
          <Card
            title={t("common.notes")}
            description={t("application.forMeOnlyNeverPrinted")}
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
