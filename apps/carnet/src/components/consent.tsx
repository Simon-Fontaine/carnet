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
          className="fixed inset-x-3 bottom-18 z-40 animate-pop rounded-lg border border-line bg-surface p-4 text-sm shadow-lg outline-none sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-96 md:bottom-4 print:hidden"
        >
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-ink">
              <RichText
                id="consent.prompt"
                tags={{
                  more: (children) => (
                    <Link
                      href="/privacy#analytics"
                      className="font-medium text-accent underline-offset-2 hover:underline"
                    >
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
                className="-mt-1 -mr-1 flex size-6 shrink-0 items-center justify-center rounded-sm text-ink-3 transition-colors hover:bg-hover hover:text-ink"
              >
                <Icon name="x" size="sm" />
              </button>
            )}
          </div>
          {status && <p className="mt-2 text-ink-3">{said[status]}</p>}
          <div className="mt-3 flex gap-2">
            <Button
              className="flex-1 justify-center"
              onClick={() => decide("granted")}
            >
              {t("common.accept")}
            </Button>
            <Button
              className="flex-1 justify-center"
              onClick={() => decide("denied")}
            >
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
