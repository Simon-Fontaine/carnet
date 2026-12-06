/**
 * Restoring: choose a backup (.zip) or a carnet.json or a profile, see what
 * it holds, confirm, and undo within a few seconds if it was the wrong one.
 * Used by Réglages and by the welcome page.
 */
import { type ReactNode, useRef, useState, useTransition } from "react";
import { t } from "~/i18n";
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
import { useStore } from "~/lib/store";
import { navigate } from "~/router";
import { Icon } from "./icons";
import { Dialog, toast, toastError, undoToast } from "./overlays";
import { Button } from "./ui";

const count = (n: number, fr: [string, string], en: [string, string]) =>
  `${n} ${t(n > 1 ? fr[1] : fr[0], n === 1 ? en[0] : en[1])}`;

export function describeIncoming(incoming: Incoming): string {
  if (incoming.kind === "profile")
    return t(
      `Le profil de ${incoming.profile.name}. Il remplace votre profil ; vos candidatures et documents ne changent pas.`,
      `${incoming.profile.name}'s profile. It replaces your profile; your applications and documents don't change.`,
    );
  const s = incoming.store;
  return [
    count(
      s.applications.length,
      ["candidature", "candidatures"],
      ["application", "applications"],
    ),
    count(
      s.activities.length,
      ["démarche", "démarches"],
      ["activity", "activities"],
    ),
    count(
      s.documents.length,
      ["document", "documents"],
      ["document", "documents"],
    ),
    count(incoming.blobs.size, ["fichier", "fichiers"], ["file", "files"]),
  ].join(", ");
}

/** The details worth knowing before replacing everything. */
export function IncomingDetails({ incoming }: { incoming: Incoming }) {
  const notes: string[] = [];
  if (incoming.kind === "data") {
    if (incoming.missing)
      notes.push(
        t(
          `${incoming.missing} fichier${incoming.missing > 1 ? "s" : ""} mentionné${incoming.missing > 1 ? "s" : ""} manque${incoming.missing > 1 ? "nt" : ""} : ${incoming.missing > 1 ? "ils seront" : "il sera"} à ajouter de nouveau.`,
          `${incoming.missing} file${incoming.missing > 1 ? "s" : ""} mentioned ${incoming.missing > 1 ? "are" : "is"} missing: ${incoming.missing > 1 ? "they" : "it"} will need adding again.`,
        ),
      );
    notes.push(...incoming.notes);
    if (incoming.store.updatedAt)
      notes.push(
        t(
          `Dernière modification : ${compact(incoming.store.updatedAt.slice(0, 10))}.`,
          `Last change: ${compact(incoming.store.updatedAt.slice(0, 10))}.`,
        ),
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
  label = t("Restaurer une sauvegarde", "Restore a backup"),
  variant = "secondary",
  after = "/",
  profileOnly = false,
  trigger,
}: {
  label?: string;
  variant?: "primary" | "secondary" | "ghost";
  /** Where to go once restored. */
  after?: string;
  /** Only accept a profile JSON file (Profil page). */
  profileOnly?: boolean;
  /** In place of the button: a menu item, say, that calls `choose`. */
  trigger?: (choose: () => void, busy: boolean) => ReactNode;
}) {
  const store = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const [reading, startReading] = useTransition();
  const [applying, startApplying] = useTransition();
  const hasData =
    !store.demo &&
    (store.applications.length > 0 ||
      store.documents.length > 0 ||
      Boolean(store.profile.name));

  const pick = (file: File) =>
    startReading(async () => {
      try {
        const read = await readIncoming(file);
        if (profileOnly && read.kind !== "profile") {
          toast(
            t(
              "Ce fichier est une sauvegarde complète de Carnet. Pour tout restaurer, passez par Réglages → Vos données.",
              "This file is a full Carnet backup. To restore everything, go to Settings → Your data.",
            ),
            { tone: "error", duration: 10_000 },
          );
          return;
        }
        setIncoming(read);
      } catch (error) {
        if (error instanceof ImportError)
          toast(
            <span>
              {t(
                "Impossible de restaurer ce fichier : ",
                "This file can't be restored: ",
              )}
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
        const before = await applyIncoming(incoming);
        const kind = incoming.kind;
        void askPersistence().catch(() => {});
        setIncoming(null);
        navigate(kind === "profile" && after === "/" ? "/profile" : after);
        undoToast(
          kind === "profile"
            ? t("Profil importé", "Profile imported")
            : t("Sauvegarde restaurée", "Backup restored"),
          () => void undoIncoming(before).catch(toastError),
        );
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
            ? t("Importer ce profil ?", "Import this profile?")
            : t("Restaurer cette sauvegarde ?", "Restore this backup?")
        }
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIncoming(null)}>
              {t("Annuler", "Cancel")}
            </Button>
            <Button variant="primary" busy={applying} onClick={apply}>
              {incoming?.kind === "profile"
                ? t("Importer", "Import")
                : t("Restaurer", "Restore")}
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
                  {t(
                    "Tout ce qui est dans ce navigateur sera remplacé.",
                    "Everything in this browser will be replaced.",
                  )}
                </p>
                <Button
                  size="sm"
                  icon="download"
                  onClick={() => downloadBackup().catch(toastError)}
                  className="self-start"
                >
                  {t(
                    "Sauvegarder l'état actuel d'abord",
                    "Back up the current state first",
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}
