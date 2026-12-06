/**
 * /connect/openrouter — back from OpenRouter's sign-in page: the one-time
 * code becomes a key, kept in this browser, then back where the person was.
 */
import { useEffect, useState } from "react";
import { finishOpenRouter } from "~/ai/connection";
import { Icon } from "~/components/icons";
import { toast } from "~/components/overlays";
import { ButtonLink, Spinner } from "~/components/ui";
import { t } from "~/i18n";
import { navigate } from "~/router";

// A code is traded once, even when React runs the effect twice.
let finishing: { search: string; done: Promise<string> } | null = null;

export default function OpenRouterCallback() {
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    if (finishing?.search !== location.search)
      finishing = {
        search: location.search,
        done: finishOpenRouter(new URLSearchParams(location.search)),
      };
    finishing.done
      .then((back) => {
        if (!live) return;
        toast(
          t("app.openrouterIsConnectedTheAssistant"),
        );
        navigate(back, { replace: true });
      })
      .catch(
        (e) => live && setError(e instanceof Error ? e.message : String(e)),
      );
    return () => {
      live = false;
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      {error ? (
        <>
          <Icon name="warning" className="text-red" />
          <h1 className="font-display text-xl font-semibold">
            {t("app.theConnectionDidntGoThrough")}
          </h1>
          <p className="text-ink-2">{error}</p>
          <ButtonLink href="/settings#assistant" variant="primary">
            {t("app.backToTheSettings")}
          </ButtonLink>
        </>
      ) : (
        <p className="flex items-center gap-2 text-ink-2" role="status">
          <Spinner />
          {t("app.connectingToOpenrouter")}
        </p>
      )}
    </main>
  );
}
