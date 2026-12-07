/**
 * Cards for the application detail page: next step, documents & files, and
 * inline-editable details.
 */
import { profileLanguages } from "@carnet/core/profile";
import { langName } from "@carnet/core/text";
import { type ReactNode, useRef, useState, useTransition } from "react";
import { DateField } from "~/components/date-field";
import { AddFileButton, FileList } from "~/components/file-list";
import { Icon } from "~/components/icons";
import {
  InlineDate,
  InlineField,
  InlineSelect,
} from "~/components/inline-field";
import { contentLangOptions, displayLang } from "~/components/lang-select";
import {
  attempt,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  toast,
  toastError,
  undoToast,
} from "~/components/overlays";
import { PostponeMenu } from "~/components/postpone-menu";
import { Button, Card, IconButton, Input } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import {
  createCv,
  createLetter,
  setNextStep,
  updateApplication,
  uploadFile,
} from "~/lib/actions";
import { addDays, compact, onDate, relative, today } from "~/lib/dates";
import { openFile } from "~/lib/files";
import { useStoreSelector } from "~/lib/store";
import {
  type Application,
  type FileRecord,
  fileDocumentId,
  isEvidenceFile,
  isSentFile,
  type Lang,
  type NextStep,
  type ShownStatus,
} from "~/lib/types";
import { channelLabel, channels, kindInfo } from "~/lib/vocab";
import { Link, navigate } from "~/router";
import styles from "./application.module.css";

export interface DocCard {
  id: string;
  kind: "cv" | "letter";
  title: string;
  lang: Lang;
  sentAt: string;
  updatedAt: string;
  thumb: ReactNode;
  /** The PDF that was sent, once added. */
  pdf: FileRecord | null;
  /** Placeholder record waiting for the user to attach the sent PDF. */
  waitingPdf: FileRecord | null;
}

export interface Attachment {
  label: string;
  sha: string;
  name: string;
  size: number;
  mime: string;
}

export interface Shown {
  status: ShownStatus;
  /** Days without an answer from the employer. */
  days: number;
  /** The delay after which a sent application reads "Sans réponse". */
  limit: number;
}

export type Templates = { id: string; title: string; lang: string }[];

const inLangName = (lang: string) => {
  const name = langName(lang, uiLang());
  return t("application.in", { name });
};

export function NextStepCard({ application }: { application: Application }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<NextStep>(
    application.next ?? { date: addDays(today(), 7), note: "" },
  );
  const next = application.next;
  const save = () =>
    attempt(() => {
      setNextStep(application.id, draft);
      setEditing(false);
    });

  return (
    <Card
      title={t("application.nextStep")}
      actions={
        next && !editing ? (
          <IconButton
            icon="pen"
            label={t("common.edit")}
            size="sm"
            onClick={() => setEditing(true)}
          />
        ) : null
      }
    >
      {editing ? (
        <div className={styles.nextForm}>
          <Input
            autoFocus
            aria-label={t("application.what")}
            value={draft.note}
            placeholder={t("application.followUpPrepareTheInterview")}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
          <DateField
            value={draft.date}
            prefer="future"
            placeholder={t("application.whenMonday1512January")}
            onChange={(date) => setDraft({ ...draft, date })}
          />
          <div className={styles.nextFormActions}>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t("common.cancel")}
            </Button>
            <Button size="sm" variant="primary" onClick={save}>
              {t("common.save")}
            </Button>
          </div>
        </div>
      ) : next ? (
        <div>
          <p className={styles.nextNote}>{next.note || t("common.todo")}</p>
          {next.date && (
            <p className={styles.nextDate}>{onDate(next.date, true)}</p>
          )}
          <div className={styles.nextActions}>
            <Button
              size="sm"
              icon="check"
              onClick={() =>
                attempt(() => {
                  setNextStep(application.id, null);
                  undoToast(t("application.stepDone"), () =>
                    setNextStep(application.id, next),
                  );
                })
              }
            >
              {t("application.done")}
            </Button>
            <PostponeMenu applicationId={application.id} next={next} />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft({ date: addDays(today(), 7), note: "" });
            setEditing(true);
          }}
          className={styles.planBtn}
        >
          <Icon name="plus" size="sm" />
          {t("application.planSomething")}
        </button>
      )}
    </Card>
  );
}

function AttachSentPdfButton({ fileId }: { fileId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (!chosen) return;
          start(async () => {
            try {
              await uploadFile({ file: chosen, fillId: fileId });
              toast(t("application.sentPdfAttached"));
            } catch (error) {
              toastError(error);
            }
          });
        }}
      />
      <Button
        size="sm"
        variant="secondary"
        icon="upload"
        busy={pending}
        className={styles.attachBtn}
        onClick={() => input.current?.click()}
      >
        {t("application.attachPdf")}
      </Button>
    </>
  );
}

export function DocumentsCard({
  application,
  docs,
  files,
  waitingByLabel,
  cvTemplates,
  letters,
}: {
  application: Application;
  docs: DocCard[];
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  cvTemplates: Templates;
  letters: Templates;
}) {
  const hasCv = docs.some((d) => d.kind === "cv");
  const hasLetter = docs.some((d) => d.kind === "letter");
  // PDFs of the documents above are shown on their card, not twice.
  const sentFiles = files.filter(
    (f) => isSentFile(f) && !docs.some((d) => d.id === fileDocumentId(f)),
  );
  const proofs = files.filter(isEvidenceFile);
  const open = (create: () => string) =>
    attempt(() => navigate(`/editor/${create()}`));

  return (
    <Card
      title={t("nav.documents")}
      actions={
        <AddFileButton
          applicationId={application.id}
          date={application.appliedOn || today()}
        />
      }
    >
      {docs.length > 0 && (
        <ul className={styles.docList}>
          {docs.map((doc) => (
            <li key={doc.id} className={styles.docItem}>
              <span className={styles.docThumb}>{doc.thumb}</span>
              <div className={styles.docInfo}>
                <Link href={`/editor/${doc.id}`} className={styles.docLink}>
                  {doc.title}
                </Link>
                <div className={styles.docMeta}>
                  {doc.sentAt ? (
                    <>
                      <Icon name="lock" size="sm" className={styles.faint} />
                      {t("application.sentOn", { sentAt: compact(doc.sentAt) })}
                    </>
                  ) : (
                    t("application.draftEdited", {
                      relative: relative(doc.updatedAt.slice(0, 10)),
                    })
                  )}
                  <span className={styles.faint}>
                    · {doc.lang.toUpperCase()}
                  </span>
                </div>
              </div>
              <div className={styles.docActions}>
                {doc.pdf ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="external"
                    title={doc.pdf.name}
                    onClick={() =>
                      doc.pdf && void openFile(doc.pdf).catch(toastError)
                    }
                  >
                    {t("application.sentPdf")}
                  </Button>
                ) : doc.waitingPdf ? (
                  <AttachSentPdfButton fileId={doc.waitingPdf.id} />
                ) : null}
                <IconButton
                  icon="print"
                  size="sm"
                  label={t("common.printPdf")}
                  onClick={() => navigate(`/print/${doc.id}?from=application`)}
                />
              </div>
              <span className={styles.docOpenHint}>
                {doc.sentAt ? t("application.view") : t("application.open")}
                <Icon name="arrowRight" size="sm" />
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.docCreateRow}>
        <Popover
          button={(props) => (
            <Button
              icon="plus"
              variant={hasCv ? "ghost" : "secondary"}
              size={hasCv ? "sm" : "md"}
              {...props}
            >
              {hasCv
                ? t("application.anotherCv")
                : t("application.createTheCv")}
            </Button>
          )}
        >
          {(close) => (
            <div className={styles.docMenuScroll}>
              {cvTemplates.length > 0 && (
                <MenuLabel>{t("application.startingFrom")}</MenuLabel>
              )}
              {cvTemplates.map((template) => (
                <MenuItem
                  key={template.id}
                  hint={
                    template.lang === application.lang
                      ? undefined
                      : inLangName(template.lang)
                  }
                  onSelect={() => {
                    close();
                    open(() =>
                      createCv({
                        fromId: template.id,
                        applicationId: application.id,
                        lang: application.lang,
                      }),
                    );
                  }}
                >
                  {template.title}
                </MenuItem>
              ))}
              {cvTemplates.length > 0 && <MenuSeparator />}
              <MenuItem
                hint={t("application.yourWholeProfileToSort")}
                onSelect={() => {
                  close();
                  open(() =>
                    createCv({
                      applicationId: application.id,
                      lang: application.lang,
                    }),
                  );
                }}
              >
                {t("application.fullCv")}
              </MenuItem>
            </div>
          )}
        </Popover>
        <Popover
          button={(props) => (
            <Button
              icon="plus"
              variant={hasLetter ? "ghost" : "secondary"}
              size={hasLetter ? "sm" : "md"}
              {...props}
            >
              {hasLetter
                ? t("application.anotherLetter")
                : t("application.writeTheLetter")}
            </Button>
          )}
        >
          {(close) => (
            <div className={styles.docMenuScroll}>
              <MenuItem
                hint={t("application.recipientSubjectAndGreetingFilled")}
                onSelect={() => {
                  close();
                  open(() =>
                    createLetter({
                      applicationId: application.id,
                      lang: application.lang,
                    }),
                  );
                }}
              >
                {t("application.newLetter")}
              </MenuItem>
              {letters.length > 0 && (
                <>
                  <MenuSeparator />
                  <MenuLabel>{t("application.startFromALetter")}</MenuLabel>
                  {letters.map((letter) => (
                    <MenuItem
                      key={letter.id}
                      hint={
                        letter.lang === application.lang
                          ? undefined
                          : inLangName(letter.lang)
                      }
                      onSelect={() => {
                        close();
                        open(() =>
                          createLetter({
                            fromId: letter.id,
                            applicationId: application.id,
                            lang: application.lang,
                          }),
                        );
                      }}
                    >
                      {letter.title}
                    </MenuItem>
                  ))}
                </>
              )}
            </div>
          )}
        </Popover>
      </div>

      {sentFiles.length > 0 && (
        <div>
          <div className={styles.fileGroupLabel}>
            {application.appliedOn
              ? t("application.sentOn", {
                  sentAt: compact(application.appliedOn),
                })
              : t("report.doc.col.sent")}
          </div>
          <FileList files={sentFiles} waitingByLabel={waitingByLabel} />
        </div>
      )}
      {proofs.length > 0 && (
        <div className={styles.proofsGroup}>
          <div className={styles.fileGroupLabel}>{t("application.proofs")}</div>
          <FileList files={proofs} waitingByLabel={waitingByLabel} />
        </div>
      )}
      {docs.length === 0 &&
        sentFiles.length === 0 &&
        proofs.length === 0 &&
        application.appliedOn && (
          <p className={styles.faint}>{t("application.noFileKeptForThis")}</p>
        )}
    </Card>
  );
}

export function DetailsCard({ application }: { application: Application }) {
  const profile = useStoreSelector((s) => s.profile);
  const ui = uiLang();
  const langOptions = contentLangOptions([
    application.lang,
    ...profileLanguages(profile),
  ]);
  const save = (field: keyof Application) => (value: string) =>
    updateApplication(application.id, { [field]: value });
  return (
    <Card title={t("application.details")} bodyClassName={styles.detailsBody}>
      <div className={styles.detailsGrid}>
        <InlineField
          label={t("report.doc.col.company")}
          value={application.company}
          onSave={save("company")}
        />
        <InlineField
          label={t("report.doc.col.position")}
          value={application.position}
          onSave={save("position")}
          placeholder={t("application.theOffersExactTitle")}
        />
        <InlineField
          label={t("common.place")}
          value={application.location}
          onSave={save("location")}
          placeholder={t("common.city")}
        />
        <InlineSelect
          label={t("common.language")}
          value={application.lang}
          options={langOptions.map((code) => ({
            value: code,
            label: displayLang(code, ui),
          }))}
          onSave={(lang) => updateApplication(application.id, { lang })}
        />
        <InlineSelect
          label={t("report.doc.col.kind")}
          value={application.kind}
          options={(Object.keys(kindInfo) as Application["kind"][]).map(
            (k) => ({
              value: k,
              label: kindInfo[k].label,
            }),
          )}
          onSave={(kind) => updateApplication(application.id, { kind })}
        />
        <InlineSelect
          label={t("report.doc.col.channel")}
          value={application.channel}
          options={[
            { value: "", label: t("application.notSpecified") },
            ...(application.channel && !channels.includes(application.channel)
              ? [{ value: application.channel, label: application.channel }]
              : []),
            ...channels.map((c) => ({ value: c, label: channelLabel(c) })),
          ]}
          onSave={(channel) => updateApplication(application.id, { channel })}
        />
        <InlineField
          label={t("report.doc.col.contact")}
          value={application.contact}
          onSave={save("contact")}
          placeholder={t("application.eGMsSmithHr")}
        />
        <InlineField
          label={t("report.doc.col.reference")}
          value={application.reference}
          onSave={save("reference")}
          placeholder={t("application.theOffersNumber")}
        />
        <div className={styles.detailsSpan}>
          <InlineField
            label={t("application.linkToTheOffer")}
            type="url"
            value={application.offerUrl}
            onSave={save("offerUrl")}
            placeholder="https://…"
            display={
              <span className={styles.urlDisplay}>
                {application.offerUrl.replace(/^https?:\/\/(www\.)?/, "")}
              </span>
            }
          />
        </div>
        {application.appliedOn && (
          <InlineDate
            label={t("common.sentOn")}
            value={application.appliedOn}
            onSave={save("appliedOn")}
          />
        )}
      </div>
    </Card>
  );
}
