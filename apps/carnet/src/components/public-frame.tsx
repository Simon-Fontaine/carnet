/** The frame of the pages seen before starting: landing, welcome, privacy. */
import type { ReactNode } from "react";
import { t } from "~/i18n";
import { Link } from "~/router";
import { ConsentLink } from "./consent";
import { Credit, LanguageSwitch, Logo, ThemeSwitch } from "./shell";

const footerLink = "underline-offset-2 hover:text-ink-2 hover:underline";

export function PublicFrame({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-surface px-3 py-2 shadow-md focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("Aller au contenu", "Skip to content")}
      </a>
      <header className="mx-auto flex w-full max-w-300 items-center gap-3 px-4 py-4 sm:px-6 lg:px-10">
        <Logo withName />
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <ThemeSwitch />
          <LanguageSwitch />
          {/* Small screens: no room. The landing has its own buttons. */}
          {action && <div className="hidden sm:block">{action}</div>}
        </div>
      </header>
      <main id="content" className="flex-1 text-md">
        {children}
      </main>
      <footer className="mx-auto flex w-full max-w-300 flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-4 py-6 text-sm text-ink-3 sm:px-6 lg:px-10">
        <Link href="/about" className={footerLink}>
          {t("À propos", "About")}
        </Link>
        <Link href="/privacy" className={footerLink}>
          {t("Confidentialité", "Privacy")}
        </Link>
        <ConsentLink className={footerLink} />
        <a
          href="https://github.com/Simon-Fontaine/carnet"
          target="_blank"
          rel="noreferrer"
          className={footerLink}
        >
          {t("Code source (AGPL-3.0)", "Source code (AGPL-3.0)")}
        </a>
        <Credit className="sm:ml-auto" />
      </footer>
    </div>
  );
}
