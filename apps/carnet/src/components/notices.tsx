/**
 * What needs the visitor's attention whatever the page: demo data, an old
 * backup, the sync folder, a failed save, a new version of Carnet.
 */
import { cn } from "@carnet/core/cn";
import { type ReactNode, useEffect, useState } from "react";
import { t } from "~/i18n";
import { downloadBackup } from "~/lib/backup";
import { addDays, daysBetween, today } from "~/lib/dates";
import { setMeta, useMeta } from "~/lib/meta";
import { useStore, useStoreStatus } from "~/lib/store";
import {
  keepBrowserVersion,
  reconnect,
  takeFolderVersion,
  undoFolderRestore,
} from "~/lib/sync";
import { navigate } from "~/router";
import { Icon, type IconName } from "./icons";
import styles from "./notices.module.css";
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
      data-tone={tone}
      className={styles.notice}
    >
      <div className={styles.inner}>
        <p className={styles.message}>
          <Icon
            name={icon}
            className={cn(
              styles.icon,
              tone === "error"
                ? styles.iconError
                : tone === "warning" && styles.iconWarning,
            )}
          />
          <span className={styles.text}>{children}</span>
        </p>
        {actions && <div className={styles.actions}>{actions}</div>}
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

async function run(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (error) {
    toastError(error);
  }
}

export function Notices() {
  const store = useStore();
  const { saveError: saveFailed } = useStoreStatus();
  const meta = useMeta();
  const update = useWorkerUpdate();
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
            {t("common.downloadBackup")}
          </Button>
        }
      >
        {t("notices.carnetCouldntSaveYourLatest")}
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
            {t("common.update")}
          </Button>
        }
      >
        {t("notices.aNewVersionOfCarnet")}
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
            {t("notices.clearTheDemoAndStart")}
          </Button>
        }
      >
        {t("notices.youAreExploringCarnetWith")}
      </Notice>,
    );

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
                toast(t("settings.accessNotAllowed"), {
                  tone: "error",
                });
            })}
          >
            {t("settings.reconnect")}
          </Button>
        }
      >
        {t("notices.syncPermission", { name: meta.syncName })}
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
                  t("notices.foldersDataRestored"),
                  () => void run(() => undoFolderRestore(before)),
                );
              })}
            >
              {t("notices.useTheFolders")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              busy={busy === "keep"}
              onClick={act("keep", keepBrowserVersion)}
            >
              {t("notices.keepThese")}
            </Button>
          </>
        }
      >
        {t("notices.syncConflict", { name: meta.syncName })}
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
            {t("nav.settings")}
          </Button>
        }
      >
        {t("notices.syncError", {
          name: meta.syncName,
          error: meta.syncError,
        })}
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
              {t("common.later")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon="download"
              busy={busy === "backup"}
              onClick={act("backup", downloadBackup)}
            >
              {t("common.downloadBackup")}
            </Button>
          </>
        }
      >
        {last
          ? t("notices.lastBackupDaysAgo", { since })
          : t("notices.youHaventMadeABackup")}{" "}
        <span className={styles.muted}>{t("notices.yourDataIsOnlyIn")}</span>
      </Notice>,
    );

  if (notices.length === 0) return null;
  return (
    <>
      <div className={styles.stack}>{notices}</div>
      <Dialog
        open={confirmDemo}
        onClose={() => setConfirmDemo(false)}
        title={t("notices.clearTheFictionalData")}
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDemo(false)}>
              {t("common.cancel")}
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
              {t("notices.clearAndStart")}
            </Button>
          </>
        }
      >
        <p className={styles.muted}>
          {t("notices.theFictionalDataAndAnything")}
        </p>
      </Dialog>
    </>
  );
}
