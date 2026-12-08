/**
 * Files kept with an application or an activity: what was sent, and proofs.
 * A file can be listed before it is added (the internship evaluation, sent
 * with several applications): adding it once completes every application
 * that lists it.
 */

import { cn } from "@carnet/core/cn";
import { useRef, useState, useTransition } from "react";
import { locale, t, tPlural } from "~/i18n";
import {
  addToLibrary,
  deleteFile,
  nameFromLabel,
  renameFile,
  restoreFile,
  uploadFile,
} from "~/lib/actions";
import { downloadFile, openFile } from "~/lib/files";
import { useStore } from "~/lib/store";
import { type FileRecord, fileDocumentId, isLibraryFile } from "~/lib/types";
import styles from "./file-list.module.css";
import { Icon } from "./icons";
import {
  attempt,
  Dialog,
  MenuItem,
  Popover,
  toast,
  toastError,
  undoToast,
} from "./overlays";
import { Button, IconButton, Input } from "./ui";

export function formatSize(bytes: number) {
  if (!bytes) return "";
  const loc = locale();
  if (bytes < 1024 * 1024) {
    const kb = Math.max(1, Math.round(bytes / 1024));
    const num = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 }).format(
      kb,
    );
    return t("fileList.kb", { num });
  }
  const mb = bytes / 1024 / 1024;
  const num = new Intl.NumberFormat(loc, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(mb);
  return t("fileList.mb", { num });
}

function upload(
  file: File,
  fields: Omit<Parameters<typeof uploadFile>[0], "file">,
  start: (fn: () => Promise<void>) => void,
  message: (count: number) => string,
) {
  start(async () => {
    try {
      toast(message(await uploadFile({ file, ...fields })));
    } catch (error) {
      toastError(error);
    }
  });
}

function RenameDialog({
  file,
  open,
  onClose,
}: {
  file: FileRecord;
  open: boolean;
  onClose: () => void;
}) {
  const owner = useStore().profile.name;
  const [label, setLabel] = useState(file.label);
  const name = nameFromLabel(owner, file, label.trim() || file.label);
  const save = () =>
    attempt(() => {
      renameFile(file.id, label);
      onClose();
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("common.rename")}
      description={name && t("fileList.theFileWillBeNamed", { name })}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" disabled={!label.trim()} onClick={save}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <Input
        autoFocus
        value={label}
        className={styles.renameInput}
        onChange={(e) => setLabel(e.target.value)}
        aria-label={t("fileList.name")}
        onKeyDown={(e) => e.key === "Enter" && label.trim() && save()}
      />
    </Dialog>
  );
}

function FileRow({ file, waiting }: { file: FileRecord; waiting: number }) {
  const store = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [renaming, setRenaming] = useState(false);
  const toAdd = !file.sha;
  const canSaveToLibrary =
    !toAdd &&
    !isLibraryFile(file) &&
    !fileDocumentId(file) &&
    !store.files.some((f) => isLibraryFile(f) && f.sha === file.sha);

  return (
    <li className={styles.row}>
      <span data-missing={toAdd ? "" : undefined} className={styles.iconBox}>
        <Icon name={toAdd ? "upload" : "link"} size="sm" />
      </span>
      <div className={styles.body}>
        <div className={styles.label}>{file.label}</div>
        <div className={styles.meta}>
          {toAdd
            ? waiting > 1
              ? tPlural("fileList.pdfToAddForApps", waiting)
              : fileDocumentId(file)
                ? t("fileList.thePdfYouSentTo")
                : t("fileList.pdfToAdd")
            : [file.name, formatSize(file.size)].filter(Boolean).join(" · ")}
        </div>
      </div>
      {toAdd ? (
        <>
          <input
            ref={input}
            type="file"
            hidden
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              e.target.value = "";
              if (!chosen) return;
              upload(chosen, { fillId: file.id }, start, (count) =>
                count > 1
                  ? tPlural("fileList.addedToApps", count)
                  : t("fileList.fileAdded"),
              );
            }}
          />
          <Button
            size="sm"
            icon="upload"
            busy={pending}
            onClick={() => input.current?.click()}
          >
            {t("fileList.addThePdf")}
          </Button>
        </>
      ) : (
        <IconButton
          icon="external"
          size="sm"
          label={t("fileList.open", { name: file.name })}
          onClick={() => void openFile(file).catch(toastError)}
        />
      )}
      <Popover
        align="end"
        button={(props) => (
          <IconButton
            icon="more"
            label={t("common.moreActions")}
            size="sm"
            {...props}
          />
        )}
      >
        {(close) => (
          <>
            {!toAdd && (
              <MenuItem
                icon="download"
                onSelect={() => {
                  close();
                  void downloadFile(file).catch(toastError);
                }}
              >
                {t("fileList.download")}
              </MenuItem>
            )}
            {canSaveToLibrary && (
              <MenuItem
                icon="folder"
                onSelect={() => {
                  close();
                  attempt(() => {
                    const added = addToLibrary(file.id);
                    if (added)
                      undoToast(t("fileList.addedToReusableAttachments"), () =>
                        deleteFile(added.id),
                      );
                  });
                }}
              >
                {t("fileList.keepForFutureSends")}
              </MenuItem>
            )}
            {!fileDocumentId(file) && (
              <MenuItem
                icon="pen"
                onSelect={() => {
                  close();
                  setRenaming(true);
                }}
              >
                {t("common.rename")}
              </MenuItem>
            )}
            <MenuItem
              icon="trash"
              danger
              onSelect={() => {
                close();
                attempt(() => {
                  const removed = deleteFile(file.id);
                  undoToast(t("fileList.fileRemoved"), () =>
                    restoreFile(removed),
                  );
                });
              }}
            >
              {t("common.remove")}
            </MenuItem>
          </>
        )}
      </Popover>
      <RenameDialog
        key={renaming ? "open" : "closed"}
        file={file}
        open={renaming}
        onClose={() => setRenaming(false)}
      />
    </li>
  );
}

export function FileList({
  files,
  waitingByLabel,
  className,
}: {
  files: readonly FileRecord[];
  /** How many records, in all the data, wait for a file with each label. */
  waitingByLabel: Record<string, number>;
  className?: string;
}) {
  if (!files.length) return null;
  return (
    <ul className={cn(styles.list, className)}>
      {files.map((file) => (
        <FileRow
          key={file.id}
          file={file}
          waiting={waitingByLabel[file.label] ?? 1}
        />
      ))}
    </ul>
  );
}

/** "Ajouter un fichier": what was sent, or a proof. */
export function AddFileButton({
  applicationId,
  activityId,
  date,
  label = t("fileList.addAFile"),
}: {
  applicationId?: string;
  activityId?: string;
  date?: string;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const role = useRef<"sent" | "evidence">("evidence");
  const [pending, start] = useTransition();
  const choose = (r: "sent" | "evidence") => {
    role.current = r;
    input.current?.click();
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = "";
          if (!chosen) return;
          upload(
            chosen,
            {
              role: role.current,
              applicationId: applicationId ?? null,
              activityId: activityId ?? null,
              date: date ?? "",
            },
            start,
            () =>
              role.current === "sent"
                ? t("fileList.attachmentAdded")
                : t("fileList.proofAdded"),
          );
        }}
      />
      {applicationId ? (
        <Popover
          button={(props) => (
            <Button
              size="sm"
              variant="ghost"
              icon="plus"
              busy={pending}
              {...props}
            >
              {label}
            </Button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon="send"
                hint={t("fileList.cvLetterInternshipEvaluation")}
                onSelect={() => {
                  close();
                  choose("sent");
                }}
              >
                {t("fileList.somethingYouSent")}
              </MenuItem>
              <MenuItem
                icon="done"
                hint={t("fileList.acknowledgementEMailScreenshot")}
                onSelect={() => {
                  close();
                  choose("evidence");
                }}
              >
                {t("fileList.aProof")}
              </MenuItem>
            </>
          )}
        </Popover>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          icon="plus"
          busy={pending}
          onClick={() => choose("evidence")}
        >
          {label}
        </Button>
      )}
    </>
  );
}
