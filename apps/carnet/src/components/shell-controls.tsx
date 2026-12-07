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
import { Segmented } from "./ui";

export function ThemeSwitch() {
  return (
    <Segmented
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

export function LanguageSwitch() {
  const current = useUiLang();
  if (uiLangs.length <= 2) {
    return (
      <Segmented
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
          className="flex h-7 items-center gap-1 rounded-md border border-line bg-surface px-2 text-xs font-medium text-ink transition-colors hover:border-line-strong"
        >
          <span>{current.toUpperCase()}</span>
          <Icon name="chevronDown" size="xs" className="text-ink-3" />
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
              <span className="flex items-center gap-2" lang={code}>
                <span className="w-6 text-xs font-semibold text-ink-3 uppercase">
                  {code}
                </span>
                <span>{nativeLangName(code)}</span>
                {code === current && (
                  <Icon
                    name="check"
                    size="sm"
                    className="ml-auto text-accent"
                  />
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
      <p className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-ink-3">
        <Icon name="lock" size="xs" className="shrink-0" />
        {t("shell.yourDataStaysOnYour")}
      </p>
      <Link
        href="/about"
        onClick={close}
        className="flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-base hover:bg-hover"
      >
        <Icon name="info" size="sm" className="text-ink-3" />
        {t("shell.aboutCarnet")}
      </Link>
      <Link
        href="/privacy"
        onClick={close}
        className="flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-base hover:bg-hover"
      >
        <Icon name="lock" size="sm" className="text-ink-3" />
        {t("nav.privacy")}
      </Link>
      <a
        href="https://github.com/Simon-Fontaine/carnet"
        target="_blank"
        rel="noreferrer"
        onClick={close}
        className="flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-base hover:bg-hover"
      >
        <Icon name="external" size="sm" className="text-ink-3" />
        {t("shell.sourceCodeAgpl30")}
      </a>
      <div className="px-2.5 pt-1 pb-1.5">
        <Credit />
      </div>
    </>
  );
}

/** Theme, language, about, privacy, source code and credit: the end of a menu. */
export function DisplayItems({ close }: { close: () => void }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3 px-2.5 py-1.5">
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
      className={cn(
        "text-xs text-ink-3 underline-offset-2 hover:text-ink-2 hover:underline",
        className,
      )}
    >
      {t("shell.madeBySimonFontaine")}
    </a>
  );
}

export function Logo({ withName }: { withName?: boolean }) {
  return (
    <Link
      href="/"
      aria-label="Carnet"
      className="flex items-center gap-2.5 px-1.5"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-ink shadow-sm">
        <Icon name="logo" size="lg" />
      </span>
      <span
        className={cn(
          "font-display text-lg font-semibold tracking-tight",
          !withName && "hidden lg:inline",
        )}
      >
        Carnet
      </span>
    </Link>
  );
}
