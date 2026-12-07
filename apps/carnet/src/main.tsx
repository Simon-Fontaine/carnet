import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/figtree/wght-italic.css";
import "./fonts.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { loadLocale, t, uiLang } from "./i18n";
import { collectGarbage } from "./lib/files";
import { askPersistence, getMeta, loadMeta } from "./lib/meta";
import { flushed, getStore, getStoreStatus, loadStore } from "./lib/store";
import { resumeSync } from "./lib/sync";

const root = createRoot(document.getElementById("root") as HTMLElement);

function Unavailable() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-3 px-6">
      <h1 className="font-display text-2xl font-semibold tracking-tight">
        {t("main.storageTitle")}
      </h1>
      <p className="text-ink-2">{t("main.storageBody")}</p>
    </main>
  );
}

function registerWorker() {
  const hadWorker = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker
    .register("/sw.js")
    .then((registration) => {
      if (!registration) return;
      const announce = (worker: ServiceWorker | null) => {
        if (worker && navigator.serviceWorker.controller)
          window.dispatchEvent(
            new CustomEvent("carnet:update", { detail: worker }),
          );
      };
      announce(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed") announce(worker);
        });
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible")
          registration.update().catch(() => {});
      });
    })
    .catch((error) => console.warn("[carnet] offline mode unavailable", error));
  // The visitor chose "Mettre à jour": the new version took over, reload.
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadWorker || reloading) return;
    reloading = true;
    void flushed().then(() => location.reload());
  });
}

async function start() {
  const localeReady = loadLocale(uiLang()).catch(() => {});
  try {
    await Promise.all([localeReady, loadStore(), loadMeta()]);
  } catch (error) {
    console.error("[carnet] storage unavailable", error);
    await localeReady;
    root.render(<Unavailable />);
    return;
  }
  root.render(<App />);
  if (!getStoreStatus().loadIssues) {
    void collectGarbage(getStore()).catch(() => {});
    void resumeSync().catch(() => {});
    // Once someone keeps data here, ask the browser not to clear it under
    // storage pressure (once; Réglages shows the answer and can ask again).
    if (
      getStore().startedAt &&
      !getStore().demo &&
      getMeta().persisted === null
    )
      void askPersistence();
  }
  if (import.meta.env.PROD && "serviceWorker" in navigator) registerWorker();
}

void start();
