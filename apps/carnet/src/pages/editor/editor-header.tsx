import { cn } from "@carnet/core/cn";
import { useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import {
  attempt,
  ConfirmDialog,
  Dialog,
  MenuItem,
  MenuSeparator,
  Popover,
  toast,
  toastError,
  undoToast,
} from "~/components/overlays";
import {
  Button,
  ButtonLink,
  IconButton,
  Segmented,
  Select,
} from "~/components/ui";
import { t } from "~/i18n";
import {
  deleteDoc,
  duplicateDoc,
  linkDoc,
  renameDoc,
  restoreDoc,
} from "~/lib/actions";
import { describe } from "~/lib/dates";
import { openFile } from "~/lib/files";
import { useStore } from "~/lib/store";
import type { Doc, Lang } from "~/lib/types";
import { navigate, useSearchParams } from "~/router";

/** The editor's top bar: back, panels, name, language, history, actions, print. */
export function EditorHeader({
  doc,
  readOnly,
  phone,
  reviewing,
  onLang,
  history,
  save,
  contentOpen,
  onContent,
  assistantOpen,
  onAssistant,
}: {
  doc: Doc;
  readOnly: boolean;
  phone: boolean;
  reviewing: boolean;
  onLang: (lang: Lang) => void;
  history: {
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
  };
  /** Writes what is being typed, before the document is copied or left. */
  save: () => void;
  contentOpen: boolean;
  onContent: (open: boolean) => void;
  assistantOpen: boolean;
  onAssistant: (open: boolean) => void;
}) {
  const store = useStore();
  const params = useSearchParams();
  const [title, setTitle] = useState(doc.title);
  const [linking, setLinking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Renamed elsewhere, or trimmed: the field shows the name kept.
  useEffect(() => setTitle(doc.title), [doc.title]);
  const rename = () => {
    const next = title.trim();
    if (!next) setTitle(doc.title);
    else if (next !== doc.title) attempt(() => renameDoc(doc.id, next));
  };
  const application = store.applications.find(
    (a) => a.id === doc.applicationId,
  );
  const back =
    params.get("from") === "documents"
      ? { href: "/documents", label: t("Documents", "Documents") }
      : application
        ? { href: `/applications/${application.id}`, label: application.company }
        : { href: "/documents", label: t("Documents", "Documents") };
  const remove = () =>
    attempt(() => {
      const removed = deleteDoc(doc.id);
      navigate(back.href);
      undoToast(
        t(`« ${doc.title} » supprimé`, `"${doc.title}" deleted`),
        () => restoreDoc(removed),
      );
    });
  // A sent document stays with its application.
  const applications = store.applications
    .filter((a) => !doc.sentAt || a.id === doc.applicationId)
    .sort(
      (a, b) =>
        Number(b.status === "preparing") - Number(a.status === "preparing") ||
        b.updatedAt.localeCompare(a.updatedAt),
    );
  const print = () => {
    save();
    navigate(`/print/${doc.id}`);
  };

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-2 sm:gap-3 sm:px-4">
        <ButtonLink
          href={back.href}
          variant="ghost"
          icon="arrowLeft"
          className="max-w-44 min-w-0"
        >
          <span className="truncate max-sm:sr-only">{back.label}</span>
        </ButtonLink>
        {!readOnly && (
          <Button
            icon="sliders"
            variant="secondary"
            aria-pressed={contentOpen}
            onClick={() => onContent(!contentOpen)}
            className={cn(
              "max-sm:hidden",
              contentOpen && "border-accent bg-accent-soft",
            )}
          >
            {t("Contenu", "Content")}
          </Button>
        )}
        <span className="h-5 w-px bg-line max-sm:hidden" />
        <input
          value={title}
          disabled={readOnly || phone}
          aria-label={t("Nom du document", "Document name")}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) =>
            e.key === "Enter" && (e.target as HTMLInputElement).blur()
          }
          className="h-8 min-w-0 max-w-lg flex-1 rounded-md bg-transparent px-2 font-semibold hover:bg-hover focus:bg-surface focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:hover:bg-transparent"
        />

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Segmented
            size="sm"
            label={t("Langue du document", "Document language")}
            value={doc.lang}
            onChange={onLang}
            options={[
              { value: "fr", label: "FR", title: t("Français", "French") },
              { value: "en", label: "EN", title: t("Anglais", "English") },
            ]}
            className={cn(
              readOnly || reviewing ? "pointer-events-none opacity-60" : "",
              "max-sm:hidden",
            )}
          />
          {!readOnly && (
            <div className="flex items-center max-sm:hidden">
              <IconButton
                icon="undo"
                label={t("Annuler (Ctrl+Z)", "Undo (Ctrl+Z)")}
                onClick={history.undo}
                disabled={!history.canUndo || reviewing}
              />
              <IconButton
                icon="redo"
                label={t("Rétablir (Ctrl+Y)", "Redo (Ctrl+Y)")}
                onClick={history.redo}
                disabled={!history.canRedo || reviewing}
              />
            </div>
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
                <MenuItem
                  icon="copy"
                  hint={
                    readOnly
                      ? t("Une copie modifiable", "An editable copy")
                      : undefined
                  }
                  onSelect={() => {
                    close();
                    save();
                    attempt(() => {
                      navigate(`/editor/${duplicateDoc(doc.id)}`);
                      toast(t("Copie créée", "Copy created"));
                    });
                  }}
                >
                  {t("Dupliquer", "Duplicate")}
                </MenuItem>
                {(!readOnly || !doc.applicationId) && (
                  <MenuItem
                    icon="link"
                    onSelect={() => {
                      close();
                      setLinking(true);
                    }}
                  >
                    {doc.applicationId
                      ? t("Changer de candidature", "Change application")
                      : t("Lier à une candidature", "Link to an application")}
                  </MenuItem>
                )}
                <MenuSeparator />
                <MenuItem
                  icon="trash"
                  danger
                  onSelect={() => {
                    close();
                    if (doc.sentAt) setConfirmDelete(true);
                    else remove();
                  }}
                >
                  {t("Supprimer", "Delete")}
                </MenuItem>
              </>
            )}
          </Popover>
          {!readOnly && (
            <Button
              icon="sparkles"
              variant="secondary"
              aria-pressed={assistantOpen}
              onClick={() => onAssistant(!assistantOpen)}
              className={cn(
                "max-sm:hidden",
                assistantOpen && "border-accent bg-accent-soft",
              )}
            >
              {t("Assistant", "Assistant")}
            </Button>
          )}
          <Button variant="primary" icon="print" onClick={print}>
            <span className="max-sm:hidden">
              {t("Imprimer / PDF", "Print / PDF")}
            </span>
            <span className="sm:hidden">PDF</span>
          </Button>
        </div>
      </header>

      <LinkDialog
        key={linking ? "open" : "closed"}
        open={linking}
        onClose={() => setLinking(false)}
        current={doc.applicationId}
        applications={applications.map((a) => ({
          id: a.id,
          label: `${a.company}${a.position ? ` · ${a.position}` : ""}`,
        }))}
        onLink={(applicationId) => {
          save();
          linkDoc(doc.id, applicationId);
          setLinking(false);
          toast(
            applicationId
              ? t(
                  "Document lié à la candidature",
                  "Document linked to the application",
                )
              : t("Document détaché", "Document unlinked"),
          );
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t("Supprimer ce document envoyé ?", "Delete this sent document?")}
        message={t(
          `« ${doc.title} » a été figé lors de l'envoi. Le supprimer retire aussi son PDF lié.`,
          `"${doc.title}" was frozen when sent. Deleting it also removes its linked PDF record.`,
        )}
        confirmLabel={t("Supprimer", "Delete")}
        danger
        onConfirm={remove}
      />
    </>
  );
}

/** Under the header of a sent document: it stays as it was. */
export function SentBanner({ doc }: { doc: Doc }) {
  const store = useStore();
  const sentPdf = store.files.find(
    (f) => f.documentId === doc.id && f.role === "sent" && f.sha,
  );
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-line bg-sunken px-4 py-2 text-ink-2">
      <Icon name="lock" size="sm" />
      {t(
        `Envoyé le ${describe(doc.sentAt, false)} : ce document reste tel quel.`,
        `Sent on ${describe(doc.sentAt, false)}: this document stays as it was.`,
      )}
      {sentPdf && (
        <Button
          size="sm"
          icon="external"
          onClick={() => openFile(sentPdf).catch(toastError)}
        >
          {t("Ouvrir le PDF envoyé", "Open the PDF sent")}
        </Button>
      )}
      <Button
        size="sm"
        icon="copy"
        onClick={() =>
          attempt(() => navigate(`/editor/${duplicateDoc(doc.id)}`))
        }
      >
        {t("Repartir de ce document", "Start from this document")}
      </Button>
    </div>
  );
}

function LinkDialog({
  open,
  onClose,
  current,
  applications,
  onLink,
}: {
  open: boolean;
  onClose: () => void;
  current: string | null;
  applications: { id: string; label: string }[];
  onLink: (applicationId: string | null) => void;
}) {
  const [value, setValue] = useState(current ?? "");
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("Lier à une candidature", "Link to an application")}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button
            variant="primary"
            onClick={() => attempt(() => onLink(value || null))}
          >
            {t("Enregistrer", "Save")}
          </Button>
        </>
      }
    >
      <Select
        value={value}
        aria-label={t("Candidature", "Application")}
        onChange={(e) => setValue(e.target.value)}
      >
        <option value="">{t("Aucune candidature", "No application")}</option>
        {applications.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </Select>
    </Dialog>
  );
}
