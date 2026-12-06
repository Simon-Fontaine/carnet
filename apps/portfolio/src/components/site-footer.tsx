import { ArrowUp } from "@carnet/core/papicons";
import Link from "next/link";
import { ConsentLink } from "@/components/consent";
import { socialNames } from "@/components/icons";
import { ExternalLink } from "@/components/section";
import { container, LinkIcon, link } from "@/components/ui";
import type { Content } from "@/lib/content";

export function SiteFooter({ content }: { content: Content }) {
  const { profile, social, t, locale } = content;
  return (
    <footer className={container}>
      <div className="flex flex-col gap-3 border-t-2 py-7 text-meta text-muted-foreground md:flex-row md:items-center md:justify-between">
        <p>{t.footer.copyright(new Date().getFullYear(), profile.name)}</p>
        <nav aria-label={t.footer.links}>
          <ul className="flex flex-wrap items-center gap-x-6">
            {social.map((link) => (
              <li key={link.id} className="flex min-h-11 items-center">
                <ExternalLink href={link.url} newTabLabel={t.labels.newTab}>
                  {socialNames[link.id]}
                </ExternalLink>
              </li>
            ))}
            <li className="flex min-h-11 items-center">
              <Link href={`/${locale}/privacy`} className={link}>
                {t.footer.privacy}
              </Link>
            </li>
            <li className="flex min-h-11 items-center">
              <ConsentLink label={t.consent.title} />
            </li>
            <li className="flex min-h-11 items-center">
              <a href={`/${locale}#top`} className={link}>
                {t.actions.backToTop}
                <LinkIcon glyph={ArrowUp} />
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
