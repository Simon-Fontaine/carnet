/**
 * The landing page ("/" before starting, and /about): what Carnet does,
 * screenshots of the demo, the privacy promise, and the way in.
 */
import { cn } from "@carnet/core/cn";
import { type ReactNode, useState } from "react";
import { Icon, type IconName } from "~/components/icons";
import { toastError } from "~/components/overlays";
import { PublicFrame } from "~/components/public-frame";
import { Button, ButtonLink } from "~/components/ui";
import { t, useUiLang } from "~/i18n";
import { startDemo } from "~/lib/demo";
import { useStore } from "~/lib/store";
import { useDark } from "~/lib/theme";
import { Link, navigate } from "~/router";

const big = "h-11 px-5 text-md";
const container = "mx-auto w-full max-w-300 px-4 sm:px-6 lg:px-10";

/**
 * A screenshot of the demo in the interface's language and theme; `phone`
 * has a narrower one for small screens.
 */
function Shot({
  name,
  alt,
  phone = false,
  eager = false,
  className,
}: {
  name: "today" | "editor" | "report";
  alt: string;
  phone?: boolean;
  eager?: boolean;
  className?: string;
}) {
  const variant = `${useUiLang()}-${useDark() ? "dark" : "light"}`;
  // Offline, a picture never shown before isn't kept: no broken image.
  const [missing, setMissing] = useState("");
  if (missing === variant) return null;
  const src = (shot: string) => `/screens/${shot}-${variant}.webp`;
  return (
    <figure
      className={cn(
        "overflow-hidden rounded-xl border border-line bg-surface shadow-lg",
        className,
      )}
    >
      <picture>
        {phone && (
          <source
            media="(max-width: 639px)"
            srcSet={src(`${name}-phone`)}
            width={780}
            height={1440}
          />
        )}
        <img
          src={src(name)}
          alt={alt}
          width={1440}
          height={900}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setMissing(variant)}
          className="block h-auto w-full"
        />
      </picture>
    </figure>
  );
}

function Feature({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children: string;
}) {
  return (
    <li className="flex gap-4">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
        <Icon name={icon} />
      </span>
      <div>
        <h3 className="font-semibold text-ink">{title}</h3>
        <p className="mt-1 text-pretty text-ink-2">{children}</p>
      </div>
    </li>
  );
}

/** A screenshot and what it shows, side by side from lg up. */
function Closer({
  title,
  text,
  shot,
  flip = false,
}: {
  title: string;
  text: string;
  shot: ReactNode;
  flip?: boolean;
}) {
  return (
    <div className="grid items-center gap-6 lg:grid-cols-5 lg:gap-12">
      <div className={cn("lg:col-span-2", flip && "lg:order-last")}>
        <h3 className="font-display text-xl font-semibold tracking-tight text-balance">
          {title}
        </h3>
        <p className="mt-2 text-pretty text-ink-2">{text}</p>
      </div>
      <div className="lg:col-span-3">{shot}</div>
    </div>
  );
}

export default function Landing() {
  useUiLang();
  const store = useStore();
  const started = Boolean(store.startedAt);
  const [busy, setBusy] = useState(false);

  const demo = () => {
    setBusy(true);
    startDemo()
      .then(() => navigate("/"))
      .catch((e) => {
        setBusy(false);
        toastError(e);
      });
  };

  const way = started ? "/" : "/welcome";
  const wayIn = started
    ? t("Ouvrir Carnet", "Open Carnet")
    : t("Commencer", "Get started");

  return (
    <PublicFrame
      action={
        <ButtonLink href={way} variant="primary">
          {wayIn}
        </ButtonLink>
      }
    >
      <section className={cn(container, "pt-10 pb-16 md:pt-20 md:pb-24")}>
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            {t(
              "Votre recherche d'emploi, bien rangée.",
              "Your job search, in good order.",
            )}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-balance text-ink-2">
            {t(
              "Candidatures, démarches, CV et lettres adaptés à chaque offre, et le relevé à remettre : tout au même endroit.",
              "Applications, activities, CVs and letters tailored to each offer, and the record to hand in: all in one place.",
            )}
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <ButtonLink href={way} variant="primary" className={big}>
              {wayIn}
            </ButtonLink>
            {!started && (
              <Button className={big} busy={busy} onClick={demo}>
                {t("Essayer la démo", "Try the demo")}
              </Button>
            )}
          </div>
          <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-sm text-ink-3">
            <li className="inline-flex items-center gap-1.5">
              <Icon name="check" size="xs" />
              {t("Gratuit, sans compte", "Free, no account")}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Icon name="lock" size="xs" />
              {t(
                "Vos données restent sur votre appareil",
                "Your data stays on your device",
              )}
            </li>
          </ul>
        </div>
        <Shot
          name="today"
          phone
          eager
          alt={t(
            "La page Aujourd'hui de Carnet : les relances à faire, les candidatures en préparation et les démarches du mois (données fictives).",
            "Carnet's Today page: follow-ups to do, applications being prepared and this month's activities (fictional data).",
          )}
          className="mx-auto mt-12 max-w-sm sm:max-w-none md:mt-16"
        />
      </section>

      <section
        className={cn(container, "pb-16 md:pb-24")}
        aria-labelledby="features"
      >
        <h2
          id="features"
          className="text-center font-display text-2xl font-semibold tracking-tight text-balance"
        >
          {t(
            "Tout ce qu'il faut, rien de plus",
            "Everything you need, nothing more",
          )}
        </h2>
        <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          <Feature
            icon="applications"
            title={t("Chaque candidature suivie", "Every application followed")}
          >
            {t(
              "Où vous en êtes, ce qui attend une réponse, quand relancer.",
              "Where you stand, what's waiting for an answer, when to follow up.",
            )}
          </Feature>
          <Feature
            icon="documents"
            title={t("Un CV pour chaque offre", "A CV for each offer")}
          >
            {t(
              "Un seul profil pour tous vos CV et lettres, en français ou en anglais. Des PDF nets, aux liens cliquables.",
              "One profile for all your CVs and letters, in French or English. Clean PDFs with clickable links.",
            )}
          </Feature>
          <Feature
            icon="report"
            title={t(
              "Le relevé, prêt à remettre",
              "The record, ready to hand in",
            )}
          >
            {t(
              "Vos candidatures et démarches sur la période choisie, en PDF ou en Excel.",
              "Your applications and activities over the chosen period, as a PDF or an Excel file.",
            )}
          </Feature>
          <Feature
            icon="sparkles"
            title={t(
              "Un assistant, si vous voulez",
              "An assistant, if you like",
            )}
          >
            {t(
              "Il adapte vos CV et lettres, dit quoi faire ensuite et rédige vos relances. Vous décidez de chaque modification.",
              "It tailors your CVs and letters, says what to do next and drafts your follow-ups. You decide on every change.",
            )}
          </Feature>
          <Feature
            icon="archive"
            title={t("Les preuves au bon endroit", "Proof in the right place")}
          >
            {t(
              "PDF envoyés et accusés de réception, joints à leur candidature. Un document envoyé ne change plus.",
              "Sent PDFs and acknowledgements, attached to their application. A sent document never changes.",
            )}
          </Feature>
          <Feature
            icon="globe"
            title={t("Partout, même hors ligne", "Anywhere, even offline")}
          >
            {t(
              "Installable sur ordinateur et sur téléphone. L'éditeur de CV est fait pour un grand écran.",
              "Installs on a computer or a phone. The CV editor is made for a larger screen.",
            )}
          </Feature>
        </ul>
      </section>

      <section
        className={cn(container, "pb-16 md:pb-24")}
        aria-labelledby="closer"
      >
        <h2
          id="closer"
          className="text-center font-display text-2xl font-semibold tracking-tight"
        >
          {t("De plus près", "A closer look")}
        </h2>
        <div className="mt-10 flex flex-col gap-14 md:gap-20">
          <Closer
            title={t("Vous écrivez sur la page", "You write on the page")}
            text={t(
              "Le CV s'édite tel qu'il sera imprimé. L'assistant propose ses modifications en bleu ; vous décidez.",
              "The CV is edited exactly as it will print. The assistant proposes its changes in blue; you decide.",
            )}
            shot={
              <Shot
                name="editor"
                alt={t(
                  "L'éditeur de CV : la page A4 au centre, l'assistant à droite, ses propositions en bleu sur la page (données fictives).",
                  "The CV editor: the A4 page in the middle, the assistant on the right, its proposals in blue on the page (fictional data).",
                )}
              />
            }
          />
          <Closer
            flip
            title={t("Le relevé en un clic", "The record in one click")}
            text={t(
              "Choisissez la période : candidatures, réponses et démarches sont prêtes à imprimer ou à enregistrer en PDF.",
              "Pick the period: applications, answers and activities are ready to print or save as PDF.",
            )}
            shot={
              <Shot
                name="report"
                alt={t(
                  "Le relevé de recherche d'emploi, avec son en-tête, la liste des candidatures et celle des démarches (données fictives).",
                  "The job search record, with its header, the list of applications and the list of activities (fictional data).",
                )}
              />
            }
          />
        </div>
      </section>

      <section
        className="border-y border-line bg-surface"
        aria-labelledby="privacy"
      >
        <div
          className={cn(
            container,
            "grid gap-8 py-16 md:grid-cols-[2fr_3fr] md:gap-12 md:py-20",
          )}
        >
          <div>
            <span className="flex size-10 items-center justify-center rounded-full bg-green-soft text-green">
              <Icon name="lock" />
            </span>
            <h2
              id="privacy"
              className="mt-4 font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
            >
              {t(
                "Vos données restent sur votre appareil.",
                "Your data stays on your device.",
              )}
            </h2>
            <Link
              href="/privacy"
              className="mt-4 inline-block font-medium text-accent underline-offset-2 hover:underline"
            >
              {t(
                "Lire la politique de confidentialité",
                "Read the privacy policy",
              )}
            </Link>
          </div>
          <ul className="flex flex-col gap-5 text-ink-2">
            <li>
              <strong className="text-ink">
                {t("Pas de compte, pas de serveur.", "No account, no server.")}
              </strong>{" "}
              {t(
                "Ce que vous saisissez reste dans votre navigateur, et nulle part ailleurs.",
                "What you enter stays in your browser, and nowhere else.",
              )}
            </li>
            <li>
              <strong className="text-ink">
                {t("Des sauvegardes simples.", "Simple backups.")}
              </strong>{" "}
              {t(
                "Un fichier .zip à télécharger, et Carnet vous le rappelle. Avec Chrome ou Edge, une sauvegarde automatique dans un dossier de votre choix.",
                "A .zip file to download, and Carnet reminds you. With Chrome or Edge, an automatic backup to a folder of your choice.",
              )}
            </li>
            <li>
              <strong className="text-ink">
                {t(
                  "L'IA, seulement si vous le voulez.",
                  "AI only if you want it.",
                )}
              </strong>{" "}
              {t(
                "Vos demandes partent alors directement vers le service que vous avez choisi.",
                "Your requests then go straight to the service you chose.",
              )}
            </li>
          </ul>
        </div>
      </section>

      <section className={cn(container, "py-16 text-center md:py-24")}>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {started
            ? t("Votre carnet vous attend.", "Your notebook is waiting.")
            : t("Prêt à commencer ?", "Ready to start?")}
        </h2>
        <ButtonLink
          href={way}
          variant="primary"
          className={cn(big, "mt-8 w-full sm:w-auto")}
        >
          {wayIn}
        </ButtonLink>
      </section>
    </PublicFrame>
  );
}
