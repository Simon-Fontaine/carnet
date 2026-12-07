import { cn } from "@carnet/core/cn";
import { Icon } from "@carnet/core/icon";
import { Paper } from "@carnet/core/papicons";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { ExternalLink, Section } from "@/components/section";
import { buttonClass, link } from "@/components/ui";
import type { Content } from "@/lib/content";
import { cvPageHref } from "@/lib/cv";
import styles from "./contact.module.css";

export function ContactSection({ content }: { content: Content }) {
  const { email, social, t, locale } = content;
  const linkedin = social.find((item) => item.id === "linkedin");
  return (
    <Section id="contact" title={t.sections.contact}>
      <p className={styles.intro}>{t.contact.text}</p>
      <p className={styles.emailWrap}>
        <a href={`mailto:${email}`} className={cn(link, styles.email)}>
          {email}
        </a>
      </p>
      <div className={styles.actions} data-keep-clear>
        <CopyButton
          value={email}
          label={t.actions.copyEmail}
          copiedLabel={t.actions.copied}
        />
        <Link href={cvPageHref(locale)} className={buttonClass("secondary")}>
          <Icon glyph={Paper} size="lg" />
          {t.actions.viewCv}
        </Link>
      </div>
      {linkedin && (
        <p className={styles.linkedin}>
          {t.contact.linkedin}{" "}
          <ExternalLink
            href={linkedin.url}
            newTabLabel={t.labels.newTab}
            className={styles.linkedinLink}
          >
            LinkedIn
          </ExternalLink>
        </p>
      )}
    </Section>
  );
}
