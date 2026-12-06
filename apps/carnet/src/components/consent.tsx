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
import { Button } from "./ui";

// Downloaded only once the visitor accepts: before that, not a byte of it.
const VercelAnalytics = lazy(() => import("./analytics"));

export function Consent() {
  const choice = useChoice(consent);
  const { open, card, close, decide, status } = useConsentCard(consent);
  // What the card says when opened again.
  const said = {
    granted: t(
      "Vous avez accepté la mesure d'audience.",
      "You accepted audience measurement.",
    ),
    denied: t(
      "Vous avez refusé la mesure d'audience.",
      "You declined audience measurement.",
    ),
    gpc: t(
      "Votre navigateur envoie le signal Global Privacy Control : c'est un refus, sauf si vous acceptez ici.",
      "Your browser sends the Global Privacy Control signal: that counts as a refusal, unless you accept here.",
    ),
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
          aria-label={t("Mesure d'audience", "Audience measurement")}
          className="fixed inset-x-3 bottom-18 z-40 animate-pop rounded-lg border border-line bg-surface p-4 text-sm shadow-lg outline-none sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-96 md:bottom-4 print:hidden"
        >
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-ink">
              {t(
                "Carnet peut compter ses visites, sans cookie et anonymement : quelles pages sont vues, jamais ce que vous y écrivez.",
                "Carnet may count its visits, without cookies and anonymously: which pages are seen, never what you write in them.",
              )}{" "}
              <Link
                href="/privacy#analytics"
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                {t("En savoir plus", "Learn more")}
              </Link>
            </p>
            {open === "review" && (
              <button
                type="button"
                aria-label={t("Fermer", "Close")}
                onClick={close}
                className="-mt-1 -mr-1 rounded-md p-1 text-ink-3 transition-colors hover:bg-hover hover:text-ink"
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
              {t("Accepter", "Accept")}
            </Button>
            <Button
              className="flex-1 justify-center"
              onClick={() => decide("denied")}
            >
              {t("Refuser", "Decline")}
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
      {t("Mesure d'audience", "Audience measurement")}
    </button>
  );
}
