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
import styles from "./connect-openrouter.module.css";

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
        toast(t("app.openrouterIsConnectedTheAssistant"));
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
    <main className={styles.main}>
      {error ? (
        <>
          <Icon name="warning" className={styles.errorIcon} />
          <h1 className={styles.heading}>
            {t("app.theConnectionDidntGoThrough")}
          </h1>
          <p className={styles.body}>{error}</p>
          <ButtonLink href="/settings#assistant" variant="primary">
            {t("app.backToTheSettings")}
          </ButtonLink>
        </>
      ) : (
        <p className={styles.status} role="status">
          <Spinner />
          {t("app.connectingToOpenrouter")}
        </p>
      )}
    </main>
  );
}
