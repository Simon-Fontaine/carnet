import { useState } from "react";
import { Icon } from "~/components/icons";
import {
  attempt,
  ConfirmDialog,
  Dialog,
  MenuItem,
  MenuSeparator,
  Popover,
  toast,
  undoToast,
} from "~/components/overlays";
import { Page } from "~/components/shell";
import { DocThumb } from "~/components/thumb";
import {
  Badge,
  Button,
  Empty,
  IconButton,
  Input,
  PageHeader,
} from "~/components/ui";
import { t, uiLang } from "~/i18n";
import {
  createCv,
  deleteDoc,
  duplicateDoc,
  renameDoc,
  restoreDoc,
} from "~/lib/actions";
import { compact, relative, sortKey } from "~/lib/dates";
import { useStore } from "~/lib/store";
import type { Doc } from "~/lib/types";
import { Link, navigate } from "~/router";
import { DocumentsActions, LibrarySection } from "./documents-actions";

function RenameDocDialog({
  doc,
  open,
  onClose,
}: {
  doc: Doc;
  open: boolean;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(doc.title);
  const save = () =>
    attempt(() => {
      renameDoc(doc.id, title);
      onClose();
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("Renommer le document", "Rename document")}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button variant="primary" disabled={!title.trim()} onClick={save}>
            {t("Enregistrer", "Save")}
          </Button>
        </>
      }
    >
      <Input
        autoFocus
        value={title}
        className="w-full"
        onChange={(e) => setTitle(e.target.value)}
        aria-label={t("Titre", "Title")}
        onKeyDown={(e) => e.key === "Enter" && title.trim() && save()}
      />
    </Dialog>
  );
}

function TemplateCard({
  doc,
  store,
  kindLabel,
}: {
  doc: Doc;
  store: ReturnType<typeof useStore>;
  kindLabel: string;
}) {
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = () =>
    attempt(() => {
      const removed = deleteDoc(doc.id);
      undoToast(
        t(`« ${removed.doc.title} » supprimé`, `"${removed.doc.title}" deleted`),
        () => restoreDoc(removed),
      );
    });
  return (
    <div className="group relative flex min-w-0 flex-col gap-2.5">
      <Link
        href={`/editor/${doc.id}`}
        className="block rounded-md transition-transform duration-200 group-hover:-translate-y-0.5"
      >
        <DocThumb doc={doc} store={store} fluid />
      </Link>
      <div className="flex items-start gap-1 px-0.5">
        <Link href={`/editor/${doc.id}`} className="min-w-0 flex-1">
          <span className="block truncate font-medium group-hover:text-accent">
            {doc.title}
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm text-ink-3">
            {doc.sentAt && (
              <Badge tone="grey">
                {t(
                  `Envoyé ${compact(doc.sentAt)}`,
                  `Sent ${compact(doc.sentAt)}`,
                )}
              </Badge>
            )}
            <span>
              {kindLabel} · {doc.lang.toUpperCase()}
            </span>
          </div>
        </Link>
        <Popover
          align="end"
          button={(props) => (
            <IconButton
              icon="more"
              size="sm"
              label={t(`Actions : ${doc.title}`, `Actions: ${doc.title}`)}
              className="-mt-0.5 -mr-1 shrink-0"
              {...props}
            />
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon="pen"
                onSelect={() => {
                  close();
                  setRenaming(true);
                }}
              >
                {t("Renommer", "Rename")}
              </MenuItem>
              <MenuItem
                icon="copy"
                onSelect={() => {
                  close();
                  attempt(() => {
                    const id = duplicateDoc(doc.id);
                    toast(t("Copie créée", "Copy created"));
                    navigate(`/editor/${id}`);
                  });
                }}
              >
                {t("Dupliquer", "Duplicate")}
              </MenuItem>
              <MenuItem
                icon="print"
                onSelect={() => {
                  close();
                  navigate(`/print/${doc.id}?from=documents`);
                }}
              >
                {t("Imprimer / PDF", "Print / PDF")}
              </MenuItem>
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
      </div>
      <RenameDocDialog
        key={renaming ? "open" : "closed"}
        doc={doc}
        open={renaming}
        onClose={() => setRenaming(false)}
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
    </div>
  );
}

export default function DocumentsPage() {
  const store = useStore();
  const templates = store.documents
    .filter((d) => !d.applicationId)
    .sort((a, b) =>
      a.kind !== b.kind
        ? a.kind === "cv"
          ? -1
          : 1
        : b.updatedAt.localeCompare(a.updatedAt),
    );
  const byApplication = store.applications
    .map((application) => ({
      application,
      docs: store.documents
        .filter((d) => d.applicationId === application.id)
        .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "cv" ? -1 : 1)),
    }))
    .filter((row) => row.docs.length > 0)
    .sort((a, b) => {
      const draftA = a.docs.some((d) => !d.sentAt);
      const draftB = b.docs.some((d) => !d.sentAt);
      if (draftA !== draftB) return draftA ? -1 : 1;
      return sortKey(b.application.appliedOn).localeCompare(
        sortKey(a.application.appliedOn),
      );
    });
  const library = store.files.filter((f) => f.role === "library");
  const kindName = (kind: "cv" | "letter") =>
    kind === "cv" ? "CV" : t("Lettre", "Letter");

  return (
    <Page>
      <PageHeader
        title={t("Documents", "Documents")}
        description={t(
          "Un modèle sert de point de départ ; chaque candidature reçoit sa propre copie, figée à l'envoi.",
          "A template is a starting point; each application gets its own copy, frozen when sent.",
        )}
        actions={
          <DocumentsActions
            // Before the first CV, the empty list below offers to create it.
            newCv={store.documents.some((d) => d.kind === "cv")}
            cvTemplates={store.documents
              .filter((d) => d.kind === "cv")
              .sort(
                (a, b) =>
                  Number(Boolean(a.applicationId)) -
                    Number(Boolean(b.applicationId)) ||
                  b.updatedAt.localeCompare(a.updatedAt),
              )
              .map((d) => ({ id: d.id, title: d.title }))}
            letters={store.documents
              .filter((d) => d.kind === "letter")
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
              .map((d) => ({ id: d.id, title: d.title }))}
          />
        }
      />

      <section className="mb-12">
        <h2 className="mb-3 text-md font-semibold">
          {t("Modèles", "Templates")}
        </h2>
        {templates.length === 0 ? (
          <Empty
            icon="documents"
            title={t("Pas encore de modèle", "No template yet")}
            action={
              <Button
                variant="primary"
                icon="plus"
                onClick={() =>
                  attempt(() =>
                    navigate(
                      `/editor/${createCv({
                        lang: uiLang(),
                        title: t("CV principal", "Main CV"),
                      })}`,
                    ),
                  )
                }
              >
                {t("Créer mon premier CV", "Create my first CV")}
              </Button>
            }
          >
            {t(
              "Créez un premier CV à partir de votre profil : il servira de point de départ pour chaque candidature.",
              "Create a first CV from your profile: it will be the starting point for each application.",
            )}
          </Empty>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-5 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]">
            {templates.map((doc) => (
              <TemplateCard
                key={doc.id}
                doc={doc}
                store={store}
                kindLabel={kindName(doc.kind)}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mb-12">
        <h2 className="mb-3 text-md font-semibold">
          {t("Par candidature", "By application")}
        </h2>
        {byApplication.length === 0 ? (
          <Empty
            compact
            title={t(
              "Les CV et lettres créés depuis une candidature apparaîtront ici.",
              "CVs and letters made from an application will appear here.",
            )}
          />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
            {byApplication.map(({ application, docs }) => (
              <li
                key={application.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <Link
                  href={`/applications/${application.id}`}
                  className="min-w-0 flex-1 basis-48"
                >
                  <div className="truncate font-medium hover:text-accent">
                    {application.company}
                  </div>
                  <div className="truncate text-sm text-ink-2">
                    {application.position}
                  </div>
                </Link>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {docs.map((doc) => (
                    <Link
                      key={doc.id}
                      href={`/editor/${doc.id}?from=documents`}
                      className="flex h-7 items-center gap-1.5 rounded-md border border-line px-2.5 text-sm transition-colors hover:border-line-strong hover:bg-bg"
                    >
                      <Icon
                        name={doc.sentAt ? "lock" : "pen"}
                        size="sm"
                        className="text-ink-3"
                      />
                      {kindName(doc.kind)}
                      <span className="text-ink-3">
                        {doc.lang.toUpperCase()}
                      </span>
                    </Link>
                  ))}
                </div>
                <div className="shrink-0 text-sm text-ink-3 sm:w-32 sm:text-right">
                  {application.appliedOn
                    ? t(
                        `envoyée le ${compact(application.appliedOn)}`,
                        `sent on ${compact(application.appliedOn)}`,
                      )
                    : t(
                        `modifiée ${relative(
                          (
                            docs
                              .map((d) => d.updatedAt)
                              .sort()
                              .at(-1) ?? application.updatedAt
                          ).slice(0, 10),
                        )}`,
                        `edited ${relative(
                          (
                            docs
                              .map((d) => d.updatedAt)
                              .sort()
                              .at(-1) ?? application.updatedAt
                          ).slice(0, 10),
                        )}`,
                      )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LibrarySection files={library} />
    </Page>
  );
}
