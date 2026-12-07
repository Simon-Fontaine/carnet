import { ArrowUp } from "@carnet/core/papicons";
import Link from "next/link";
import { ConsentLink } from "@/components/consent";
import { socialNames } from "@/components/icons";
import { ExternalLink } from "@/components/section";
import { container, LinkIcon, link } from "@/components/ui";
import type { Content } from "@/lib/content";
import styles from "./site-footer.module.css";

export function SiteFooter({ content }: { content: Content }) {
  const { profile, social, t, locale } = content;
  return (
    <footer className={container}>
      <div className={styles.inner}>
        <p>{t.footer.copyright(new Date().getFullYear(), profile.name)}</p>
        <nav aria-label={t.footer.links}>
          <ul className={styles.list}>
            {social.map((item) => (
              <li key={item.id} className={styles.item}>
                <ExternalLink href={item.url} newTabLabel={t.labels.newTab}>
                  {socialNames[item.id]}
                </ExternalLink>
              </li>
            ))}
            <li className={styles.item}>
              <Link href={`/${locale}/privacy`} className={link}>
                {t.footer.privacy}
              </Link>
            </li>
            <li className={styles.item}>
              <ConsentLink label={t.consent.title} />
            </li>
            <li className={styles.item}>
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
