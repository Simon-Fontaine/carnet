/**
 * The landing page ("/" before starting, and /about): a hero with the way
 * in, three chapters with screenshots of the demo, what happens to your
 * data, and the way in again.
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

type ShotName = "today" | "today-phone" | "editor" | "report";

/** Phone shots are 390 × 720 at 2×, the others 1440 × 900 at 1.5×. */
const size = (name: ShotName) =>
  name.endsWith("-phone")
    ? { width: 780, height: 1440 }
    : { width: 1440, height: 900 };

/**
 * A screenshot of the demo in the interface's language and theme; `small`
 * takes its place on screens under 640 px.
 */
function Shot({
  name,
  small,
  alt,
  eager = false,
  className,
}: {
  name: ShotName;
  small?: ShotName;
  alt: string;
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
  const src = (shot: ShotName) => `/screens/${shot}-${variant}.webp`;
  return (
    <picture className={className}>
      {small && (
        <source
          media="(max-width: 639px)"
          srcSet={src(small)}
          {...size(small)}
        />
      )}
      <img
        src={src(name)}
        alt={alt}
        {...size(name)}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        onError={() => setFailed(variant)}
        className={styles.shotImg}
      />
    </picture>
  );
}

/** A chapter of the story: what it does, then what it looks like. */
function Chapter({
  id,
  index,
  kicker,
  title,
  text,
  points,
  flip = false,
  device = false,
  children,
}: {
  id: string;
  index: string;
  kicker: string;
  title: string;
  text: string;
  points: string[];
  flip?: boolean;
  /** A phone screenshot, shown in a device frame rather than on a stage. */
  device?: boolean;
  children: ReactNode;
}) {
  return (
    <article
      className={cn(styles.chapter, flip && styles.chapterFlip)}
      aria-labelledby={id}
    >
      <div className={styles.chapterCopy}>
        <p className={styles.kicker}>
          <span className={styles.kickerIndex}>{index}</span>
          {kicker}
        </p>
        <h2 id={id} className={styles.chapterTitle}>
          {title}
        </h2>
        <p className={styles.chapterText}>{text}</p>
        <ul className={styles.points}>
          {points.map((point) => (
            <li key={point} className={styles.point}>
              <Icon name="check" size="sm" className={styles.pointIcon} />
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className={cn(styles.stage, device && styles.stageDevice)}>
        {children}
      </div>
    </article>
  );
}

function Pledge({
  icon,
  title,
  children,
}: {
  icon: IconName;
  title: string;
  children: string;
}) {
  return (
    <li className={styles.promise}>
      <span className={styles.promiseIcon}>
        <Icon name={icon} />
      </span>
      <h3 className={styles.promiseTitle}>{title}</h3>
      <p className={styles.promiseText}>{children}</p>
    </li>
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
  const actions = (
    <div className={styles.actions}>
      <ButtonLink href={way} variant="primary" className={styles.big}>
        {wayIn}
      </ButtonLink>
      {!started && (
        <Button className={styles.big} busy={busy} onClick={demo}>
          {t("landing.tryTheDemo")}
        </Button>
      )}
    </div>
  );

  return (
    <PublicFrame
      action={
        <ButtonLink href={way} variant="primary">
          {wayIn}
        </ButtonLink>
      }
    >
      <section className={styles.hero}>
        <div className={cn(styles.container, styles.heroGrid)}>
          <div className={styles.heroCopy}>
            <h1 className={styles.heroTitle}>
              {t("landing.yourJobSearchInGood")}
            </h1>
            <p className={styles.heroLead}>
              {t("landing.followEveryApplicationTailor")}
            </p>
            {actions}
            <ul className={styles.facts}>
              <li className={styles.fact}>
                <Icon name="check" size="xs" />
                {t("landing.freeNoAccount")}
              </li>
              <li className={styles.fact}>
                <Icon name="check" size="xs" />
                {t("landing.worksOffline")}
              </li>
              <li className={styles.fact}>
                <Icon name="check" size="xs" />
                {t("landing.openSource")}
              </li>
            </ul>
          </div>
          <Shot
            name="today"
            small="today-phone"
            eager
            alt={t("landing.carnetsTodayPageFollowUps")}
            className={styles.heroShot}
          />
        </div>
      </section>

      <div className={cn(styles.container, styles.story)}>
        <Chapter
          id="daily"
          index="01"
          device
          kicker={t("landing.everyDay")}
          title={t("landing.knowWhatToDoNext")}
          text={t("landing.todayGathersYourFollowUps")}
          points={[
            t("landing.aReminderWhenAnApplication"),
            t("landing.activitiesLoggedInAFew"),
            t("landing.onYourPhoneAsOn"),
          ]}
        >
          <Shot
            name="today-phone"
            small="today"
            alt={t("landing.carnetsTodayPageFollowUps")}
            className={cn(styles.stageShot, styles.phoneShot)}
          />
        </Chapter>
        <Chapter
          id="editor"
          index="02"
          flip
          kicker={t("landing.theEditor")}
          title={t("landing.writeOnThePageYoull")}
          text={t("landing.cvsAndLettersAreEdited")}
          points={[
            t("landing.oneProfileForEveryCv"),
            t("landing.cleanPdfsWithClickableLinks"),
            t("landing.theAssistantSuggestsInBlue"),
          ]}
        >
          <Shot
            name="editor"
            alt={t("landing.theCvEditorTheA4")}
            className={styles.stageShot}
          />
        </Chapter>
        <Chapter
          id="record"
          index="03"
          kicker={t("landing.theRecord")}
          title={t("landing.proveYourSearchInOne")}
          text={t("landing.pickAPeriodApplicationsReplies")}
          points={[
            t("landing.sentDocumentsKeptUnchangedWith"),
            t("landing.acknowledgementsAndRepliesFiled"),
          ]}
        >
          <Shot
            name="report"
            alt={t("landing.theJobSearchRecordWith")}
            className={styles.stageShot}
          />
        </Chapter>
      </div>

      <section className={styles.trust} aria-labelledby="trust">
        <div className={styles.container}>
          <h2 id="trust" className={styles.trustHeading}>
            {t("landing.yourDataStaysOnYour")}
          </h2>
          <ul className={styles.promises}>
            <Pledge icon="lock" title={t("landing.storedInYourBrowser")}>
              {t("landing.noAccountNoServerNo")}
            </Pledge>
            <Pledge icon="sparkles" title={t("landing.aiOnYourTerms")}>
              {t("landing.offUntilYouConnectOpenrouter")}
            </Pledge>
            <Pledge icon="globe" title={t("landing.openSource")}>
              {t("landing.underTheAgpl30Licence")}
            </Pledge>
          </ul>
          <div className={styles.trustLinks}>
            <Link href="/privacy" className={styles.trustLink}>
              {t("landing.readThePrivacyPolicy")}
              <Icon name="arrowRight" size="sm" />
            </Link>
            <a
              href="https://github.com/Simon-Fontaine/carnet"
              target="_blank"
              rel="noreferrer"
              className={styles.trustLink}
            >
              {t("landing.sourceCodeOnGithub")}
              <Icon name="arrowRightUp" size="sm" />
            </a>
          </div>
        </div>
      </section>

      <section className={cn(styles.container, styles.closing)}>
        <div className={styles.closingInner}>
          <h2 className={styles.closingHeading}>
            {started
              ? t("landing.yourNotebookIsWaiting")
              : t("landing.readyToStart")}
          </h2>
          {!started && (
            <p className={styles.closingText}>
              {t("landing.readyInAMinuteNo")}
            </p>
          )}
          {actions}
        </div>
      </section>
    </PublicFrame>
  );
}
