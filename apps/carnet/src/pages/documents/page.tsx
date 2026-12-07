import { useMemo, useState } from "react";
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
import { getStoreIndexes } from "~/lib/indexes";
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
      title={t("documents.renameDocument")}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" disabled={!title.trim()} onClick={save}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <Input
        autoFocus
        value={title}
        className="w-full"
        onChange={(e) => setTitle(e.target.value)}
        aria-label={t("documents.title")}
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
      undoToast(t("documents.deleted", { title: removed.doc.title }), () =>
        restoreDoc(removed),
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
                {t("documents.sent", { sentAt: compact(doc.sentAt) })}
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
              label={t("documents.actions", { title: doc.title })}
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
                {t("common.rename")}
              </MenuItem>
              <MenuItem
                icon="copy"
                onSelect={() => {
                  close();
                  attempt(() => {
                    const id = duplicateDoc(doc.id);
                    toast(t("documents.copyCreated"));
                    navigate(`/editor/${id}`);
                  });
                }}
              >
                {t("documents.duplicate")}
              </MenuItem>
              <MenuItem
                icon="print"
                onSelect={() => {
                  close();
                  navigate(`/print/${doc.id}?from=documents`);
                }}
              >
                {t("common.printPdf")}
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
                {t("common.delete")}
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
        title={t("documents.deleteThisSentDocument")}
        message={t("documents.wasFrozenWhenSentDeleting", { title: doc.title })}
        confirmLabel={t("common.delete")}
        danger
        onConfirm={remove}
      />
    </div>
  );
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const kindName = (kind: "cv" | "letter") =>
  kind === "cv" ? "CV" : t("documents.letter");

export default function DocumentsPage() {
  const store = useStore();
  const indexes = getStoreIndexes(store);
  const [query, setQuery] = useState("");
  const q = fold(query.trim());

  const allTemplates = useMemo(
    () =>
      store.documents
        .filter((d) => !d.applicationId)
        .sort((a, b) =>
          a.kind !== b.kind
            ? a.kind === "cv"
              ? -1
              : 1
            : b.updatedAt.localeCompare(a.updatedAt),
        ),
    [store.documents],
  );
  const allByApplication = useMemo(
    () =>
      store.applications
        .map((application) => ({
          application,
          docs: [
            ...(indexes.documentsByApplication.get(application.id) ?? []),
          ].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "cv" ? -1 : 1)),
        }))
        .filter((row) => row.docs.length > 0)
        .sort((a, b) => {
          const draftA = a.docs.some((d) => !d.sentAt);
          const draftB = b.docs.some((d) => !d.sentAt);
          if (draftA !== draftB) return draftA ? -1 : 1;
          return sortKey(b.application.appliedOn).localeCompare(
            sortKey(a.application.appliedOn),
          );
        }),
    [store.applications, indexes],
  );
  const allLibrary = indexes.libraryFiles;

  const templates = useMemo(
    () =>
      !q
        ? allTemplates
        : allTemplates.filter((d) =>
            fold(`${d.title} ${kindName(d.kind)} ${d.lang}`).includes(q),
          ),
    [allTemplates, q],
  );
  const byApplication = useMemo(
    () =>
      !q
        ? allByApplication
        : allByApplication.filter(({ application, docs }) =>
            fold(
              `${application.company} ${application.position} ${docs.map((d) => `${d.title} ${kindName(d.kind)} ${d.lang}`).join(" ")}`,
            ).includes(q),
          ),
    [allByApplication, q],
  );
  const library = useMemo(
    () =>
      !q
        ? allLibrary
        : allLibrary.filter((f) => fold(`${f.label} ${f.name}`).includes(q)),
    [allLibrary, q],
  );
  const hasAny =
    allTemplates.length > 0 ||
    allByApplication.length > 0 ||
    allLibrary.length > 0;
  const noMatches =
    Boolean(q) &&
    templates.length === 0 &&
    byApplication.length === 0 &&
    library.length === 0;

  return (
    <Page>
      <PageHeader
        title={t("nav.documents")}
        description={t("documents.aTemplateIsAStarting")}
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

      {hasAny && (
        <div className="mb-6 flex justify-end">
          <label className="relative w-full sm:w-64">
            <span className="sr-only">{t("common.search")}</span>
            <Icon
              name="search"
              size="sm"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("common.search")}
              className="h-8 w-full rounded-md border border-line bg-surface pr-2.5 pl-8 text-base shadow-sm transition-colors hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
            />
          </label>
        </div>
      )}

      {noMatches ? (
        <Empty
          icon="search"
          title={t("common.nothingFor", { query: query.trim() })}
          action={
            <Button size="sm" onClick={() => setQuery("")}>
              {t("common.clear")}
            </Button>
          }
        />
      ) : (
        <>
          {(!q || templates.length > 0) && (
            <section className="mb-12">
              <h2 className="mb-3 text-md font-semibold">
                {t("documents.templates")}
              </h2>
              {templates.length === 0 ? (
                <Empty
                  icon="documents"
                  title={t("documents.noTemplateYet")}
                  action={
                    <Button
                      variant="primary"
                      icon="plus"
                      onClick={() =>
                        attempt(() =>
                          navigate(
                            `/editor/${createCv({
                              lang: uiLang(),
                              title: t("documents.mainCv"),
                            })}`,
                          ),
                        )
                      }
                    >
                      {t("documents.createMyFirstCv")}
                    </Button>
                  }
                >
                  {t("documents.createAFirstCvFrom")}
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
          )}

          {(!q || byApplication.length > 0) && (
            <section className="mb-12">
              <h2 className="mb-3 text-md font-semibold">
                {t("documents.byApplication")}
              </h2>
              {byApplication.length === 0 ? (
                <Empty compact title={t("documents.cvsAndLettersMadeFrom")} />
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
                      <div className="shrink-0 text-sm text-ink-3 tabular-nums sm:w-32 sm:text-right">
                        {application.appliedOn
                          ? t("documents.sentOn", {
                              appliedOn: compact(application.appliedOn),
                            })
                          : t("documents.edited", {
                              d: relative(
                                (
                                  docs
                                    .map((d) => d.updatedAt)
                                    .sort()
                                    .at(-1) ?? application.updatedAt
                                ).slice(0, 10),
                              ),
                            })}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {(!q || library.length > 0) && <LibrarySection files={library} />}
        </>
      )}
    </Page>
  );
}
