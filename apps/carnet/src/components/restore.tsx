/**
 * Restoring: choose a backup (.zip) or a carnet.json or a profile, see what
 * it holds, confirm, and undo within a few seconds if it was the wrong one.
 * Used by Réglages and by the welcome page.
 */
import { type ReactNode, useRef, useState, useTransition } from "react";
import { t, tPlural } from "~/i18n";
import {
  applyIncoming,
  downloadBackup,
  ImportError,
  type Incoming,
  readIncoming,
  undoIncoming,
} from "~/lib/backup";
import { compact } from "~/lib/dates";
import { askPersistence } from "~/lib/meta";
import { useStore, useStoreStatus } from "~/lib/store";
import { navigate } from "~/router";
import { Icon } from "./icons";
import { Dialog, toast, toastError, undoToast } from "./overlays";
import { Button } from "./ui";

export function describeIncoming(incoming: Incoming): string {
  if (incoming.kind === "profile")
    return t("restore.sProfileItReplacesYour", { name: incoming.profile.name });
  const s = incoming.store;
  return [
    tPlural("common.count.applications", s.applications.length),
    tPlural("common.count.activities", s.activities.length),
    tPlural("common.count.documents", s.documents.length),
    tPlural("common.count.files", incoming.blobs.size),
  ].join(", ");
}

/** The details worth knowing before replacing everything. */
export function IncomingDetails({ incoming }: { incoming: Incoming }) {
  const notes: string[] = [];
  if (incoming.kind === "data") {
    if (incoming.missing)
      notes.push(tPlural("restore.missingFiles", incoming.missing));
    notes.push(...incoming.notes);
    if (incoming.store.updatedAt)
      notes.push(
        t("restore.lastChange", {
          compact: compact(incoming.store.updatedAt.slice(0, 10)),
        }),
      );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="font-medium">{describeIncoming(incoming)}</p>
      {notes.length > 0 && (
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-2">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Restaurer une sauvegarde": a button, a file picker and the confirmation. */
export function RestoreButton({
  label = t("restore.restoreABackup"),
  variant = "secondary",
  after = "/",
  profileOnly = false,
  dataOnly = false,
  trigger,
}: {
  label?: string;
  variant?: "primary" | "secondary" | "ghost";
  /** Where to go once restored. */
  after?: string;
  /** Only accept a profile JSON file (Profil page). */
  profileOnly?: boolean;
  /** Only accept a full backup or carnet.json (load recovery screen). */
  dataOnly?: boolean;
  /** In place of the button: a menu item, say, that calls `choose`. */
  trigger?: (choose: () => void, busy: boolean) => ReactNode;
}) {
  const store = useStore();
  const { loadIssues } = useStoreStatus();
  const input = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [reading, startReading] = useTransition();
  const [applying, startApplying] = useTransition();
  const hasData =
    !loadIssues &&
    !store.demo &&
    (store.applications.length > 0 ||
      store.documents.length > 0 ||
      Boolean(store.profile.name));

  const pick = (file: File) =>
    startReading(async () => {
      try {
        const read = await readIncoming(file);
        if (profileOnly && read.kind !== "profile") {
          toast(t("restore.thisFileIsAFull"), {
            tone: "error",
            duration: 10_000,
          });
          return;
        }
        if (dataOnly && read.kind !== "data") {
          toast(t("backup.thisFileIsNotA"), {
            tone: "error",
            duration: 10_000,
          });
          return;
        }
        setIncoming(read);
      } catch (error) {
        if (error instanceof ImportError)
          toast(
            <span>
              {t("restore.thisFileCantBeRestored")}
              {error.issues.slice(0, 3).join(" · ")}
            </span>,
            { tone: "error", duration: 12_000 },
          );
        else toastError(error);
      }
    });

  const apply = () =>
    startApplying(async () => {
      if (!incoming) return;
      try {
        const recovering = Boolean(loadIssues);
        const before = await applyIncoming(incoming);
        const kind = incoming.kind;
        void askPersistence().catch(() => {});
        setIncoming(null);
        navigate(kind === "profile" && after === "/" ? "/profile" : after);
        if (recovering) {
          toast(t("restore.backupRestored"));
        } else {
          undoToast(
            kind === "profile"
              ? t("restore.profileImported")
              : t("restore.backupRestored"),
            () => void undoIncoming(before).catch(toastError),
          );
        }
      } catch (error) {
        toastError(error);
      }
    });

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={
          profileOnly
            ? ".json,application/json"
            : ".zip,.json,application/zip,application/json"
        }
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) pick(file);
        }}
      />
      {trigger ? (
        trigger(() => input.current?.click(), reading)
      ) : (
        <Button
          variant={variant}
          icon="upload"
          busy={reading}
          onClick={() => input.current?.click()}
        >
          {label}
        </Button>
      )}
      <Dialog
        open={Boolean(incoming)}
        onClose={() => setIncoming(null)}
        title={
          incoming?.kind === "profile"
            ? t("restore.importThisProfile")
            : t("restore.restoreThisBackup")
        }
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIncoming(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="primary" busy={applying} onClick={apply}>
              {incoming?.kind === "profile"
                ? t("common.import")
                : t("common.restore")}
            </Button>
          </>
        }
      >
        {incoming && (
          <div className="flex flex-col gap-4">
            <IncomingDetails incoming={incoming} />
            {incoming.kind === "data" && hasData && (
              <div className="flex flex-col gap-2 rounded-md bg-amber-soft px-3 py-2.5 text-sm">
                <p className="flex items-start gap-2">
                  <Icon
                    name="warning"
                    size="sm"
                    className="mt-0.5 shrink-0 text-amber"
                  />
                  {t("restore.everythingInThisBrowserWill")}
                </p>
                <Button
                  size="sm"
                  icon="download"
                  onClick={() => downloadBackup().catch(toastError)}
                  className="self-start"
                >
                  {t("restore.backUpTheCurrentState")}
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
