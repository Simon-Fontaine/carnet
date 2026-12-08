import { cn } from "@carnet/core/cn";
import type { Metadata } from "next";
import { buttonClass, container } from "@/components/ui";
import { ui } from "@/content/ui";
import { defaultLocale, locales } from "@/i18n/config";
import { themeScript } from "@/lib/theme";
import { fontVariables } from "./fonts";
import "./globals.css";
import styles from "./layout.module.css";

/*
 * 404 page for every unknown URL (including /fr/… and /en/…).
 * The site's root layout lives under the dynamic [locale] segment, so Next.js
 * cannot server-render a localized not-found there; this page is bilingual.
 */
export const metadata: Metadata = {
  title: locales.map((l) => ui.errors.notFoundTitle[l]).join(" · "),
  robots: { index: false },
};

export default function GlobalNotFound() {
  const e = ui.errors;
  return (
    <html
      lang={defaultLocale}
      className={fontVariables}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static theme bootstrap (no user input). */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <main className={cn(container, styles.notFound)}>
          <p className={styles.notFoundCode}>404</p>
          {locales.map((locale, index) => {
            const Heading = index === 0 ? "h1" : "h2";
            return (
              <div key={locale} lang={locale} className={styles.notFoundLocale}>
                <Heading className={styles.statusHeading}>
                  {e.notFoundTitle[locale]}
                </Heading>
                <p className={styles.statusText}>{e.notFoundText[locale]}</p>
                <a
                  href={`/${locale}`}
                  className={buttonClass(index === 0 ? "primary" : "secondary")}
                >
                  {e.home[locale]}
                </a>
              </div>
            );
          })}
        </main>
      </body>
    </html>
  );
}
