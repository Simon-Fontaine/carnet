/** /privacy — what stays on the device, and the few things that leave it. */
import { type ReactNode, useEffect } from "react";
import { ConsentLink } from "~/components/consent";
import { PublicFrame } from "~/components/public-frame";
import { RichText } from "~/components/rich-text";
import { ButtonLink } from "~/components/ui";
import { locale, t, useUiLang } from "~/i18n";
import { useStore } from "~/lib/store";
import { useHash } from "~/router";
import styles from "./privacy.module.css";

const UPDATED = "2026-12-06";
const SOURCE = "https://github.com/Simon-Fontaine/carnet";

function H2({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className={styles.h2}>
      {children}
    </h2>
  );
}

function H3({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h3 id={id} className={styles.h3}>
      {children}
    </h3>
  );
}

const Code = ({ children }: { children: ReactNode }) => (
  <code className={styles.code}>{children}</code>
);

export default function Privacy() {
  useUiLang();
  const store = useStore();
  const started = Boolean(store.startedAt);
  const hash = useHash();
  // /privacy#analytics: this page loads after the app, so it scrolls itself.
  useEffect(() => {
    if (hash) document.getElementById(hash)?.scrollIntoView({ block: "start" });
  }, [hash]);

  const updatedDate = new Intl.DateTimeFormat(locale(), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${UPDATED}T12:00:00Z`));

  return (
    <PublicFrame
      action={
        <ButtonLink href={started ? "/" : "/welcome"} variant="primary">
          {started ? t("common.openCarnet") : t("common.getStarted")}
        </ButtonLink>
      }
    >
      <article className={styles.article}>
        <h1 className={styles.title}>{t("privacy.title")}</h1>
        <p className={styles.updated}>
          {t("privacy.updated", { date: updatedDate })}
        </p>
        <p className={styles.intro}>
          <RichText
            id="privacy.intro"
            tags={{ strong: (children) => <strong>{children}</strong> }}
          />
        </p>

        <H2>{t("privacy.device.heading")}</H2>
        <ul>
          <li>{t("privacy.device.storage")}</li>
          <li>
            <RichText
              id="privacy.device.clearWarning"
              tags={{ strong: (children) => <strong>{children}</strong> }}
            />
          </li>
          <li>{t("privacy.device.backup")}</li>
          <li>{t("privacy.device.aiKeys")}</li>
        </ul>

        <H2>{t("privacy.leaves.heading")}</H2>
        <H3>{t("privacy.hosting.heading")}</H3>
        <p>{t("privacy.hosting.body")}</p>

        <H3 id="analytics">{t("privacy.analytics.heading")}</H3>
        <p>
          <RichText
            id="privacy.analytics.body"
            tags={{
              code: (children) => <Code>{children}</Code>,
              consent: <ConsentLink className={styles.link} />,
            }}
          />
        </p>

        <H3>{t("privacy.ai.heading")}</H3>
        <p>
          <RichText
            id="privacy.ai.intro"
            tags={{ code: (children) => <Code>{children}</Code> }}
          />
        </p>
        <ul>
          <li>{t("privacy.ai.editor")}</li>
          <li>{t("privacy.ai.otherPages")}</li>
          <li>{t("privacy.ai.neverSent")}</li>
          <li>{t("privacy.ai.pasteMode")}</li>
        </ul>
        <p>{t("privacy.ai.csp")}</p>

        <H2>{t("privacy.rights.heading")}</H2>
        <p>{t("privacy.rights.body")}</p>

        <H2>{t("privacy.source.heading")}</H2>
        <p>
          <RichText
            id="privacy.source.body"
            tags={{
              source: (children) => (
                <a
                  href={SOURCE}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.link}
                >
                  {children}
                </a>
              ),
            }}
          />
        </p>
      </article>
    </PublicFrame>
  );
}
