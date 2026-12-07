/**
 * Réglages › Vos données: where they live (this browser, on this device), the
 * one simple way to keep them or move them (a backup file), the automatic
 * backup to a folder (Chrome, Edge), and erasing everything.
 */
import { useEffect, useState, useTransition } from "react";
import { formatSize } from "~/components/file-list";
import { Icon } from "~/components/icons";
import { Dialog, toast, toastError, undoToast } from "~/components/overlays";
import { IncomingDetails, RestoreButton } from "~/components/restore";
import { Badge, Button, Card, Checkbox } from "~/components/ui";
import { t, tPlural } from "~/i18n";
import { downloadBackup } from "~/lib/backup";
import { compact, relative } from "~/lib/dates";
import { broadcast, eraseEverything } from "~/lib/db";
import { askPersistence, useMeta } from "~/lib/meta";
import { browserName } from "~/lib/print";
import { useStore } from "~/lib/store";
import {
  connectFolder,
  keepBrowserVersion,
  type Picked,
  pickFolder,
  reconnect,
  stopSync,
  syncNow,
  syncSupported,
  takeFolderVersion,
  undoFolderRestore,
} from "~/lib/sync";
import { Link } from "~/router";
import styles from "./settings.module.css";

const when = (iso: string) =>
  iso ? `${compact(iso.slice(0, 10))} (${relative(iso.slice(0, 10))})` : "";

/** Download a backup: the one way to keep everything, or to move it. */
async function backUp() {
  try {
    await downloadBackup();
    toast(t("settings.backupDownloaded"));
  } catch (error) {
    toastError(error);
  }
}

/** What there is, and how much room it takes. */
function Contents() {
  const store = useStore();
  const [usage, setUsage] = useState<number | null>(null);
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((estimate) => setUsage(estimate.usage ?? null))
      .catch(() => {});
  }, []);
  const files = store.files.filter((f) => f.sha).length;
  return (
    <p className={styles.metaText}>
      {[
        tPlural("common.count.applications", store.applications.length),
        tPlural("common.count.activities", store.activities.length),
        tPlural("common.count.documents", store.documents.length),
        tPlural("common.count.files", files),
      ].join(" · ")}
      {usage !== null && (
        <span className={styles.faintInline}> · {formatSize(usage)}</span>
      )}
    </p>
  );
}

/** Whether the browser may empty Carnet to free up space, and asking it not to. */
function Protection() {
  const meta = useMeta();
  const [asking, start] = useTransition();
  if (meta.persisted)
    return (
      <p className={styles.persisted}>
        <Icon name="check" size="sm" className={styles.checkIcon} />
        {t("settings.theBrowserWontEmptyCarnet")}
      </p>
    );
  return (
    <div className={styles.protectionRow}>
      <span className={styles.protectionText}>
        {t("settings.theBrowserMayEmptyCarnet")}
      </span>
      <Button
        size="sm"
        busy={asking}
        onClick={() =>
          start(async () => {
            const granted = await askPersistence();
            if (!granted)
              toast(
                granted === null
                  ? t("settings.thisBrowserDoesntAllowIt")
                  : t("settings.theBrowserSaysNoFor"),
              );
          })
        }
      >
        {t("settings.preventIt")}
      </Button>
    </div>
  );
}

function SyncFolder() {
  const meta = useMeta();
  const [picked, setPicked] = useState<Extract<Picked, { ok: true }> | null>(
    null,
  );
  const [busy, setBusy] = useState("");
  const run = (name: string, action: () => Promise<unknown>) => async () => {
    setBusy(name);
    try {
      await action();
    } catch (error) {
      toastError(error);
    }
    setBusy("");
  };

  const choose = run("choose", async () => {
    const result = await pickFolder();
    if (!result) return;
    if (!result.ok) {
      toast(result.reason, { tone: "error", duration: 12_000 });
      return;
    }
    if (result.existing) setPicked(result);
    else {
      await connectFolder(result, "browser");
      toast(
        t("settings.carnetSavesEverythingTo", { name: result.handle.name }),
      );
    }
  });

  const keep = (which: "folder" | "browser") =>
    run(which, async () => {
      if (!picked) return;
      const before = await connectFolder(picked, which);
      setPicked(null);
      if (before)
        undoToast(
          t("settings.theFoldersDataWasRestored"),
          () => void undoFolderRestore(before).catch(toastError),
        );
      else toast(t("settings.folderUpdatedWithThisBrowsers"));
    });

  const state = meta.syncState;
  return (
    <div className={styles.subStack}>
      {state === "off" ? (
        <p className={styles.metaText}>
          {t("settings.carnetSavesEverythingToA")}
        </p>
      ) : (
        <div className={styles.syncStatus}>
          <Icon name="folder" className={styles.folderIcon} />
          <span className={styles.folderName}>{meta.syncName}</span>
          {state === "on" && <Badge tone="green">{t("settings.on")}</Badge>}
          {state === "permission" && (
            <Badge tone="amber">{t("settings.accessNeeded")}</Badge>
          )}
          {state === "conflict" && (
            <Badge tone="amber">{t("settings.changedElsewhere")}</Badge>
          )}
          {state === "error" && <Badge tone="red">{t("settings.error")}</Badge>}
          {meta.lastSyncAt && (
            <span className={styles.faintText}>
              {t("settings.lastSaved", { lastSyncAt: when(meta.lastSyncAt) })}
            </span>
          )}
        </div>
      )}
      {state === "error" && (
        <p className={styles.errorText}>{meta.syncError}</p>
      )}
      <div className={styles.actions}>
        {state === "permission" && (
          <Button
            busy={busy === "reconnect"}
            onClick={run("reconnect", async () => {
              if (!(await reconnect()))
                toast(t("settings.accessNotAllowed"), {
                  tone: "error",
                });
            })}
          >
            {t("settings.reconnect")}
          </Button>
        )}
        {state === "conflict" && (
          <>
            <Button
              busy={busy === "take"}
              onClick={run("take", async () => {
                const before = await takeFolderVersion();
                undoToast(
                  t("settings.theFoldersDataWasRestored"),
                  () => void undoFolderRestore(before).catch(toastError),
                );
              })}
            >
              {t("settings.useTheFoldersData")}
            </Button>
            <Button
              busy={busy === "keepBrowser"}
              onClick={run("keepBrowser", keepBrowserVersion)}
            >
              {t("settings.keepThisBrowsers")}
            </Button>
          </>
        )}
        {state === "error" && (
          <Button busy={busy === "retry"} onClick={run("retry", syncNow)}>
            {t("settings.tryAgain")}
          </Button>
        )}
        <Button icon="folder" busy={busy === "choose"} onClick={choose}>
          {state === "off"
            ? t("settings.chooseAFolder")
            : t("settings.changeFolder")}
        </Button>
        {state !== "off" && (
          <Button
            variant="ghost"
            busy={busy === "stop"}
            onClick={run("stop", stopSync)}
          >
            {t("common.stop")}
          </Button>
        )}
      </div>

      <Dialog
        open={Boolean(picked)}
        onClose={() => setPicked(null)}
        title={t("settings.thisFolderAlreadyHoldsData")}
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPicked(null)}>
              {t("common.cancel")}
            </Button>
            <Button busy={busy === "browser"} onClick={keep("browser")}>
              {t("settings.overwriteWithThisBrowser")}
            </Button>
            <Button
              variant="primary"
              busy={busy === "folder"}
              onClick={keep("folder")}
            >
              {t("settings.useTheFolder")}
            </Button>
          </>
        }
      >
        {picked?.existing && (
          <div className={styles.subStack}>
            <IncomingDetails incoming={picked.existing} />
            <p className={styles.metaText}>
              {t("settings.useTheFolderReplacesThis")}
            </p>
          </div>
        )}
      </Dialog>
    </div>
  );
}

/** Your data: where it lives, and the way to keep it or move it. */
export function DataCard() {
  const meta = useMeta();
  const [pending, start] = useTransition();
  const safari = browserName() === "safari";
  return (
    <Card
      id="backup"
      title={t("settings.yourData")}
      description={t("settings.everythingIsInThisBrowser")}
    >
      <div className={styles.stack}>
        <div className={styles.subStack}>
          <Contents />
          <Protection />
          <p className={styles.warningBox}>
            <Icon name="warning" size="sm" className={styles.warningIcon} />
            <span>
              {t("settings.clearingYourBrowsingDataAlso")}
              {safari && ` ${t("settings.safariAlsoClearsASite")}`}
            </span>
          </p>
        </div>

        <section className={styles.section}>
          <h3 className={styles.sectionTitle}>{t("settings.backup")}</h3>
          <p className={styles.metaText}>
            {t("settings.oneFileWithEverythingTo")}
          </p>
          <div className={styles.actions}>
            <Button
              variant="primary"
              icon="download"
              busy={pending}
              onClick={() => start(backUp)}
            >
              {t("common.downloadBackup")}
            </Button>
            <RestoreButton />
          </div>
          <p className={styles.faintText}>
            {meta.lastBackupAt
              ? t("settings.lastBackup", {
                  lastBackupAt: when(meta.lastBackupAt),
                })
              : t("settings.noBackupYet")}
          </p>
        </section>

        {syncSupported() && (
          <section className={styles.section}>
            <h3 className={styles.sectionTitle}>
              {t("settings.automaticBackup")}
            </h3>
            <SyncFolder />
          </section>
        )}

        <p className={styles.profileNote}>
          {t("settings.yourProfileAloneForA")}
          <Link href="/profile" className={styles.inlineLink}>
            {t("nav.profile")}
          </Link>
          {t("settings.page")}
        </p>
      </div>
    </Card>
  );
}

export function EraseCard() {
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [backingUp, startBackup] = useTransition();
  const [pending, start] = useTransition();
  const close = () => {
    setOpen(false);
    setSure(false);
  };
  return (
    <Card
      title={t("settings.eraseEverything")}
      description={t("settings.removesAllOfCarnetFrom")}
    >
      <Button
        variant="danger"
        icon="trash"
        onClick={() => {
          setSure(false);
          setOpen(true);
        }}
      >
        {t("settings.eraseEverything2")}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t("settings.eraseEverythingFromThisBrowser")}
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="dangerSolid"
              disabled={!sure}
              busy={pending}
              onClick={() =>
                start(async () => {
                  try {
                    await stopSync();
                    await eraseEverything();
                    broadcast({ type: "erased" });
                    try {
                      sessionStorage.clear();
                    } catch {}
                    try {
                      localStorage.clear();
                    } catch {}
                    location.assign("/");
                  } catch (error) {
                    toastError(error);
                  }
                })
              }
            >
              {t("settings.eraseEverything")}
            </Button>
          </>
        }
      >
        <div className={styles.eraseBody}>
          <Button
            size="sm"
            icon="download"
            busy={backingUp}
            className={styles.selfStart}
            onClick={() => startBackup(backUp)}
          >
            {t("settings.downloadABackupFirst")}
          </Button>
          <Checkbox
            checked={sure}
            onChange={setSure}
            label={t("settings.iHaveABackupOr")}
          />
        </div>
      </Dialog>
    </Card>
  );
}
