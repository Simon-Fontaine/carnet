import { cn } from "@carnet/core/cn";
import { profileLanguages } from "@carnet/core/profile";
import { useEffect, useState } from "react";
import { Icon } from "~/components/icons";
import { LangPicker } from "~/components/lang-select";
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
import { Button, ButtonLink, IconButton, Select } from "~/components/ui";
import { t, tPlural } from "~/i18n";
import {
  deleteDoc,
  duplicateDoc,
  linkDoc,
  renameDoc,
  restoreDoc,
} from "~/lib/actions";
import { describe } from "~/lib/dates";
import { openFile } from "~/lib/files";
import type { Pagination } from "~/lib/paginate";
import { useStore } from "~/lib/store";
import { type Doc, fileDocumentId, isSentFile, type Lang } from "~/lib/types";
import { navigate, useSearchParams } from "~/router";

/** Compact CV | Letter pill pair when the document belongs to an application. */
function DocKindSwitcher({
  doc,
  readOnly,
  siblings,
  onSwitch,
  onCreate,
  className,
}: {
  doc: Doc;
  readOnly: boolean;
  siblings: { cv: Doc | null; letter: Doc | null };
  onSwitch: (id: string) => void;
  onCreate: (kind: "cv" | "letter") => void;
  className?: string;
}) {
  const showCv = doc.kind === "cv" || Boolean(siblings.cv) || !readOnly;
  const showLetter =
    doc.kind === "letter" || Boolean(siblings.letter) || !readOnly;
  if (!showCv || !showLetter) return null;

  const pick = (kind: "cv" | "letter") => {
    if (doc.kind === kind) return;
    const target = kind === "cv" ? siblings.cv : siblings.letter;
    if (target) onSwitch(target.id);
    else if (!readOnly) onCreate(kind);
  };

  const itemClass = (active: boolean, missing: boolean) =>
    cn(
      "inline-flex h-6 items-center gap-1 rounded-xs px-2 text-xs font-medium transition-colors",
      active
        ? "bg-surface text-ink shadow-sm"
        : missing
          ? "text-ink-3 hover:text-ink"
          : "text-ink-2 hover:text-ink",
    );

  return (
    <fieldset
      aria-label={t("editor.switchDocument")}
      className={cn(
        "inline-flex shrink-0 items-center rounded-md border border-line bg-sunken p-0.5",
        className,
      )}
    >
      <button
        type="button"
        aria-current={doc.kind === "cv" ? "page" : undefined}
        title={
          doc.kind !== "cv" && !siblings.cv ? t("editor.createCv") : undefined
        }
        onClick={() => pick("cv")}
        className={itemClass(doc.kind === "cv", !siblings.cv)}
      >
        {doc.kind !== "cv" && !siblings.cv && <Icon name="plus" size="xs" />}
        CV
      </button>
      <button
        type="button"
        aria-current={doc.kind === "letter" ? "page" : undefined}
        title={
          doc.kind !== "letter" && !siblings.letter
            ? t("editor.createLetter")
            : undefined
        }
        onClick={() => pick("letter")}
        className={itemClass(doc.kind === "letter", !siblings.letter)}
      >
        {doc.kind !== "letter" && !siblings.letter && (
          <Icon name="plus" size="xs" />
        )}
        {t("documents.letter")}
      </button>
    </fieldset>
  );
}

function PageFitBadge({
  pagination,
  className,
}: {
  pagination: Pagination;
  className?: string;
}) {
  const warn = pagination.pages > 1 || pagination.over;
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs whitespace-nowrap tabular-nums",
        warn ? "bg-amber-soft font-medium text-amber" : "bg-sunken text-ink-3",
        className,
      )}
    >
      {warn && <Icon name="warning" size="xs" />}
      {tPlural("editor.pageCount", pagination.pages)}
    </span>
  );
}

/** The editor's top bar: back, panels, switcher, name, page-fit, language, history, actions, print. */
export function EditorHeader({
  doc,
  readOnly,
  reviewing,
  pagination,
  siblings,
  onSwitchDoc,
  onCreateCounterpart,
  onLang,
  history,
  save,
  contentOpen,
  leftTab,
  onContent,
  onLeftTab,
  assistantOpen,
  onAssistant,
}: {
  doc: Doc;
  readOnly: boolean;
  reviewing: boolean;
  pagination: Pagination;
  siblings: { cv: Doc | null; letter: Doc | null };
  onSwitchDoc: (id: string) => void;
  onCreateCounterpart: (kind: "cv" | "letter") => void;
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
  leftTab: "content" | "offer";
  onContent: (open: boolean) => void;
  onLeftTab: (tab: "content" | "offer") => void;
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
      ? { href: "/documents", label: t("nav.documents") }
      : application
        ? {
            href: `/applications/${application.id}`,
            label: application.company,
          }
        : { href: "/documents", label: t("nav.documents") };
  const remove = () =>
    attempt(() => {
      const removed = deleteDoc(doc.id);
      navigate(back.href);
      undoToast(t("documents.deleted", { title: doc.title }), () =>
        restoreDoc(removed),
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
  const print = (auto = false) => {
    save();
    navigate(`/print/${doc.id}${auto ? "?auto=1" : ""}`);
  };

  const toggleLeft = (tab: "content" | "offer") => {
    if (contentOpen && leftTab === tab) {
      onContent(false);
    } else {
      onLeftTab(tab);
      onContent(true);
    }
  };

  const showMobileStrip = Boolean(
    application || pagination.pages > 1 || pagination.over,
  );

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-2 sm:gap-2.5 sm:px-4">
        <ButtonLink
          href={back.href}
          variant="ghost"
          icon="arrowLeft"
          className="max-w-44 min-w-0 max-sm:px-2"
        >
          <span className="truncate max-sm:sr-only">{back.label}</span>
        </ButtonLink>
        {!readOnly && (
          <Button
            icon="sliders"
            variant="secondary"
            aria-pressed={contentOpen && leftTab === "content"}
            onClick={() => toggleLeft("content")}
            className={cn(
              "max-sm:px-2",
              contentOpen &&
                leftTab === "content" &&
                "border-accent bg-accent-soft",
            )}
          >
            <span className="max-sm:sr-only">{t("editor.content")}</span>
          </Button>
        )}
        {application && (
          <Button
            icon="applications"
            variant="secondary"
            aria-pressed={contentOpen && leftTab === "offer"}
            onClick={() => toggleLeft("offer")}
            className={cn(
              "max-md:hidden",
              contentOpen &&
                leftTab === "offer" &&
                "border-accent bg-accent-soft",
            )}
          >
            {t("editor.offer")}
          </Button>
        )}
        {application && (
          <DocKindSwitcher
            doc={doc}
            readOnly={readOnly}
            siblings={siblings}
            onSwitch={onSwitchDoc}
            onCreate={onCreateCounterpart}
            className="max-md:hidden"
          />
        )}
        <span className="h-5 w-px bg-line max-sm:hidden" />
        <input
          value={title}
          disabled={readOnly}
          aria-label={t("editor.documentName")}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) =>
            e.key === "Enter" && (e.target as HTMLInputElement).blur()
          }
          className="h-8 min-w-0 max-w-lg flex-1 rounded-md border border-transparent bg-transparent px-2 font-semibold hover:bg-hover focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/25 focus:outline-none disabled:hover:bg-transparent"
        />

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <PageFitBadge pagination={pagination} className="max-lg:hidden" />
          <LangPicker
            compact
            label={t("editor.documentLanguage")}
            value={doc.lang}
            options={profileLanguages(store.profile)}
            disabled={readOnly || reviewing}
            onChange={onLang}
            className="max-sm:hidden"
          />
          {!readOnly && (
            <div className="flex items-center max-sm:hidden">
              <IconButton
                icon="undo"
                label={t("editor.undoCtrlZ")}
                onClick={history.undo}
                disabled={!history.canUndo || reviewing}
              />
              <IconButton
                icon="redo"
                label={t("editor.redoCtrlY")}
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
                label={t("common.moreActions")}
                {...props}
              />
            )}
          >
            {(close) => (
              <>
                {!readOnly && (
                  <div className="sm:hidden">
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                      <LangPicker
                        compact
                        align="start"
                        label={t("editor.documentLanguage")}
                        value={doc.lang}
                        options={profileLanguages(store.profile)}
                        disabled={reviewing}
                        onChange={(next) => {
                          close();
                          onLang(next);
                        }}
                      />
                      <div className="flex items-center">
                        <IconButton
                          icon="undo"
                          size="sm"
                          label={t("editor.undoCtrlZ")}
                          onClick={() => {
                            close();
                            history.undo();
                          }}
                          disabled={!history.canUndo || reviewing}
                        />
                        <IconButton
                          icon="redo"
                          size="sm"
                          label={t("editor.redoCtrlY")}
                          onClick={() => {
                            close();
                            history.redo();
                          }}
                          disabled={!history.canRedo || reviewing}
                        />
                      </div>
                    </div>
                    <MenuSeparator />
                  </div>
                )}
                <MenuItem
                  icon="print"
                  onSelect={() => {
                    close();
                    print(true);
                  }}
                >
                  {t("editor.quickPrint")}
                </MenuItem>
                <MenuItem
                  icon="copy"
                  hint={readOnly ? t("editor.anEditableCopy") : undefined}
                  onSelect={() => {
                    close();
                    save();
                    attempt(() => {
                      navigate(`/editor/${duplicateDoc(doc.id)}`);
                      toast(t("documents.copyCreated"));
                    });
                  }}
                >
                  {t("documents.duplicate")}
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
                      ? t("editor.changeApplication")
                      : t("editor.linkToAnApplication")}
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
                  {t("common.delete")}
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
                "max-sm:px-2",
                assistantOpen && "border-accent bg-accent-soft",
              )}
            >
              <span className="max-sm:sr-only">{t("nav.assistant")}</span>
            </Button>
          )}
          <Button variant="primary" icon="print" onClick={() => print(false)}>
            <span className="max-sm:hidden">{t("common.printPdf")}</span>
            <span className="sm:hidden">PDF</span>
          </Button>
        </div>
      </header>

      {showMobileStrip && (
        <div className="flex items-center justify-between gap-2 border-b border-line bg-bg/70 px-3 py-1.5 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            {application && (
              <DocKindSwitcher
                doc={doc}
                readOnly={readOnly}
                siblings={siblings}
                onSwitch={onSwitchDoc}
                onCreate={onCreateCounterpart}
              />
            )}
            {application && (
              <Button
                size="sm"
                variant="ghost"
                icon="applications"
                aria-pressed={contentOpen && leftTab === "offer"}
                onClick={() => toggleLeft("offer")}
                className={
                  contentOpen && leftTab === "offer"
                    ? "bg-accent-soft text-accent"
                    : undefined
                }
              >
                {t("editor.offer")}
              </Button>
            )}
          </div>
          <PageFitBadge pagination={pagination} />
        </div>
      )}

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
              ? t("editor.documentLinkedToTheApplication")
              : t("editor.documentUnlinked"),
          );
        }}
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
    </>
  );
}

/** Under the header of a sent document: it stays as it was. */
export function SentBanner({ doc }: { doc: Doc }) {
  const store = useStore();
  const sentPdf = store.files.find(
    (f) => fileDocumentId(f) === doc.id && isSentFile(f) && Boolean(f.sha),
  );
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-line bg-sunken px-4 py-2 text-ink-2">
      <Icon name="lock" size="sm" />
      {t("editor.sentOnThisDocumentStays", {
        sentAt: describe(doc.sentAt, false),
      })}
      {sentPdf && (
        <Button
          size="sm"
          icon="external"
          onClick={() => openFile(sentPdf).catch(toastError)}
        >
          {t("editor.openThePdfSent")}
        </Button>
      )}
      <Button
        size="sm"
        icon="copy"
        onClick={() =>
          attempt(() => navigate(`/editor/${duplicateDoc(doc.id)}`))
        }
      >
        {t("editor.startFromThisDocument")}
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
      title={t("editor.linkToAnApplication")}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="primary"
            onClick={() => attempt(() => onLink(value || null))}
          >
            {t("common.save")}
          </Button>
        </>
      }
    >
      <Select
        value={value}
        aria-label={t("common.application")}
        onChange={(e) => setValue(e.target.value)}
      >
        <option value="">{t("editor.noApplication")}</option>
        {applications.map((a) => (
          <option key={a.id} value={a.id}>
            {a.label}
          </option>
        ))}
      </Select>
    </Dialog>
  );
}
