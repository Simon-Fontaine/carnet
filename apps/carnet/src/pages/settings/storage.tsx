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
import { t } from "~/i18n";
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

const when = (iso: string) =>
  iso ? `${compact(iso.slice(0, 10))} (${relative(iso.slice(0, 10))})` : "";

const plural = (n: number, fr: [string, string], en: [string, string]) =>
  `${n} ${t(n > 1 ? fr[1] : fr[0], n === 1 ? en[0] : en[1])}`;

/** Download a backup: the one way to keep everything, or to move it. */
async function backUp() {
  try {
    await downloadBackup();
    toast(t("Sauvegarde téléchargée", "Backup downloaded"));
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
    <p className="text-sm text-ink-2">
      {[
        plural(
          store.applications.length,
          ["candidature", "candidatures"],
          ["application", "applications"],
        ),
        plural(
          store.activities.length,
          ["démarche", "démarches"],
          ["activity", "activities"],
        ),
        plural(
          store.documents.length,
          ["document", "documents"],
          ["document", "documents"],
        ),
        plural(files, ["fichier", "fichiers"], ["file", "files"]),
      ].join(" · ")}
      {usage !== null && (
        <span className="text-ink-3"> · {formatSize(usage)}</span>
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
      <p className="flex items-center gap-1.5 text-sm text-ink-2">
        <Icon name="check" size="sm" className="shrink-0 text-green" />
        {t(
          "Le navigateur ne videra pas Carnet pour faire de la place.",
          "The browser won't empty Carnet to free up space.",
        )}
      </p>
    );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      <span className="text-ink-2">
        {t(
          "Le navigateur peut vider Carnet s'il manque de place.",
          "The browser may empty Carnet when space runs low.",
        )}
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
                  ? t(
                      "Ce navigateur ne le permet pas.",
                      "This browser doesn't allow it.",
                    )
                  : t(
                      "Le navigateur refuse pour l'instant. Il accepte souvent une fois Carnet en favori ou installé.",
                      "The browser says no for now. It often agrees once Carnet is bookmarked or installed.",
                    ),
              );
          })
        }
      >
        {t("L'en empêcher", "Prevent it")}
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
        t(
          `Carnet enregistre tout dans « ${result.handle.name} ».`,
          `Carnet saves everything to "${result.handle.name}".`,
        ),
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
          t("Données du dossier reprises.", "The folder's data was restored."),
          () => void undoFolderRestore(before).catch(toastError),
        );
      else
        toast(
          t(
            "Dossier mis à jour avec les données de ce navigateur.",
            "Folder updated with this browser's data.",
          ),
        );
    });

  const state = meta.syncState;
  return (
    <div className="flex flex-col gap-3">
      {state === "off" ? (
        <p className="text-sm text-ink-2">
          {t(
            "Carnet enregistre tout dans un dossier de votre choix, après chaque modification. Dans OneDrive, Dropbox ou iCloud Drive, vos données vous suivent sur vos autres ordinateurs.",
            "Carnet saves everything to a folder you choose, after each change. In OneDrive, Dropbox or iCloud Drive, your data follows you to your other computers.",
          )}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Icon name="folder" className="text-ink-3" />
          <span className="font-medium">{meta.syncName}</span>
          {state === "on" && <Badge tone="green">{t("Actif", "On")}</Badge>}
          {state === "permission" && (
            <Badge tone="amber">{t("Accès à redonner", "Access needed")}</Badge>
          )}
          {state === "conflict" && (
            <Badge tone="amber">
              {t("Modifié ailleurs", "Changed elsewhere")}
            </Badge>
          )}
          {state === "error" && (
            <Badge tone="red">{t("Erreur", "Error")}</Badge>
          )}
          {meta.lastSyncAt && (
            <span className="text-sm text-ink-3">
              {t(
                `Dernier enregistrement : ${when(meta.lastSyncAt)}`,
                `Last saved: ${when(meta.lastSyncAt)}`,
              )}
            </span>
          )}
        </div>
      )}
      {state === "error" && (
        <p className="text-sm text-red">{meta.syncError}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {state === "permission" && (
          <Button
            busy={busy === "reconnect"}
            onClick={run("reconnect", async () => {
              if (!(await reconnect()))
                toast(t("Accès non autorisé.", "Access not allowed."), {
                  tone: "error",
                });
            })}
          >
            {t("Reconnecter", "Reconnect")}
          </Button>
        )}
        {state === "conflict" && (
          <>
            <Button
              busy={busy === "take"}
              onClick={run("take", async () => {
                const before = await takeFolderVersion();
                undoToast(
                  t(
                    "Données du dossier reprises.",
                    "The folder's data was restored.",
                  ),
                  () => void undoFolderRestore(before).catch(toastError),
                );
              })}
            >
              {t("Reprendre les données du dossier", "Use the folder's data")}
            </Button>
            <Button
              busy={busy === "keepBrowser"}
              onClick={run("keepBrowser", keepBrowserVersion)}
            >
              {t("Garder celles de ce navigateur", "Keep this browser's")}
            </Button>
          </>
        )}
        {state === "error" && (
          <Button busy={busy === "retry"} onClick={run("retry", syncNow)}>
            {t("Réessayer", "Try again")}
          </Button>
        )}
        <Button icon="folder" busy={busy === "choose"} onClick={choose}>
          {state === "off"
            ? t("Choisir un dossier", "Choose a folder")
            : t("Changer de dossier", "Change folder")}
        </Button>
        {state !== "off" && (
          <Button
            variant="ghost"
            busy={busy === "stop"}
            onClick={run("stop", stopSync)}
          >
            {t("Arrêter", "Stop")}
          </Button>
        )}
      </div>

      <Dialog
        open={Boolean(picked)}
        onClose={() => setPicked(null)}
        title={t(
          "Ce dossier contient déjà des données",
          "This folder already holds data",
        )}
        width="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPicked(null)}>
              {t("Annuler", "Cancel")}
            </Button>
            <Button busy={busy === "browser"} onClick={keep("browser")}>
              {t("Écraser avec ce navigateur", "Overwrite with this browser")}
            </Button>
            <Button
              variant="primary"
              busy={busy === "folder"}
              onClick={keep("folder")}
            >
              {t("Reprendre le dossier", "Use the folder")}
            </Button>
          </>
        }
      >
        {picked?.existing && (
          <div className="flex flex-col gap-3">
            <IncomingDetails incoming={picked.existing} />
            <p className="text-sm text-ink-2">
              {t(
                "« Reprendre le dossier » remplace les données de ce navigateur par celles du dossier. « Écraser » fait l'inverse.",
                '"Use the folder" replaces this browser\'s data with the folder\'s. "Overwrite" does the opposite.',
              )}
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
      title={t("Vos données", "Your data")}
      description={t(
        "Tout est dans ce navigateur, sur cet appareil : personne d'autre ne le voit.",
        "Everything is in this browser, on this device: no one else sees it.",
      )}
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <Contents />
          <Protection />
          <p className="flex items-start gap-2 rounded-md bg-amber-soft px-3 py-2.5 text-sm text-ink">
            <Icon
              name="warning"
              size="sm"
              className="mt-0.5 shrink-0 text-amber"
            />
            <span>
              {t(
                "Effacer les données de navigation efface aussi Carnet : sans sauvegarde, tout est perdu.",
                "Clearing your browsing data also clears Carnet: without a backup, everything is lost.",
              )}
              {safari &&
                ` ${t(
                  "Safari efface aussi un site pas ouvert depuis 7 jours, sauf s'il est dans le Dock ou sur l'écran d'accueil.",
                  "Safari also clears a site not opened for 7 days, unless it is in the Dock or on the Home Screen.",
                )}`}
            </span>
          </p>
        </div>

        <section className="flex flex-col gap-3 border-t border-line pt-5">
          <h3 className="font-medium">{t("Sauvegarde", "Backup")}</h3>
          <p className="text-sm text-ink-2">
            {t(
              "Un seul fichier avec tout, à garder ailleurs (clé USB, cloud). Pour passer sur un autre appareil, restaurez-le là-bas.",
              "One file with everything, to keep somewhere else (a USB stick, the cloud). To move to another device, restore it there.",
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon="download"
              busy={pending}
              onClick={() => start(backUp)}
            >
              {t("Télécharger une sauvegarde", "Download a backup")}
            </Button>
            <RestoreButton />
          </div>
          <p className="text-sm text-ink-3">
            {meta.lastBackupAt
              ? t(
                  `Dernière sauvegarde : ${when(meta.lastBackupAt)}.`,
                  `Last backup: ${when(meta.lastBackupAt)}.`,
                )
              : t("Aucune sauvegarde pour l'instant.", "No backup yet.")}
          </p>
        </section>

        {syncSupported() && (
          <section className="flex flex-col gap-3 border-t border-line pt-5">
            <h3 className="font-medium">
              {t("Sauvegarde automatique", "Automatic backup")}
            </h3>
            <SyncFolder />
          </section>
        )}

        <p className="border-t border-line pt-5 text-sm text-ink-3">
          {t(
            "Votre profil seul, pour un site web ou un autre outil, s'exporte depuis la page ",
            "Your profile alone, for a website or another tool, exports from the ",
          )}
          <Link
            href="/profile"
            className="text-accent underline-offset-2 hover:underline"
          >
            {t("Profil", "Profile")}
          </Link>
          {t(".", " page.")}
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
      title={t("Tout effacer", "Erase everything")}
      description={t(
        "Supprime tout Carnet de ce navigateur, clés de l'assistant comprises. Vos sauvegardes ne sont pas touchées.",
        "Removes all of Carnet from this browser, assistant keys included. Your backups aren't touched.",
      )}
    >
      <Button
        variant="danger"
        icon="trash"
        onClick={() => {
          setSure(false);
          setOpen(true);
        }}
      >
        {t("Tout effacer…", "Erase everything…")}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t(
          "Tout effacer de ce navigateur ?",
          "Erase everything from this browser?",
        )}
        width="sm"
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              {t("Annuler", "Cancel")}
            </Button>
            <Button
              variant="primary"
              className="bg-red hover:bg-red"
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
              {t("Tout effacer", "Erase everything")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Button
            size="sm"
            icon="download"
            busy={backingUp}
            className="self-start"
            onClick={() => startBackup(backUp)}
          >
            {t("Télécharger une sauvegarde d'abord", "Download a backup first")}
          </Button>
          <Checkbox
            checked={sure}
            onChange={setSure}
            label={t(
              "J'ai une sauvegarde, ou je veux vraiment tout perdre.",
              "I have a backup, or I really want to lose everything.",
            )}
          />
        </div>
      </Dialog>
    </Card>
  );
}
