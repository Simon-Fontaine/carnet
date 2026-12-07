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
import styles from "./landing.module.css";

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
    <figure className={cn(styles.shot, className)}>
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
          className={styles.shotImg}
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
    <li className={styles.feature}>
      <span className={styles.featureIcon}>
        <Icon name={icon} />
      </span>
      <div>
        <h3 className={styles.featureTitle}>{title}</h3>
        <p className={styles.featureBody}>{children}</p>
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
    <div className={styles.closer}>
      <div className={cn(styles.closerCopy, flip && styles.closerCopyFlip)}>
        <h3 className={styles.closerTitle}>{title}</h3>
        <p className={styles.closerText}>{text}</p>
      </div>
      <div className={styles.closerShot}>{shot}</div>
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
  const wayIn = started ? t("common.openCarnet") : t("common.getStarted");

  return (
    <PublicFrame
      action={
        <ButtonLink href={way} variant="primary">
          {wayIn}
        </ButtonLink>
      }
    >
      <section className={cn(styles.container, styles.hero)}>
        <div className={styles.heroInner}>
          <h1 className={styles.heroTitle}>
            {t("landing.yourJobSearchInGood")}
          </h1>
          <p className={styles.heroLead}>
            {t("landing.applicationsActivitiesCvsAndLetters")}
          </p>
          <div className={styles.heroActions}>
            <ButtonLink href={way} variant="primary" className={styles.big}>
              {wayIn}
            </ButtonLink>
            {!started && (
              <Button className={styles.big} busy={busy} onClick={demo}>
                {t("landing.tryTheDemo")}
              </Button>
            )}
          </div>
          <ul className={styles.heroTrust}>
            <li className={styles.heroTrustItem}>
              <Icon name="check" size="xs" />
              {t("landing.freeNoAccount")}
            </li>
            <li className={styles.heroTrustItem}>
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
          className={styles.heroShot}
        />
      </section>

      <section
        className={cn(styles.container, styles.section)}
        aria-labelledby="features"
      >
        <h2 id="features" className={styles.sectionHeading}>
          {t("landing.everythingYouNeedNothingMore")}
        </h2>
        <ul className={styles.featuresGrid}>
          <Feature
            icon="applications"
            title={t("landing.everyApplicationFollowed")}
          >
            {t("landing.whereYouStandWhatsWaiting")}
          </Feature>
          <Feature icon="documents" title={t("landing.aCvForEachOffer")}>
            {t("landing.oneProfileForAllYour")}
          </Feature>
          <Feature icon="report" title={t("landing.theRecordReadyToHand")}>
            {t("landing.yourApplicationsAndActivitiesOver")}
          </Feature>
          <Feature icon="sparkles" title={t("landing.anAssistantIfYouLike")}>
            {t("landing.itTailorsYourCvsAnd")}
          </Feature>
          <Feature icon="archive" title={t("landing.proofInTheRightPlace")}>
            {t("landing.sentPdfsAndAcknowledgementsAttached")}
          </Feature>
          <Feature icon="globe" title={t("landing.anywhereEvenOffline")}>
            {t("landing.installsOnAComputerOr")}
          </Feature>
        </ul>
      </section>

      <section
        className={cn(styles.container, styles.section)}
        aria-labelledby="closer"
      >
        <h2 id="closer" className={styles.sectionHeading}>
          {t("landing.aCloserLook")}
        </h2>
        <div className={styles.closerList}>
          <Closer
            title={t("landing.youWriteOnThePage")}
            text={t("landing.theCvIsEditedExactly")}
            shot={<Shot name="editor" alt={t("landing.theCvEditorTheA4")} />}
          />
          <Closer
            flip
            title={t("landing.theRecordInOneClick")}
            text={t("landing.pickThePeriodApplicationsAnswers")}
            shot={
              <Shot name="report" alt={t("landing.theJobSearchRecordWith")} />
            }
          />
        </div>
      </section>

      <section className={styles.privacyBand} aria-labelledby="privacy">
        <div className={cn(styles.container, styles.privacyGrid)}>
          <div>
            <span className={styles.privacyIcon}>
              <Icon name="lock" />
            </span>
            <h2 id="privacy" className={styles.privacyHeading}>
              {t("landing.yourDataStaysOnYour2")}
            </h2>
            <Link href="/privacy" className={styles.privacyLink}>
              {t("landing.readThePrivacyPolicy")}
            </Link>
          </div>
          <ul className={styles.privacyList}>
            <li>
              <strong>{t("landing.noAccountNoServer")}</strong>{" "}
              {t("landing.whatYouEnterStaysIn")}
            </li>
            <li>
              <strong>{t("landing.simpleBackups")}</strong>{" "}
              {t("landing.aZipFileToDownload")}
            </li>
            <li>
              <strong>{t("landing.aiOnlyIfYouWant")}</strong>{" "}
              {t("landing.yourRequestsThenGoStraight")}
            </li>
          </ul>
        </div>
      </section>

      <section className={cn(styles.container, styles.ctaSection)}>
        <h2 className={styles.ctaHeading}>
          {started
            ? t("landing.yourNotebookIsWaiting")
            : t("landing.readyToStart")}
        </h2>
        <ButtonLink
          href={way}
          variant="primary"
          className={cn(styles.big, styles.ctaBtn)}
        >
          {wayIn}
        </ButtonLink>
      </section>
    </PublicFrame>
  );
}
