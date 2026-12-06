/**
 * What needs the visitor's attention whatever the page: demo data, an old
 * backup, the sync folder, a failed save, a new version of Carnet.
 */
import { type ReactNode, useEffect, useState } from "react";
import { t } from "~/i18n";
import { downloadBackup } from "~/lib/backup";
import { addDays, daysBetween, today } from "~/lib/dates";
import { setMeta, useMeta } from "~/lib/meta";
import { useStore } from "~/lib/store";
import {
  keepBrowserVersion,
  reconnect,
  takeFolderVersion,
  undoFolderRestore,
} from "~/lib/sync";
import { navigate } from "~/router";
import { Icon, type IconName } from "./icons";
import { Dialog, toast, toastError, undoToast } from "./overlays";
import { Button } from "./ui";

/** Days without a backup before Carnet reminds the visitor. */
const BACKUP_DAYS = 7;

function Notice({
  icon,
  tone = "default",
  children,
  actions,
}: {
  icon: IconName;
  tone?: "default" | "warning" | "error";
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "error"
          ? "border-b border-red/30 bg-red-soft print:hidden"
          : tone === "warning"
            ? "border-b border-amber/30 bg-amber-soft print:hidden"
            : "border-b border-line bg-sunken print:hidden"
      }
    >
      <div className="mx-auto flex max-w-300 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 lg:px-10">
        <p className="flex min-w-0 flex-1 basis-72 items-start gap-2.5 text-base">
          <Icon
            name={icon}
            className={
              tone === "error"
                ? "mt-0.5 text-red"
                : tone === "warning"
                  ? "mt-0.5 text-amber"
                  : "mt-0.5 text-ink-3"
            }
          />
          <span className="min-w-0">{children}</span>
        </p>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </div>
  );
}

function useWorkerUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const found = (event: Event) =>
      setWaiting((event as CustomEvent<ServiceWorker>).detail);
    window.addEventListener("carnet:update", found);
    return () => window.removeEventListener("carnet:update", found);
  }, []);
  return waiting;
}

function useSaveError() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const failedNow = () => setFailed(true);
    const savedNow = () => setFailed(false);
    window.addEventListener("carnet:save-error", failedNow);
    window.addEventListener("carnet:save-ok", savedNow);
    return () => {
      window.removeEventListener("carnet:save-error", failedNow);
      window.removeEventListener("carnet:save-ok", savedNow);
    };
  }, []);
  return failed;
}

async function run(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    toastError(error);
  }
}

export function Notices() {
  const store = useStore();
  const meta = useMeta();
  const update = useWorkerUpdate();
  const saveFailed = useSaveError();
  const [busy, setBusy] = useState("");
  const [confirmDemo, setConfirmDemo] = useState(false);

  const act = (name: string, action: () => Promise<unknown>) => async () => {
    setBusy(name);
    await run(action);
    setBusy("");
  };

  const notices: ReactNode[] = [];

  if (saveFailed)
    notices.push(
      <Notice
        key="save"
        icon="warning"
        tone="error"
        actions={
          <Button
            size="sm"
            variant="primary"
            icon="download"
            busy={busy === "save-backup"}
            onClick={act("save-backup", downloadBackup)}
          >
            {t("Télécharger une sauvegarde", "Download a backup")}
          </Button>
        }
      >
        {t(
          "Carnet n'a pas pu enregistrer vos dernières modifications dans ce navigateur (espace plein ou navigation privée ?). Téléchargez une sauvegarde pour ne rien perdre.",
          "Carnet couldn't save your latest changes in this browser (storage full, or a private window?). Download a backup so you lose nothing.",
        )}
      </Notice>,
    );

  if (update)
    notices.push(
      <Notice
        key="update"
        icon="sparkles"
        actions={
          <Button
            size="sm"
            variant="primary"
            onClick={() => update.postMessage("skip-waiting")}
          >
            {t("Mettre à jour", "Update")}
          </Button>
        }
      >
        {t(
          "Une nouvelle version de Carnet est prête.",
          "A new version of Carnet is ready.",
        )}
      </Notice>,
    );

  if (store.demo)
    notices.push(
      <Notice
        key="demo"
        icon="sparkles"
        tone="warning"
        actions={
          <Button
            size="sm"
            variant="primary"
            busy={busy === "demo"}
            onClick={() => setConfirmDemo(true)}
          >
            {t("Effacer la démo et commencer", "Clear the demo and start")}
          </Button>
        }
      >
        {t(
          "Vous explorez Carnet avec des données fictives.",
          "You are exploring Carnet with fictional data.",
        )}
      </Notice>,
    );

  const name = `« ${meta.syncName} »`;
  if (meta.syncState === "permission")
    notices.push(
      <Notice
        key="sync"
        icon="folder"
        tone="warning"
        actions={
          <Button
            size="sm"
            variant="primary"
            busy={busy === "sync"}
            onClick={act("sync", async () => {
              if (!(await reconnect()))
                toast(t("Accès non autorisé.", "Access not allowed."), {
                  tone: "error",
                });
            })}
          >
            {t("Reconnecter", "Reconnect")}
          </Button>
        }
      >
        {t(
          `Le navigateur demande votre accord pour continuer à sauvegarder vos données dans le dossier ${name}.`,
          `The browser asks for your permission to keep backing up your data to the folder "${meta.syncName}".`,
        )}
      </Notice>,
    );

  if (meta.syncState === "conflict")
    notices.push(
      <Notice
        key="sync"
        icon="warning"
        tone="warning"
        actions={
          <>
            <Button
              size="sm"
              busy={busy === "take"}
              onClick={act("take", async () => {
                const before = await takeFolderVersion();
                undoToast(
                  t("Données du dossier reprises.", "Folder's data restored."),
                  () => void run(() => undoFolderRestore(before)),
                );
              })}
            >
              {t("Reprendre le dossier", "Use the folder's")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              busy={busy === "keep"}
              onClick={act("keep", keepBrowserVersion)}
            >
              {t("Garder celles-ci", "Keep these")}
            </Button>
          </>
        }
      >
        {t(
          `Le dossier ${name} a été modifié depuis un autre navigateur ou ordinateur. Quelles données garder ?`,
          `The folder "${meta.syncName}" was changed from another browser or computer. Which data should be kept?`,
        )}
      </Notice>,
    );

  if (meta.syncState === "error")
    notices.push(
      <Notice
        key="sync"
        icon="warning"
        tone="error"
        actions={
          <Button size="sm" onClick={() => navigate("/settings#backup")}>
            {t("Réglages", "Settings")}
          </Button>
        }
      >
        {t(
          `La sauvegarde dans le dossier ${name} a échoué : ${meta.syncError}`,
          `Backing up to the folder "${meta.syncName}" failed: ${meta.syncError}`,
        )}
      </Notice>,
    );

  const hasData =
    store.applications.length > 0 ||
    store.documents.length > 0 ||
    store.activities.length > 0;
  const last = meta.lastBackupAt.slice(0, 10);
  const since = last
    ? daysBetween(last, today())
    : store.startedAt
      ? daysBetween(store.startedAt.slice(0, 10), today())
      : 0;
  const changedSince =
    !meta.lastBackupAt || store.updatedAt > meta.lastBackupAt;
  const snoozed = meta.backupSnoozedUntil && meta.backupSnoozedUntil > today();
  if (
    !store.demo &&
    hasData &&
    meta.syncState === "off" &&
    changedSince &&
    since >= BACKUP_DAYS &&
    !snoozed
  )
    notices.push(
      <Notice
        key="backup"
        icon="archive"
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setMeta({
                  backupSnoozedUntil: addDays(today(), 3),
                });
              }}
            >
              {t("Plus tard", "Later")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon="download"
              busy={busy === "backup"}
              onClick={act("backup", downloadBackup)}
            >
              {t("Télécharger une sauvegarde", "Download a backup")}
            </Button>
          </>
        }
      >
        {last
          ? t(
              `Dernière sauvegarde il y a ${since} jours.`,
              `Last backup ${since} days ago.`,
            )
          : t(
              "Vous n'avez encore fait aucune sauvegarde.",
              "You haven't made a backup yet.",
            )}{" "}
        <span className="text-ink-2">
          {t(
            "Vos données ne sont que dans ce navigateur : effacer ses données de navigation les supprime.",
            "Your data is only in this browser: clearing its browsing data deletes it.",
          )}
        </span>
      </Notice>,
    );

  if (notices.length === 0) return null;
  return (
    <>
      <div className="flex flex-col">{notices}</div>
      <Dialog
        open={confirmDemo}
        onClose={() => setConfirmDemo(false)}
        title={t("Effacer les données fictives ?", "Clear the fictional data?")}
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDemo(false)}>
              {t("Annuler", "Cancel")}
            </Button>
            <Button
              variant="primary"
              busy={busy === "demo"}
              onClick={act("demo", async () => {
                // The demo's data stays out of the first load.
                await (await import("~/lib/demo")).clearDemo();
                setConfirmDemo(false);
                navigate("/welcome");
              })}
            >
              {t("Effacer et commencer", "Clear and start")}
            </Button>
          </>
        }
      >
        <p className="text-ink-2">
          {t(
            "Les données fictives (et tout ce que vous y avez testé) seront effacées pour démarrer votre propre Carnet.",
            "The fictional data (and anything you tried in it) will be cleared so you can start your own Carnet.",
          )}
        </p>
      </Dialog>
    </>
  );
}
