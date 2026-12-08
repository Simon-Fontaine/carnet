/**
 * Mark an application as sent: date, channel, what was attached. The CV and
 * the letter are frozen as they are (content, colour, template version); the
 * PDF actually sent can be added now or later.
 */
import { useRef, useState, useTransition } from "react";
import { DateField } from "~/components/date-field";
import { Icon } from "~/components/icons";
import { Dialog, toastError, undoToast } from "~/components/overlays";
import {
  Button,
  ChannelSelect,
  Checkbox,
  Field,
  Select,
} from "~/components/ui";
import { t, tPlural } from "~/i18n";
import { markSent, restoreSent } from "~/lib/actions";
import { addDays, describe, today } from "~/lib/dates";
import { putBlob } from "~/lib/files";
import { useStore } from "~/lib/store";
import type { Application } from "~/lib/types";
import styles from "./application.module.css";
import type { Attachment, DocCard, Templates } from "./application-view";

function PdfPicker({
  file,
  onChange,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className={styles.pdfPicker}>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      {file ? (
        <>
          <Icon name="check" size="sm" className={styles.pdfCheck} />
          <span className={styles.pdfName}>{file.name}</span>
          <button
            type="button"
            className={styles.pdfRemove}
            onClick={() => onChange(null)}
          >
            {t("application.remove")}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={styles.pdfAttach}
        >
          <Icon name="upload" size="sm" />
          {t("application.attachThePdfYouSent")}
        </button>
      )}
    </span>
  );
}

export function SendDialog({
  open,
  onClose,
  application,
  docs,
  library,
  cvTemplates,
}: {
  open: boolean;
  onClose: () => void;
  application: Application;
  docs: DocCard[];
  library: Attachment[];
  cvTemplates: Templates;
}) {
  const store = useStore();
  const alreadySent = Boolean(application.appliedOn);
  const unsent = docs.filter((d) => !d.sentAt);
  const hasCv = docs.some((d) => d.kind === "cv");
  const [date, setDate] = useState(application.appliedOn || today());
  const [channel, setChannel] = useState(application.channel);
  // The newest CV and the newest letter: earlier versions stay unticked.
  const newest = (kind: DocCard["kind"]) =>
    unsent
      .filter((d) => d.kind === kind)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.id;
  const [selected, setSelected] = useState<string[]>(
    [newest("cv"), newest("letter")].filter((id): id is string => Boolean(id)),
  );
  const [pdfs, setPdfs] = useState<Record<string, File | null>>({});
  const [templatePdf, setTemplatePdf] = useState<File | null>(null);
  const [template, setTemplate] = useState(
    hasCv ? "" : (cvTemplates[0]?.id ?? ""),
  );
  const [attachments, setAttachments] = useState<string[]>([]);
  const [remind, setRemind] = useState(!alreadySent);
  const [pending, start] = useTransition();
  const remindOn = addDays(
    date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today(),
    store.settings.staleDays,
  );

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const submit = () =>
    start(async () => {
      try {
        // Validate & store any attached PDFs BEFORE freezing/mutating the store.
        const documentPdfs: Record<
          string,
          { sha: string; size: number; mime: string }
        > = {};
        let added = 0;
        for (const id of selected) {
          const file = pdfs[id];
          if (!file) continue;
          if (file.size === 0) throw new Error(t("common.emptyFile"));
          const { sha, size } = await putBlob(file);
          documentPdfs[id] = {
            sha,
            size,
            mime: file.type || "application/pdf",
          };
          added++;
        }
        if (template && templatePdf) {
          if (templatePdf.size === 0) throw new Error(t("common.emptyFile"));
          const { sha, size } = await putBlob(templatePdf);
          documentPdfs.template = {
            sha,
            size,
            mime: templatePdf.type || "application/pdf",
          };
          added++;
        }
        const snapshot = markSent(application.id, {
          date,
          channel,
          documentIds: selected,
          cvTemplateId: template || undefined,
          documentPdfs,
          attachments: library.filter((a) => attachments.includes(a.sha)),
          remindOn: remind ? remindOn : "",
        });
        onClose();
        const frozen = selected.length + (template ? 1 : 0);
        const frozenLabel = tPlural("application.sentFrozen", frozen);
        undoToast(
          frozen === 0
            ? t("application.applicationSent")
            : added
              ? tPlural("application.sentFrozenPdfs", added, {
                  frozen: frozenLabel,
                })
              : frozenLabel,
          () => restoreSent(snapshot),
        );
      } catch (error) {
        toastError(error);
      }
    });

  return (
    <Dialog
      sheet
      open={open}
      onClose={onClose}
      title={
        alreadySent
          ? t("application.addSentDocuments")
          : t("application.markAsSent")
      }
      description={t("application.tickedDocumentsAreFrozenThey")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" icon="send" busy={pending} onClick={submit}>
            {alreadySent ? t("common.save") : t("application.markAsSent")}
          </Button>
        </>
      }
    >
      <div className={styles.sendStack}>
        <div className={styles.sendTwoCol}>
          <Field label={t("common.sentOn")}>
            <DateField value={date} onChange={setDate} prefer="past" />
          </Field>
          <Field label={t("common.through")}>
            <ChannelSelect value={channel} onChange={setChannel} />
          </Field>
        </div>

        <fieldset>
          <legend className={styles.sendLegend}>
            {t("application.whatWasSent")}
          </legend>
          <div className={styles.sendBox}>
            {unsent.map((doc) => (
              <div key={doc.id} className={styles.sendItem}>
                <Checkbox
                  checked={selected.includes(doc.id)}
                  onChange={() => setSelected((s) => toggle(s, doc.id))}
                  label={
                    <>
                      {doc.title}{" "}
                      <span className={styles.faint}>
                        · {doc.lang.toUpperCase()}
                      </span>
                    </>
                  }
                />
                {selected.includes(doc.id) && (
                  <PdfPicker
                    file={pdfs[doc.id] ?? null}
                    onChange={(file) =>
                      setPdfs((p) => ({ ...p, [doc.id]: file }))
                    }
                  />
                )}
              </div>
            ))}
            {!hasCv && (
              <div className={styles.sendItem}>
                <div className={styles.sendTemplateRow}>
                  <Checkbox
                    checked={Boolean(template)}
                    onChange={(on) =>
                      setTemplate(on ? (cvTemplates[0]?.id ?? "") : "")
                    }
                    label="CV"
                    disabled={cvTemplates.length === 0}
                  />
                  {cvTemplates.length === 0 ? (
                    <span className={styles.sendFaintSm}>
                      {t("application.noCvTemplateYet")}
                    </span>
                  ) : (
                    template && (
                      <Select
                        aria-label={t("application.whichCv")}
                        value={template}
                        onChange={(e) => setTemplate(e.target.value)}
                        className={styles.sendTemplateSelect}
                      >
                        {cvTemplates.map((cv) => (
                          <option key={cv.id} value={cv.id}>
                            {cv.title} ({cv.lang.toUpperCase()})
                          </option>
                        ))}
                      </Select>
                    )
                  )}
                </div>
                {template && (
                  <PdfPicker file={templatePdf} onChange={setTemplatePdf} />
                )}
              </div>
            )}
            {library.map((attachment) => (
              <Checkbox
                key={attachment.sha}
                checked={attachments.includes(attachment.sha)}
                onChange={() =>
                  setAttachments((a) => toggle(a, attachment.sha))
                }
                label={attachment.label}
              />
            ))}
            {unsent.length === 0 && hasCv && library.length === 0 && (
              <p className={styles.faint}>
                {t("application.noDocumentToFreeze")}
              </p>
            )}
          </div>
          {!hasCv && template && (
            <p className={styles.sendHint}>{t("application.aCopyOfThisCv")}</p>
          )}
        </fieldset>

        <Checkbox
          checked={remind}
          onChange={setRemind}
          label={
            <>
              {t("application.remindMeToFollowUp")}{" "}
              <strong className={styles.sendStrong}>
                {describe(remindOn, false)}
              </strong>
            </>
          }
        />
      </div>
    </Dialog>
  );
}
