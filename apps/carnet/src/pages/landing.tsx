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
  const lang = useUiLang();
  const theme = useDark() ? "dark" : "light";
  const wanted = `${lang}-${theme}`;
  const fallback = `en-${theme}`;
  // Fall back to English if a future UI language lacks screenshots, and hide
  // offline if neither screenshot has been cached yet.
  const [failed, setFailed] = useState("");
  const variant = failed === wanted && wanted !== fallback ? fallback : wanted;
  if (failed === variant) return null;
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
          onError={() => setFailed(variant)}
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
    ? t("common.openCarnet")
    : t("common.getStarted");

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
            {t("landing.yourJobSearchInGood")}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-balance text-ink-2">
            {t("landing.applicationsActivitiesCvsAndLetters")}
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <ButtonLink href={way} variant="primary" className={big}>
              {wayIn}
            </ButtonLink>
            {!started && (
              <Button className={big} busy={busy} onClick={demo}>
                {t("landing.tryTheDemo")}
              </Button>
            )}
          </div>
          <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-sm text-ink-3">
            <li className="inline-flex items-center gap-1.5">
              <Icon name="check" size="xs" />
              {t("landing.freeNoAccount")}
            </li>
            <li className="inline-flex items-center gap-1.5">
              <Icon name="lock" size="xs" />
              {t("landing.yourDataStaysOnYour")}
            </li>
          </ul>
        </div>
        <Shot
          name="today"
          phone
          eager
          alt={t("landing.carnetsTodayPageFollowUps")}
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
          {t("landing.everythingYouNeedNothingMore")}
        </h2>
        <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          <Feature
            icon="applications"
            title={t("landing.everyApplicationFollowed")}
          >
            {t("landing.whereYouStandWhatsWaiting")}
          </Feature>
          <Feature
            icon="documents"
            title={t("landing.aCvForEachOffer")}
          >
            {t("landing.oneProfileForAllYour")}
          </Feature>
          <Feature
            icon="report"
            title={t("landing.theRecordReadyToHand")}
          >
            {t("landing.yourApplicationsAndActivitiesOver")}
          </Feature>
          <Feature
            icon="sparkles"
            title={t("landing.anAssistantIfYouLike")}
          >
            {t("landing.itTailorsYourCvsAnd")}
          </Feature>
          <Feature
            icon="archive"
            title={t("landing.proofInTheRightPlace")}
          >
            {t("landing.sentPdfsAndAcknowledgementsAttached")}
          </Feature>
          <Feature
            icon="globe"
            title={t("landing.anywhereEvenOffline")}
          >
            {t("landing.installsOnAComputerOr")}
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
          {t("landing.aCloserLook")}
        </h2>
        <div className="mt-10 flex flex-col gap-14 md:gap-20">
          <Closer
            title={t("landing.youWriteOnThePage")}
            text={t("landing.theCvIsEditedExactly")}
            shot={
              <Shot
                name="editor"
                alt={t("landing.theCvEditorTheA4")}
              />
            }
          />
          <Closer
            flip
            title={t("landing.theRecordInOneClick")}
            text={t("landing.pickThePeriodApplicationsAnswers")}
            shot={
              <Shot
                name="report"
                alt={t("landing.theJobSearchRecordWith")}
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
              {t("landing.yourDataStaysOnYour2")}
            </h2>
            <Link
              href="/privacy"
              className="mt-4 inline-block font-medium text-accent underline-offset-2 hover:underline"
            >
              {t("landing.readThePrivacyPolicy")}
            </Link>
          </div>
          <ul className="flex flex-col gap-5 text-ink-2">
            <li>
              <strong className="text-ink">
                {t("landing.noAccountNoServer")}
              </strong>{" "}
              {t("landing.whatYouEnterStaysIn")}
            </li>
            <li>
              <strong className="text-ink">
                {t("landing.simpleBackups")}
              </strong>{" "}
              {t("landing.aZipFileToDownload")}
            </li>
            <li>
              <strong className="text-ink">
                {t("landing.aiOnlyIfYouWant")}
              </strong>{" "}
              {t("landing.yourRequestsThenGoStraight")}
            </li>
          </ul>
        </div>
      </section>

      <section className={cn(container, "py-16 text-center md:py-24")}>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {started
            ? t("landing.yourNotebookIsWaiting")
            : t("landing.readyToStart")}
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
