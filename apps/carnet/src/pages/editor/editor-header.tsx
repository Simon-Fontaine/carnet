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
import { useMedia } from "~/lib/media";
import type { Pagination } from "~/lib/paginate";
import { shortcuts } from "~/lib/shortcuts";
import { useStore } from "~/lib/store";
import { type Doc, fileDocumentId, isSentFile, type Lang } from "~/lib/types";
import { navigate, useSearchParams } from "~/router";
import styles from "./editor.module.css";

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
      styles.switcherBtn,
      active ? styles.switcherBtnActive : missing && styles.switcherBtnMissing,
    );

  return (
    <fieldset
      aria-label={t("editor.switchDocument")}
      className={cn(styles.switcher, className)}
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
    <span className={cn(styles.pageFit, warn && styles.pageFitWarn, className)}>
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
  // The panel switches show their names from 80rem (.toggleLabel); below,
  // they are icons whose name shows on hover, like the icon buttons beside them.
  const named = useMedia("(min-width: 80rem)");
  const hint = (label: string) => (named ? undefined : label);

  return (
    <>
      <header className={styles.header}>
        <ButtonLink
          href={back.href}
          variant="ghost"
          icon="arrowLeft"
          className={styles.backBtn}
        >
          <span className={styles.backLabel}>{back.label}</span>
        </ButtonLink>
        {!readOnly && (
          <Button
            icon="sliders"
            variant="secondary"
            aria-pressed={contentOpen && leftTab === "content"}
            onClick={() => toggleLeft("content")}
            title={hint(t("editor.content"))}
            className={cn(
              styles.panelBtnCompact,
              contentOpen && leftTab === "content" && styles.panelBtnActive,
            )}
          >
            <span className={styles.toggleLabel}>{t("editor.content")}</span>
          </Button>
        )}
        {application && (
          <Button
            icon="applications"
            variant="secondary"
            aria-pressed={contentOpen && leftTab === "offer"}
            onClick={() => toggleLeft("offer")}
            title={hint(t("editor.offer"))}
            className={cn(
              styles.panelBtnCompact,
              styles.hideLg,
              contentOpen && leftTab === "offer" && styles.panelBtnActive,
            )}
          >
            <span className={styles.toggleLabel}>{t("editor.offer")}</span>
          </Button>
        )}
        {application && (
          <DocKindSwitcher
            doc={doc}
            readOnly={readOnly}
            siblings={siblings}
            onSwitch={onSwitchDoc}
            onCreate={onCreateCounterpart}
            className={styles.hideLg}
          />
        )}
        <span className={styles.divider} />
        <input
          value={title}
          disabled={readOnly}
          aria-label={t("editor.documentName")}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={rename}
          onKeyDown={(e) =>
            e.key === "Enter" && (e.target as HTMLInputElement).blur()
          }
          className={styles.titleInput}
        />

        <div className={styles.headerRight}>
          <PageFitBadge pagination={pagination} className={styles.hideLg} />
          <LangPicker
            compact
            label={t("editor.documentLanguage")}
            value={doc.lang}
            options={profileLanguages(store.profile)}
            disabled={readOnly || reviewing}
            onChange={onLang}
            className={styles.hideSm}
          />
          {!readOnly && (
            <div className={styles.historyGroup}>
              <IconButton
                icon="undo"
                label={t("editor.undoKeys", { keys: shortcuts.undo })}
                onClick={history.undo}
                disabled={!history.canUndo || reviewing}
              />
              <IconButton
                icon="redo"
                label={t("editor.redoKeys", { keys: shortcuts.redo })}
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
                  <div className={styles.showSmOnly}>
                    <div className={styles.mobileMenuRow}>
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
                      <div className={styles.inlineFlex}>
                        <IconButton
                          icon="undo"
                          size="sm"
                          label={t("editor.undoKeys", { keys: shortcuts.undo })}
                          onClick={() => {
                            close();
                            history.undo();
                          }}
                          disabled={!history.canUndo || reviewing}
                        />
                        <IconButton
                          icon="redo"
                          size="sm"
                          label={t("editor.redoKeys", { keys: shortcuts.redo })}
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
                  {t("editor.quickPrint", { keys: shortcuts.print })}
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
              title={hint(t("nav.assistant"))}
              className={cn(
                styles.panelBtnCompact,
                assistantOpen && styles.panelBtnActive,
              )}
            >
              <span className={styles.toggleLabel}>{t("nav.assistant")}</span>
            </Button>
          )}
          <Button variant="primary" icon="print" onClick={() => print(false)}>
            <span className={styles.hideSm}>{t("common.printPdf")}</span>
            <span className={styles.showSmOnly}>PDF</span>
          </Button>
        </div>
      </header>

      {showMobileStrip && (
        <div className={styles.mobileStrip}>
          <div className={styles.mobileStripLeft}>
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
                    ? styles.mobileOfferActive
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
    <div className={styles.sentBanner}>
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
