/** The frame of the pages seen before starting: landing, welcome, privacy. */
import type { ReactNode } from "react";
import { t } from "~/i18n";
import { Link } from "~/router";
import { ConsentLink } from "./consent";
import styles from "./public-frame.module.css";
import { Credit, LanguageSwitch, Logo, ThemeSwitch } from "./shell-controls";

export function PublicFrame({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <a href="#content" className={styles.skipLink}>
        {t("shell.skipToContent")}
      </a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Logo withName />
          <div className={styles.controls}>
            <ThemeSwitch />
            <LanguageSwitch />
            {/* Small screens: no room. The landing has its own buttons. */}
            {action && <div className={styles.actionWrap}>{action}</div>}
          </div>
        </div>
      </header>
      <main id="content" className={styles.main}>
        {children}
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.brand}>
            <Logo withName />
            <p className={styles.tagline}>
              {t("publicFrame.theJobSearchNotebookThat")}
            </p>
          </div>
          <ul className={styles.links}>
            <li>
              <Link href="/about" className={styles.footerLink}>
                {t("publicFrame.about")}
              </Link>
            </li>
            <li>
              <Link href="/privacy" className={styles.footerLink}>
                {t("nav.privacy")}
              </Link>
            </li>
            <li>
              <ConsentLink className={styles.footerLink} />
            </li>
            <li>
              <a
                href="https://github.com/Simon-Fontaine/carnet"
                target="_blank"
                rel="noreferrer"
                className={styles.footerLink}
              >
                {t("shell.sourceCodeAgpl30")}
              </a>
            </li>
          </ul>
        </div>
        <div className={styles.footerBottom}>
          <div className={styles.creditRow}>
            <Credit />
          </div>
        </div>
      </footer>
    </div>
  );
}
