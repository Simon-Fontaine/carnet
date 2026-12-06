/**
 * Files kept with an application or an activity: what was sent, and proofs.
 * A file can be listed before it is added (the internship evaluation, sent
 * with several applications): adding it once completes every application
 * that lists it.
 */

import { cn } from "@carnet/core/cn";
import { useRef, useState, useTransition } from "react";
import { t } from "~/i18n";
import { deleteFile, renameFile, restoreFile, uploadFile } from "~/lib/actions";
import { downloadFile, openFile } from "~/lib/files";
import type { FileRecord } from "~/lib/types";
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
  return bytes < 1024 * 1024
    ? t(
        `${Math.max(1, Math.round(bytes / 1024))} Ko`,
        `${Math.max(1, Math.round(bytes / 1024))} KB`,
      )
    : t(
        `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`,
        `${(bytes / 1024 / 1024).toFixed(1)} MB`,
      );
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
  const [label, setLabel] = useState(file.label);
  const save = () =>
    attempt(() => {
      renameFile(file.id, label);
      onClose();
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("Renommer", "Rename")}
      description={t(
        "Le fichier s'appellera Prénom_Nom_<nom>.",
        "The file will be named First_Last_<name>.",
      )}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("Annuler", "Cancel")}
          </Button>
          <Button variant="primary" onClick={save}>
            {t("Enregistrer", "Save")}
          </Button>
        </>
      }
    >
      <Input
        autoFocus
        value={label}
        className="w-full"
        onChange={(e) => setLabel(e.target.value)}
        aria-label={t("Nom", "Name")}
        onKeyDown={(e) => e.key === "Enter" && save()}
      />
    </Dialog>
  );
}

function FileRow({ file, waiting }: { file: FileRecord; waiting: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [renaming, setRenaming] = useState(false);
  const toAdd = !file.sha;

  return (
    <li className="group flex items-center gap-3 py-2">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-md",
          toAdd
            ? "border border-dashed border-line-strong text-ink-3"
            : "bg-sunken text-ink-3",
        )}
      >
        <Icon name={toAdd ? "upload" : "link"} size="sm" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{file.label}</div>
        <div className="truncate text-sm text-ink-3">
          {toAdd
            ? waiting > 1
              ? t(
                  `PDF à ajouter, une fois pour ${waiting} candidatures`,
                  `PDF to add, once for ${waiting} applications`,
                )
              : file.documentId
                ? t(
                    "Le PDF envoyé, à ajouter si vous l'avez",
                    "The PDF you sent, to add if you have it",
                  )
                : t("PDF à ajouter", "PDF to add")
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
                  ? t(
                      `Ajouté aux ${count} candidatures`,
                      `Added to ${count} applications`,
                    )
                  : t("Fichier ajouté", "File added"),
              );
            }}
          />
          <Button
            size="sm"
            icon="upload"
            busy={pending}
            onClick={() => input.current?.click()}
          >
            {t("Ajouter le PDF", "Add the PDF")}
          </Button>
        </>
      ) : (
        <IconButton
          icon="external"
          size="sm"
          label={t(`Ouvrir ${file.name}`, `Open ${file.name}`)}
          onClick={() =>
            openFile(file).catch(() =>
              toastError(
                new Error(
                  t(
                    "Ce fichier n'est plus dans ce navigateur. Restaurez une sauvegarde qui le contient.",
                    "This file is no longer in this browser. Restore a backup that has it.",
                  ),
                ),
              ),
            )
          }
        />
      )}
      <Popover
        align="end"
        button={(props) => (
          <IconButton
            icon="more"
            label={t("Plus d'actions", "More actions")}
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
                  downloadFile(file).catch(() =>
                    toastError(
                      new Error(
                        t(
                          "Ce fichier n'est plus dans ce navigateur. Restaurez une sauvegarde qui le contient.",
                          "This file is no longer in this browser. Restore a backup that has it.",
                        ),
                      ),
                    ),
                  );
                }}
              >
                {t("Télécharger", "Download")}
              </MenuItem>
            )}
            {!file.documentId && (
              <MenuItem
                icon="pen"
                onSelect={() => {
                  close();
                  setRenaming(true);
                }}
              >
                {t("Renommer", "Rename")}
              </MenuItem>
            )}
            <MenuItem
              icon="trash"
              danger
              onSelect={() => {
                close();
                attempt(() => {
                  const removed = deleteFile(file.id);
                  undoToast(t("Fichier retiré", "File removed"), () =>
                    restoreFile(removed),
                  );
                });
              }}
            >
              {t("Retirer", "Remove")}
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
  files: FileRecord[];
  /** How many records, in all the data, wait for a file with each label. */
  waitingByLabel: Record<string, number>;
  className?: string;
}) {
  if (!files.length) return null;
  return (
    <ul className={cn("divide-y divide-line", className)}>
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
  label = t("Ajouter un fichier", "Add a file"),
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
                ? t("Pièce ajoutée", "Attachment added")
                : t("Preuve ajoutée", "Proof added"),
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
                hint={t(
                  "CV, lettre, évaluation de stage…",
                  "CV, letter, internship evaluation…",
                )}
                onSelect={() => {
                  close();
                  choose("sent");
                }}
              >
                {t("Une pièce envoyée", "Something you sent")}
              </MenuItem>
              <MenuItem
                icon="done"
                hint={t(
                  "Accusé de réception, e-mail, capture d'écran",
                  "Acknowledgement, e-mail, screenshot",
                )}
                onSelect={() => {
                  close();
                  choose("evidence");
                }}
              >
                {t("Une preuve", "A proof")}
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
