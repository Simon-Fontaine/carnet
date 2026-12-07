/**
 * Réglages › Vos données: compact storage status strip, divided backup and
 * automatic-folder setting rows, progressive-disclosure info popovers, and
 * a compact Danger Zone erase card.
 */
import { useEffect, useState, useTransition } from "react";
import { formatSize } from "~/components/file-list";
import { Icon } from "~/components/icons";
import { InfoPopover } from "~/components/info-popover";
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

/** What is stored locally, and how much space it uses. */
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

/** Compact browser-storage protection badge + action. */
function Protection() {
  const meta = useMeta();
  const [asking, start] = useTransition();
  if (meta.persisted) {
    return (
      <div className={styles.protectionGroup}>
        <Badge tone="green">{t("settings.storageProtected")}</Badge>
        <InfoPopover label={t("settings.aboutStorageProtection")}>
          <p>{t("settings.theBrowserWontEmptyCarnet")}</p>
        </InfoPopover>
      </div>
    );
  }
  return (
    <div className={styles.protectionGroup}>
      <Badge tone="amber">{t("settings.storageUnprotected")}</Badge>
      <Button
        size="sm"
        variant="ghost"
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
      <InfoPopover label={t("settings.aboutStorageProtection")}>
        <p>{t("settings.theBrowserMayEmptyCarnet")}</p>
      </InfoPopover>
    </div>
  );
}

function SyncFolderRow() {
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
    <div className={styles.settingRow}>
      <div className={styles.settingInfo}>
        <div className={styles.settingTitleRow}>
          <h3 className={styles.settingTitle}>
            {t("settings.automaticBackup")}
          </h3>
          <InfoPopover
            inline
            label={t("settings.aboutAutomaticBackup")}
            align="start"
          >
            <p>{t("settings.carnetSavesEverythingToA")}</p>
          </InfoPopover>
        </div>
        {state === "off" ? (
          <p className={styles.settingSub}>{t("settings.syncOff")}</p>
        ) : (
          <div className={styles.syncStatus}>
            <Icon name="folder" size="sm" className={styles.folderIcon} />
            <span className={styles.folderName}>{meta.syncName}</span>
            {state === "on" && <Badge tone="green">{t("settings.on")}</Badge>}
            {state === "permission" && (
              <Badge tone="amber">{t("settings.accessNeeded")}</Badge>
            )}
            {state === "conflict" && (
              <Badge tone="amber">{t("settings.changedElsewhere")}</Badge>
            )}
            {state === "error" && (
              <Badge tone="red">{t("settings.error")}</Badge>
            )}
            {meta.lastSyncAt && (
              <span className={styles.settingSub}>
                {t("settings.lastSaved", { lastSyncAt: when(meta.lastSyncAt) })}
              </span>
            )}
          </div>
        )}
        {state === "error" && (
          <p className={styles.errorText}>{meta.syncError}</p>
        )}
      </div>

      <div className={styles.settingActions}>
        {state === "permission" && (
          <Button
            size="sm"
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
              size="sm"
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
              size="sm"
              busy={busy === "keepBrowser"}
              onClick={run("keepBrowser", keepBrowserVersion)}
            >
              {t("settings.keepThisBrowsers")}
            </Button>
          </>
        )}
        {state === "error" && (
          <Button
            size="sm"
            busy={busy === "retry"}
            onClick={run("retry", syncNow)}
          >
            {t("settings.tryAgain")}
          </Button>
        )}
        <Button
          size="sm"
          icon="folder"
          busy={busy === "choose"}
          onClick={choose}
        >
          {state === "off"
            ? t("settings.chooseAFolder")
            : t("settings.changeFolder")}
        </Button>
        {state !== "off" && (
          <Button
            size="sm"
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

/** Your data: calm status strip + backup & folder sync rows + progressive-disclosure info. */
export function DataCard() {
  const meta = useMeta();
  const [pending, start] = useTransition();
  const safari = browserName() === "safari";
  const showBackupWarning =
    (!meta.lastBackupAt && meta.syncState === "off") ||
    (safari && !meta.persisted);

  return (
    <Card
      id="backup"
      flush
      title={t("settings.yourData")}
      className={styles.anchor}
      actions={
        <InfoPopover
          label={t("settings.aboutYourData")}
          title={t("settings.yourData")}
        >
          {(close) => (
            <>
              <p>{t("settings.everythingIsInThisBrowser")}</p>
              <p>
                {t("settings.clearingYourBrowsingDataAlso")}
                {safari && ` ${t("settings.safariAlsoClearsASite")}`}
              </p>
              <p>
                {t("settings.yourProfileAloneForA")}
                <Link
                  href="/profile"
                  onClick={close}
                  className={styles.accentLink}
                >
                  {t("nav.profile")}
                </Link>
                {t("settings.page")}
              </p>
            </>
          )}
        </InfoPopover>
      }
    >
      <div className={styles.rowList}>
        <div className={styles.statusStrip}>
          <Contents />
          <Protection />
        </div>

        {showBackupWarning && (
          <p className={styles.warningBanner}>
            <Icon name="warning" size="sm" className={styles.warningIcon} />
            <span>
              {t("settings.clearingYourBrowsingDataAlso")}
              {safari && ` ${t("settings.safariAlsoClearsASite")}`}
            </span>
          </p>
        )}

        <div className={styles.settingRow}>
          <div className={styles.settingInfo}>
            <div className={styles.settingTitleRow}>
              <h3 className={styles.settingTitle}>{t("settings.backup")}</h3>
              <InfoPopover
                inline
                label={t("settings.aboutBackup")}
                align="start"
              >
                <p>{t("settings.oneFileWithEverythingTo")}</p>
              </InfoPopover>
            </div>
            <p className={styles.settingSub}>
              {meta.lastBackupAt
                ? t("settings.lastBackup", {
                    lastBackupAt: when(meta.lastBackupAt),
                  })
                : t("settings.noBackupYet")}
            </p>
          </div>
          <div className={styles.settingActions}>
            <Button
              size="sm"
              variant="primary"
              icon="download"
              busy={pending}
              onClick={() => start(backUp)}
            >
              {t("common.downloadBackup")}
            </Button>
            <RestoreButton />
          </div>
        </div>

        {syncSupported() && <SyncFolderRow />}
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
    <Card id="erase" className={`${styles.anchor} ${styles.dangerCard}`}>
      <div className={styles.dangerRow}>
        <div className={styles.settingInfo}>
          <h2 className={styles.dangerTitle}>
            {t("settings.eraseEverything")}
          </h2>
          <p className={styles.settingSub}>
            {t("settings.removesAllOfCarnetFrom")}
          </p>
        </div>
        <Button
          variant="danger"
          icon="trash"
          className={styles.dangerBtn}
          onClick={() => {
            setSure(false);
            setOpen(true);
          }}
        >
          {t("settings.eraseEverything2")}
        </Button>
      </div>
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
