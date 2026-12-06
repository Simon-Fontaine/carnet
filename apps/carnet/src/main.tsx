import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/bricolage-grotesque/wght.css";
// The documents' typeface (CVs, letters, report): the weights they use.
import "@fontsource/source-sans-3/latin-400.css";
import "@fontsource/source-sans-3/latin-ext-400.css";
import "@fontsource/source-sans-3/latin-400-italic.css";
import "@fontsource/source-sans-3/latin-ext-400-italic.css";
import "@fontsource/source-sans-3/latin-600.css";
import "@fontsource/source-sans-3/latin-ext-600.css";
import "@fontsource/source-sans-3/latin-700.css";
import "@fontsource/source-sans-3/latin-ext-700.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { collectGarbage } from "./lib/files";
import { askPersistence, getMeta, loadMeta } from "./lib/meta";
import { flushed, getStore, loadStore } from "./lib/store";
import { resumeSync } from "./lib/sync";

const root = createRoot(document.getElementById("root") as HTMLElement);

function Unavailable() {
  const en = document.documentElement.lang === "en";
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-3 px-6">
      <h1 className="font-display text-2xl font-semibold">
        {en
          ? "Carnet can't store anything here"
          : "Carnet ne peut rien enregistrer ici"}
      </h1>
      <p className="text-ink-2">
        {en
          ? "This browser refuses to keep data for this site (a private window, or storage blocked in its settings). Open Carnet in a normal window, or allow this site to store data."
          : "Ce navigateur refuse de conserver des données pour ce site (fenêtre de navigation privée, ou stockage bloqué dans ses réglages). Ouvrez Carnet dans une fenêtre normale, ou autorisez ce site à enregistrer des données."}
      </p>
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
  try {
    await Promise.all([loadStore(), loadMeta()]);
  } catch (error) {
    console.error("[carnet] storage unavailable", error);
    root.render(<Unavailable />);
    return;
  }
  root.render(<App />);
  void collectGarbage(getStore()).catch(() => {});
  void resumeSync().catch(() => {});
  // Once someone keeps data here, ask the browser not to clear it under
  // storage pressure (once; Réglages shows the answer and can ask again).
  if (getStore().startedAt && !getStore().demo && getMeta().persisted === null)
    void askPersistence();
  if (import.meta.env.PROD && "serviceWorker" in navigator) registerWorker();
}

void start();
