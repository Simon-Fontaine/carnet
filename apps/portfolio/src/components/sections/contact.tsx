import { cn } from "@carnet/core/cn";
import { Icon } from "@carnet/core/icon";
import { Paper } from "@carnet/core/papicons";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { ExternalLink, Section } from "@/components/section";
import { buttonClass, link } from "@/components/ui";
import type { Content } from "@/lib/content";
import { cvPageHref } from "@/lib/cv";

export function ContactSection({ content }: { content: Content }) {
  const { email, social, t, locale } = content;
  const linkedin = social.find((link) => link.id === "linkedin");
  return (
    <Section id="contact" title={t.sections.contact}>
      <p className="max-w-2xl text-lg">{t.contact.text}</p>
      <p className="mt-7">
        <a
          href={`mailto:${email}`}
          className={cn(
            link,
            "font-display text-[clamp(1.5rem,5.4vw,2.75rem)] leading-tight font-bold tracking-snug break-all",
          )}
        >
          {email}
        </a>
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-2.5" data-keep-clear>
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
        <p className="mt-7 text-muted-foreground">
          {t.contact.linkedin}{" "}
          <ExternalLink
            href={linkedin.url}
            newTabLabel={t.labels.newTab}
            className="font-semibold text-foreground"
          >
            LinkedIn
          </ExternalLink>
        </p>
      )}
    </Section>
  );
}
