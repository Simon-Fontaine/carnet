/**
 * Asks once whether the visitor accepts anonymous analytics, and loads them
 * only if so (same choice, same rules as the portfolio). The "Mesure
 * d'audience" link, on the landing and privacy pages and in Réglages, shows
 * the choice again.
 */
import { openConsent, useChoice, useConsentCard } from "@carnet/core/consent";
import { lazy, Suspense } from "react";
import { t } from "~/i18n";
import { consent } from "~/lib/consent";
import { Link } from "~/router";
import styles from "./consent.module.css";
import { Icon } from "./icons";
import { RichText } from "./rich-text";
import { Button } from "./ui";

// Downloaded only once the visitor accepts: before that, not a byte of it.
const VercelAnalytics = lazy(() => import("./analytics"));

export function Consent() {
  const choice = useChoice(consent);
  const { open, card, close, decide, status } = useConsentCard(consent);
  // What the card says when opened again.
  const said = {
    granted: t("consent.youAcceptedAudienceMeasurement"),
    denied: t("consent.youDeclinedAudienceMeasurement"),
    gpc: t("consent.yourBrowserSendsTheGlobal"),
  };

  return (
    <>
      {choice === "granted" && import.meta.env.PROD && (
        <Suspense fallback={null}>
          <VercelAnalytics />
        </Suspense>
      )}
      {open && (
        <section
          ref={card}
          tabIndex={-1}
          aria-label={t("consent.audienceMeasurement")}
          className={styles.card}
        >
          <div className={styles.row}>
            <p className={styles.prompt}>
              <RichText
                id="consent.prompt"
                tags={{
                  more: (children) => (
                    <Link href="/privacy#analytics" className={styles.more}>
                      {children}
                    </Link>
                  ),
                }}
              />
            </p>
            {open === "review" && (
              <button
                type="button"
                aria-label={t("common.close")}
                onClick={close}
                className={styles.close}
              >
                <Icon name="x" size="sm" />
              </button>
            )}
          </div>
          {status && <p className={styles.status}>{said[status]}</p>}
          <div className={styles.actions}>
            <Button className={styles.action} onClick={() => decide("granted")}>
              {t("common.accept")}
            </Button>
            <Button className={styles.action} onClick={() => decide("denied")}>
              {t("common.decline")}
            </Button>
          </div>
        </section>
      )}
    </>
  );
}

/** Shows the choice again. */
export function ConsentLink({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={openConsent}>
      {t("consent.audienceMeasurement")}
    </button>
  );
}
