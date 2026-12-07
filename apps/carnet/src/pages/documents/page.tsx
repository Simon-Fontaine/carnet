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
import styles from "./documents.module.css";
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
        className={styles.renameInput}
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
    <div className={styles.templateCard}>
      <Link href={`/editor/${doc.id}`} className={styles.thumbLink}>
        <DocThumb doc={doc} store={store} fluid />
      </Link>
      <div className={styles.templateFooter}>
        <Link href={`/editor/${doc.id}`} className={styles.templateLink}>
          <span className={styles.templateTitle}>{doc.title}</span>
          <div className={styles.templateMeta}>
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
              className={styles.moreBtn}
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
        <div className={styles.searchRow}>
          <label className={styles.searchWrap}>
            <span className="sr-only">{t("common.search")}</span>
            <Icon name="search" size="sm" className={styles.searchIcon} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("common.search")}
              className={styles.searchInput}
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
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>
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
                <div className={styles.templatesGrid}>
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
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>
                {t("documents.byApplication")}
              </h2>
              {byApplication.length === 0 ? (
                <Empty compact title={t("documents.cvsAndLettersMadeFrom")} />
              ) : (
                <ul className={styles.appList}>
                  {byApplication.map(({ application, docs }) => (
                    <li key={application.id} className={styles.appRow}>
                      <Link
                        href={`/applications/${application.id}`}
                        className={styles.appLink}
                      >
                        <div className={styles.appCompany}>
                          {application.company}
                        </div>
                        <div className={styles.appPosition}>
                          {application.position}
                        </div>
                      </Link>
                      <div className={styles.docChips}>
                        {docs.map((doc) => (
                          <Link
                            key={doc.id}
                            href={`/editor/${doc.id}?from=documents`}
                            className={styles.docChip}
                          >
                            <Icon
                              name={doc.sentAt ? "lock" : "pen"}
                              size="sm"
                              className={styles.faint}
                            />
                            {kindName(doc.kind)}
                            <span className={styles.faint}>
                              {doc.lang.toUpperCase()}
                            </span>
                          </Link>
                        ))}
                      </div>
                      <div className={styles.appDate}>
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
