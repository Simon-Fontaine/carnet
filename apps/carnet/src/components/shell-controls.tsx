/**
 * Shared frame controls used by both the app shell and public pages:
 * logo, theme switch, language switch, about/privacy links, and author credit.
 */
import { cn } from "@carnet/core/cn";
import { nativeLangName, uiLangs } from "@carnet/core/text";
import { setUiLang, t, useUiLang } from "~/i18n";
import { setTheme, useTheme } from "~/lib/theme";
import { Link } from "~/router";
import { Icon } from "./icons";
import { MenuItem, MenuSeparator, Popover } from "./overlays";
import styles from "./shell-controls.module.css";
import { Segmented } from "./ui";

export function ThemeSwitch({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <Segmented
      size={size}
      label={t("shell.theme")}
      value={useTheme()}
      onChange={setTheme}
      options={[
        { value: "light", icon: "sun", label: t("shell.light") },
        { value: "dark", icon: "moon", label: t("shell.dark") },
        {
          value: "system",
          icon: "system",
          label: t("shell.likeTheSystem"),
        },
      ]}
    />
  );
}

export function LanguageSwitch({ size = "md" }: { size?: "sm" | "md" }) {
  const current = useUiLang();
  if (uiLangs.length <= 2) {
    return (
      <Segmented
        size={size}
        label={t("shell.interfaceLanguage")}
        value={current}
        onChange={setUiLang}
        options={uiLangs.map((code) => ({
          value: code,
          label: code.toUpperCase(),
          title: nativeLangName(code),
          lang: code,
        }))}
      />
    );
  }
  return (
    <Popover
      align="end"
      button={(props) => (
        <button
          type="button"
          {...props}
          aria-label={t("shell.interfaceLanguage")}
          className={styles.langBtn}
        >
          <span>{current.toUpperCase()}</span>
          <Icon name="chevronDown" size="xs" className={styles.langChevron} />
        </button>
      )}
    >
      {(close) => (
        <>
          {uiLangs.map((code) => (
            <MenuItem
              key={code}
              onSelect={() => {
                close();
                setUiLang(code);
              }}
            >
              <span className={styles.langOption} lang={code}>
                <span className={styles.langCode}>{code}</span>
                <span>{nativeLangName(code)}</span>
                {code === current && (
                  <Icon name="check" size="sm" className={styles.langCheck} />
                )}
              </span>
            </MenuItem>
          ))}
        </>
      )}
    </Popover>
  );
}

/** Privacy, about, source code and credit: inside the compact info popover and mobile menu. */
export function AboutLinks({ close }: { close: () => void }) {
  return (
    <>
      <p className={styles.privacyNote}>
        <Icon name="lock" size="xs" className={styles.lockIcon} />
        {t("shell.yourDataStaysOnYour")}
      </p>
      <Link href="/about" onClick={close} className={styles.aboutLink}>
        <Icon name="info" size="sm" className={styles.aboutIcon} />
        {t("shell.aboutCarnet")}
      </Link>
      <Link href="/privacy" onClick={close} className={styles.aboutLink}>
        <Icon name="lock" size="sm" className={styles.aboutIcon} />
        {t("nav.privacy")}
      </Link>
      <a
        href="https://github.com/Simon-Fontaine/carnet"
        target="_blank"
        rel="noreferrer"
        onClick={close}
        className={styles.aboutLink}
      >
        <Icon name="external" size="sm" className={styles.aboutIcon} />
        {t("shell.sourceCodeAgpl30")}
      </a>
      <div className={styles.creditWrap}>
        <Credit />
      </div>
    </>
  );
}

/** Theme, language, about, privacy, source code and credit: the end of a menu. */
export function DisplayItems({ close }: { close: () => void }) {
  return (
    <>
      <div className={styles.displayRow}>
        <ThemeSwitch />
        <LanguageSwitch />
      </div>
      <MenuSeparator />
      <AboutLinks close={close} />
    </>
  );
}

/** "Créé par Simon Fontaine": the only mention of the author. */
export function Credit({ className }: { className?: string }) {
  return (
    <a
      href="https://www.simonfontaine.com"
      target="_blank"
      rel="noreferrer"
      className={cn(styles.credit, className)}
    >
      {t("shell.madeBySimonFontaine")}
    </a>
  );
}

export function Logo({
  withName,
  collapsed,
}: {
  withName?: boolean;
  collapsed?: boolean;
}) {
  return (
    <Link href="/" aria-label="Carnet" className={styles.logo}>
      <span className={styles.logoMark}>
        <Icon name="logo" size="lg" />
      </span>
      <span
        className={cn(
          styles.logoName,
          !withName && styles.logoNameCompactHidden,
          collapsed && styles.logoNameCollapsed,
        )}
      >
        Carnet
      </span>
    </Link>
  );
}
