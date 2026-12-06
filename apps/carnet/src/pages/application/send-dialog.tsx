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
import { t } from "~/i18n";
import { markSent, restoreSent } from "~/lib/actions";
import { addDays, describe, today } from "~/lib/dates";
import { putBlob } from "~/lib/files";
import { useStore } from "~/lib/store";
import type { Application } from "~/lib/types";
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
    <span className="ml-6 flex min-w-0 items-center gap-2 text-sm">
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      {file ? (
        <>
          <Icon name="check" size="sm" className="text-green" />
          <span className="truncate text-ink-2">{file.name}</span>
          <button
            type="button"
            className="text-ink-3 underline-offset-2 hover:underline"
            onClick={() => onChange(null)}
          >
            {t("retirer", "remove")}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex items-center gap-1 text-ink-2 underline-offset-2 hover:text-ink hover:underline"
        >
          <Icon name="upload" size="sm" />
          {t(
            "Joindre le PDF envoyé (facultatif)",
            "Attach the PDF you sent (optional)",
          )}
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
          if (file.size === 0)
            throw new Error(t("Ce fichier est vide.", "This file is empty."));
          const { sha, size } = await putBlob(file);
          documentPdfs[id] = {
            sha,
            size,
            mime: file.type || "application/pdf",
          };
          added++;
        }
        if (template && templatePdf) {
          if (templatePdf.size === 0)
            throw new Error(t("Ce fichier est vide.", "This file is empty."));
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
        undoToast(
          frozen === 0
            ? t("Candidature envoyée", "Application sent")
            : added
              ? t(
                  `Candidature envoyée · ${frozen} document${frozen > 1 ? "s" : ""} figé${frozen > 1 ? "s" : ""}, ${added} PDF gardé${added > 1 ? "s" : ""}`,
                  `Application sent · ${frozen} document${frozen > 1 ? "s" : ""} frozen, ${added} PDF${added > 1 ? "s" : ""} kept`,
                )
              : t(
                  `Candidature envoyée · ${frozen} document${frozen > 1 ? "s" : ""} figé${frozen > 1 ? "s" : ""}`,
                  `Application sent · ${frozen} document${frozen > 1 ? "s" : ""} frozen`,
                ),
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
          ? t("Joindre des documents envoyés", "Add sent documents")
          : t("Marquer comme envoyée", "Mark as sent")
      }
      description={t(
        "Les documents cochés sont figés : ils s'imprimeront toujours à l'identique.",
        "Ticked documents are frozen: they will always print the same.",
      )}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button variant="primary" icon="send" busy={pending} onClick={submit}>
            {alreadySent
              ? t("Enregistrer", "Save")
              : t("Marquer comme envoyée", "Mark as sent")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("Envoyée le", "Sent on")}>
            <DateField value={date} onChange={setDate} prefer="past" />
          </Field>
          <Field label={t("Par", "Through")}>
            <ChannelSelect value={channel} onChange={setChannel} />
          </Field>
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink-2">
            {t("Pièces envoyées", "What was sent")}
          </legend>
          <div className="flex flex-col gap-2.5 rounded-lg border border-line p-3">
            {unsent.map((doc) => (
              <div key={doc.id} className="flex flex-col gap-1">
                <Checkbox
                  checked={selected.includes(doc.id)}
                  onChange={() => setSelected((s) => toggle(s, doc.id))}
                  label={
                    <>
                      {doc.title}{" "}
                      <span className="text-ink-3">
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
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-3">
                  <Checkbox
                    checked={Boolean(template)}
                    onChange={(on) =>
                      setTemplate(on ? (cvTemplates[0]?.id ?? "") : "")
                    }
                    label="CV"
                    disabled={cvTemplates.length === 0}
                  />
                  {cvTemplates.length === 0 ? (
                    <span className="text-sm text-ink-3">
                      {t("Aucun modèle de CV encore créé", "No CV template yet")}
                    </span>
                  ) : (
                    template && (
                      <Select
                        aria-label={t("Quel CV ?", "Which CV?")}
                        value={template}
                        onChange={(e) => setTemplate(e.target.value)}
                        className="min-w-0 flex-1"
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
              <p className="text-ink-3">
                {t("Aucun document à figer.", "No document to freeze.")}
              </p>
            )}
          </div>
          {!hasCv && template && (
            <p className="mt-1.5 text-sm text-ink-3">
              {t(
                "Une copie de ce CV est créée pour cette candidature, puis figée.",
                "A copy of this CV is made for this application, then frozen.",
              )}
            </p>
          )}
        </fieldset>

        <Checkbox
          checked={remind}
          onChange={setRemind}
          label={
            <>
              {t("Me rappeler de relancer le", "Remind me to follow up on")}{" "}
              <strong className="font-medium">
                {describe(remindOn, false)}
              </strong>
            </>
          }
        />
      </div>
    </Dialog>
  );
}
