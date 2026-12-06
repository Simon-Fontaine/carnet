import { cn } from "@carnet/core/cn";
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
  ConfirmDialog,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  toast,
  toastError,
  undoToast,
} from "~/components/overlays";
import { PostponeMenu } from "~/components/postpone-menu";
import { Page } from "~/components/shell";
import {
  Badge,
  Button,
  Card,
  dotTones,
  IconButton,
  Input,
} from "~/components/ui";
import { t, uiLang } from "~/i18n";
import {
  createCv,
  createLetter,
  deleteApplication,
  restoreApplication,
  saveOffer,
  setNextStep,
  setStatus,
  updateApplication,
  uploadFile,
} from "~/lib/actions";
import {
  addDays,
  compact,
  onDate,
  relative,
  today,
} from "~/lib/dates";
import { openFile } from "~/lib/files";
import { useStore } from "~/lib/store";
import type {
  Application,
  FileRecord,
  Lang,
  NextStep,
  ShownStatus,
} from "~/lib/types";
import { openStatuses, statuses } from "~/lib/types";
import { channelLabel, channels, kindInfo, statusInfo } from "~/lib/vocab";
import { Link, navigate } from "~/router";
import { SendDialog } from "./send-dialog";
import { Timeline } from "./timeline";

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
  return t(`En ${name}`, `In ${name}`);
};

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
          <MenuLabel>{t("Statut", "Status")}</MenuLabel>
          {statuses.map((status) => (
            <MenuItem
              key={status}
              hint={
                status === "sent" && shown.status === "no_response"
                  ? t(
                      `Affiché « Sans réponse » après ${shown.limit} jours sans réponse`,
                      `Shown as "No response" after ${shown.limit} days without an answer`,
                    )
                  : statusInfo[status].hint
              }
              onSelect={() => {
                close();
                if (status === application.status) return;
                const before = application.status;
                attempt(() => {
                  setStatus(application.id, status);
                  undoToast(
                    t(
                      `Statut : ${statusInfo[status].label}`,
                      `Status: ${statusInfo[status].label}`,
                    ),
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

function NextStepCard({ application }: { application: Application }) {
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
      title={t("Prochaine étape", "Next step")}
      actions={
        next && !editing ? (
          <IconButton
            icon="pen"
            label={t("Modifier", "Edit")}
            size="sm"
            onClick={() => setEditing(true)}
          />
        ) : null
      }
    >
      {editing ? (
        <div className="flex flex-col gap-2">
          <Input
            autoFocus
            aria-label={t("Quoi ?", "What?")}
            value={draft.note}
            placeholder={t(
              "Relancer, préparer l'entretien…",
              "Follow up, prepare the interview…",
            )}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
          <DateField
            value={draft.date}
            prefer="future"
            placeholder={t(
              "Quand ? « lundi », « 15/12 », « janvier »",
              'When? "Monday", "15/12", "January"',
            )}
            onChange={(date) => setDraft({ ...draft, date })}
          />
          <div className="mt-1 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              {t("Annuler", "Cancel")}
            </Button>
            <Button size="sm" variant="primary" onClick={save}>
              {t("Enregistrer", "Save")}
            </Button>
          </div>
        </div>
      ) : next ? (
        <div>
          <p className="font-medium">{next.note || t("À faire", "To do")}</p>
          {next.date && (
            <p className="mt-0.5 text-sm text-ink-2 first-letter:uppercase">
              {onDate(next.date, true)}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              icon="check"
              onClick={() =>
                attempt(() => {
                  setNextStep(application.id, null);
                  undoToast(t("Étape faite", "Step done"), () =>
                    setNextStep(application.id, next),
                  );
                })
              }
            >
              {t("Fait", "Done")}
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
          className="flex w-full items-center gap-2 text-left text-ink-2 hover:text-ink"
        >
          <Icon name="plus" size="sm" />
          {t("Prévoir quelque chose", "Plan something")}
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
              toast(t("PDF envoyé ajouté", "Sent PDF attached"));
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
        className="relative z-10"
        onClick={() => input.current?.click()}
      >
        {t("Joindre le PDF", "Attach PDF")}
      </Button>
    </>
  );
}

function DocumentsCard({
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
    (f) => f.role === "sent" && !docs.some((d) => d.id === f.documentId),
  );
  const proofs = files.filter((f) => f.role === "evidence");
  const open = (create: () => string) =>
    attempt(() => navigate(`/editor/${create()}`));

  return (
    <Card
      title={t("Documents", "Documents")}
      actions={
        <AddFileButton
          applicationId={application.id}
          date={application.appliedOn || today()}
        />
      }
    >
      {docs.length > 0 && (
        <ul className="mb-4 flex flex-col gap-2">
          {docs.map((doc) => (
            <li
              key={doc.id}
              className="group relative flex items-center gap-4 rounded-lg border border-line p-2 pr-3 transition-colors hover:border-line-strong hover:bg-bg"
            >
              <span className="hidden sm:block">{doc.thumb}</span>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/editor/${doc.id}`}
                  className="block truncate font-medium after:absolute after:inset-0 after:content-['']"
                >
                  {doc.title}
                </Link>
                <div className="mt-0.5 flex items-center gap-2 text-sm text-ink-2">
                  {doc.sentAt ? (
                    <>
                      <Icon name="lock" size="sm" className="text-ink-3" />
                      {t(
                        `Envoyé le ${compact(doc.sentAt)}`,
                        `Sent on ${compact(doc.sentAt)}`,
                      )}
                    </>
                  ) : (
                    t(
                      `Brouillon · modifié ${relative(doc.updatedAt.slice(0, 10))}`,
                      `Draft · edited ${relative(doc.updatedAt.slice(0, 10))}`,
                    )
                  )}
                  <span className="text-ink-3">· {doc.lang.toUpperCase()}</span>
                </div>
              </div>
              <div className="relative z-10 flex items-center gap-1.5">
                {doc.pdf ? (
                  <button
                    type="button"
                    title={doc.pdf.name}
                    onClick={() =>
                      doc.pdf && void openFile(doc.pdf).catch(toastError)
                    }
                    className="flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-sm font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
                  >
                    <Icon name="external" size="sm" />
                    {t("PDF envoyé", "Sent PDF")}
                  </button>
                ) : doc.waitingPdf ? (
                  <AttachSentPdfButton fileId={doc.waitingPdf.id} />
                ) : null}
                <IconButton
                  icon="print"
                  size="sm"
                  label={t("Imprimer / PDF", "Print / PDF")}
                  onClick={() =>
                    navigate(`/print/${doc.id}?from=application`)
                  }
                />
              </div>
              <span className="hidden items-center gap-1 text-sm font-medium text-ink-2 group-hover:text-accent sm:flex">
                {doc.sentAt ? t("Voir", "View") : t("Ouvrir", "Open")}
                <Icon name="arrowRight" size="sm" />
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <Popover
          button={(props) => (
            <Button
              icon="plus"
              variant={hasCv ? "ghost" : "secondary"}
              size={hasCv ? "sm" : "md"}
              {...props}
            >
              {hasCv
                ? t("Autre CV", "Another CV")
                : t("Créer le CV", "Create the CV")}
            </Button>
          )}
        >
          {(close) => (
            <div className="max-h-80 overflow-y-auto">
              {cvTemplates.length > 0 && (
                <MenuLabel>{t("À partir de", "Starting from")}</MenuLabel>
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
                hint={t(
                  "Tout votre profil, à trier ensuite",
                  "Your whole profile, to sort afterwards",
                )}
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
                {t("CV complet", "Full CV")}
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
                ? t("Autre lettre", "Another letter")
                : t("Écrire la lettre", "Write the letter")}
            </Button>
          )}
        >
          {(close) => (
            <div className="max-h-80 overflow-y-auto">
              <MenuItem
                hint={t(
                  "Destinataire, objet et formule déjà remplis",
                  "Recipient, subject and greeting filled in",
                )}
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
                {t("Nouvelle lettre", "New letter")}
              </MenuItem>
              {letters.length > 0 && (
                <>
                  <MenuSeparator />
                  <MenuLabel>
                    {t("Repartir d'une lettre", "Start from a letter")}
                  </MenuLabel>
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
          <div className="mb-1 text-sm font-medium text-ink-3">
            {application.appliedOn
              ? t(
                  `Envoyé le ${compact(application.appliedOn)}`,
                  `Sent on ${compact(application.appliedOn)}`,
                )
              : t("Envoyé", "Sent")}
          </div>
          <FileList files={sentFiles} waitingByLabel={waitingByLabel} />
        </div>
      )}
      {proofs.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-sm font-medium text-ink-3">
            {t("Preuves", "Proofs")}
          </div>
          <FileList files={proofs} waitingByLabel={waitingByLabel} />
        </div>
      )}
      {docs.length === 0 &&
        sentFiles.length === 0 &&
        proofs.length === 0 &&
        application.appliedOn && (
          <p className="text-ink-3">
            {t(
              "Aucun fichier gardé pour cette candidature.",
              "No file kept for this application.",
            )}
          </p>
        )}
    </Card>
  );
}

function DetailsCard({ application }: { application: Application }) {
  const store = useStore();
  const ui = uiLang();
  const langOptions = contentLangOptions([
    application.lang,
    ...profileLanguages(store.profile),
  ]);
  const save = (field: keyof Application) => (value: string) =>
    updateApplication(application.id, { [field]: value });
  return (
    <Card
      title={t("Détails", "Details")}
      bodyClassName="flex flex-col gap-3 px-5 pt-3 pb-5"
    >
      <InlineField
        label={t("Entreprise", "Company")}
        value={application.company}
        onSave={save("company")}
      />
      <InlineField
        label={t("Poste", "Position")}
        value={application.position}
        onSave={save("position")}
        placeholder={t("Intitulé exact de l'offre", "The offer's exact title")}
      />
      <div className="grid grid-cols-2 gap-x-6">
        <InlineField
          label={t("Lieu", "Place")}
          value={application.location}
          onSave={save("location")}
          placeholder={t("Ville", "City")}
        />
        <InlineSelect
          label={t("Langue", "Language")}
          value={application.lang}
          options={langOptions.map((code) => ({
            value: code,
            label: displayLang(code, ui),
          }))}
          onSave={(lang) => updateApplication(application.id, { lang })}
        />
      </div>
      <InlineSelect
        label={t("Type", "Type")}
        value={application.kind}
        options={(Object.keys(kindInfo) as Application["kind"][]).map((k) => ({
          value: k,
          label: kindInfo[k].label,
        }))}
        onSave={(kind) => updateApplication(application.id, { kind })}
      />
      <InlineSelect
        label={t("Canal", "Channel")}
        value={application.channel}
        options={[
          { value: "", label: t("Non précisé", "Not specified") },
          ...(application.channel && !channels.includes(application.channel)
            ? [{ value: application.channel, label: application.channel }]
            : []),
          ...channels.map((c) => ({ value: c, label: channelLabel(c) })),
        ]}
        onSave={(channel) => updateApplication(application.id, { channel })}
      />
      <InlineField
        label={t("Contact", "Contact")}
        value={application.contact}
        onSave={save("contact")}
        placeholder={t("ex. Mme Dupont (RH)", "e.g. Ms Smith (HR)")}
      />
      <InlineField
        label={t("Référence", "Reference")}
        value={application.reference}
        onSave={save("reference")}
        placeholder={t("Numéro de l'offre", "The offer's number")}
      />
      <InlineField
        label={t("Lien de l'offre", "Link to the offer")}
        type="url"
        value={application.offerUrl}
        onSave={save("offerUrl")}
        placeholder="https://…"
        display={
          <span className="block truncate text-accent">
            {application.offerUrl.replace(/^https?:\/\/(www\.)?/, "")}
          </span>
        }
      />
      {application.appliedOn && (
        <InlineDate
          label={t("Envoyée le", "Sent on")}
          value={application.appliedOn}
          onSave={save("appliedOn")}
        />
      )}
    </Card>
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
        t(
          `Candidature ${application.company} supprimée`,
          `Application ${application.company} deleted`,
        ),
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
      title={t("Suivi", "Timeline")}
      description={t(
        "Repris dans le relevé de recherche.",
        "Included in the job search record.",
      )}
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
        {t("Candidatures", "Applications")}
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
                {t("Voir l'annonce", "View the ad")}
                <Icon name="external" size="xs" />
              </a>
            )}
          </p>
          <div className="mt-3 max-w-2xl text-ink-2">
            <InlineField
              label=""
              multiline
              value={application.description}
              placeholder={t(
                "Décrire le poste en une ou deux phrases",
                "Describe the job in a sentence or two",
              )}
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
              {t("Marquer comme envoyée", "Mark as sent")}
            </Button>
          ) : (
            <Button
              variant="primary"
              icon="plus"
              onClick={() => setComposer(true)}
            >
              {t("Ajouter au suivi", "Add to timeline")}
            </Button>
          )}
          <Popover
            align="end"
            button={(props) => (
              <IconButton
                icon="more"
                label={t("Plus d'actions", "More actions")}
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
                    {t("Ouvrir l'offre", "Open the offer")}
                  </MenuItem>
                )}
                {!preparing && (
                  <MenuItem
                    icon="send"
                    hint={t(
                      "Figer d'autres documents envoyés",
                      "Freeze other documents you sent",
                    )}
                    onSelect={() => {
                      close();
                      setSending(true);
                    }}
                  >
                    {t(
                      "Joindre des documents envoyés",
                      "Add documents you sent",
                    )}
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
                  {t("Supprimer la candidature", "Delete the application")}
                </MenuItem>
              </>
            )}
          </Popover>
        </div>
      </header>

      {shown.status === "no_response" ? (
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
          <Badge tone={info.tone}>{info.label}</Badge>
          {t(
            `Aucune réponse depuis ${shown.days} jours. Une réponse de l'employeur la remettra en cours.`,
            `No answer for ${shown.days} days. An answer from the employer will reopen it.`,
          )}
        </div>
      ) : !openStatuses.includes(shown.status) ? (
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg bg-sunken px-4 py-2.5 text-ink-2">
          <Badge tone={info.tone}>{info.label}</Badge>
          {t(
            "Cette candidature est clôturée. Elle reste dans le relevé de recherche.",
            "This application is closed. It stays in the job search record.",
          )}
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
          {application.offer && (
            <Card
              title={t("Résumé de l'offre", "Offer summary")}
              description={
                application.offer.contract
                  ? application.offer.contract
                  : undefined
              }
              actions={
                <IconButton
                  icon="trash"
                  size="sm"
                  label={t("Supprimer le résumé", "Delete summary")}
                  onClick={() => {
                    const before = application.offer;
                    attempt(() => {
                      saveOffer(application.id, null);
                      undoToast(t("Résumé supprimé", "Summary deleted"), () =>
                        saveOffer(application.id, before),
                      );
                    });
                  }}
                />
              }
            >
              <div className="flex flex-col gap-3 text-sm">
                {application.offer.missions.length > 0 && (
                  <div>
                    <div className="mb-1 font-medium text-ink-2">
                      {t("Missions", "Missions")}
                    </div>
                    <ul className="list-disc space-y-0.5 pl-4 text-ink-2">
                      {application.offer.missions.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {application.offer.requirements.length > 0 && (
                  <div>
                    <div className="mb-1 font-medium text-ink-2">
                      {t("Attendus", "Requirements")}
                    </div>
                    <ul className="list-disc space-y-0.5 pl-4 text-ink-2">
                      {application.offer.requirements.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {application.offer.keywords.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {application.offer.keywords.map((k) => (
                      <Badge key={k} tone="grey">
                        {k}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}
          <Card
            title={t("Notes", "Notes")}
            description={t(
              "Pour moi seulement, jamais imprimé.",
              "For me only, never printed.",
            )}
          >
            <InlineField
              label=""
              multiline
              value={application.notes}
              placeholder={t("Ajouter une note", "Add a note")}
              onSave={(notes) => updateApplication(application.id, { notes })}
            />
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("Supprimer cette candidature ?", "Delete this application?")}
        message={t(
          `La candidature ${application.company} ainsi que ses documents et fichiers liés seront supprimés.`,
          `The application to ${application.company} along with its linked documents and files will be deleted.`,
        )}
        confirmLabel={t("Supprimer", "Delete")}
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
