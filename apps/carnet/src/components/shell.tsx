/**
 * The frame of the app: a sidebar from tablets up (icons only until large
 * screens), a top bar and a tab bar on phones. Notices (demo, backup,
 * update) sit above every page; the assistant opens beside or over it.
 */
import { cn } from "@carnet/core/cn";
import { nativeLangName, uiLangs } from "@carnet/core/text";
import { lazy, type ReactNode, Suspense, useEffect, useRef } from "react";
import { locale, setUiLang, t, useUiLang } from "~/i18n";
import {
  closeAssistant,
  takeFocus,
  toggleAssistant,
  useAssistant,
} from "~/lib/assistant";
import { attentionCount, isOpen } from "~/lib/insights";
import { useMedia } from "~/lib/media";
import { useStore } from "~/lib/store";
import { setTheme, useTheme } from "~/lib/theme";
import { Link, usePathname } from "~/router";
import { Icon, type IconName } from "./icons";
import { NewApplicationDialog, openNewApplication } from "./new-application";
import { Notices } from "./notices";
import { MenuItem, MenuSeparator, Popover } from "./overlays";
import { Tour } from "./tour";
import { buttonClass, IconButton, Segmented, Spinner } from "./ui";

const AssistantDrawer = lazy(() => import("~/ai/drawer"));

type Count = "today" | "open";
interface NavItem {
  href: string;
  label: () => string;
  icon: IconName;
  count?: Count;
}

const nav: NavItem[] = [
  {
    href: "/",
    label: () => t("Aujourd'hui", "Today"),
    icon: "today",
    count: "today",
  },
  {
    href: "/applications",
    label: () => t("Candidatures", "Applications"),
    icon: "applications",
    count: "open",
  },
  {
    href: "/activities",
    label: () => t("Démarches", "Activities"),
    icon: "activities",
  },
  {
    href: "/documents",
    label: () => t("Documents", "Documents"),
    icon: "documents",
  },
  { href: "/profile", label: () => t("Profil", "Profile"), icon: "profile" },
  { href: "/report", label: () => t("Relevé", "Record"), icon: "report" },
];

const settingsItem: NavItem = {
  href: "/settings",
  label: () => t("Réglages", "Settings"),
  icon: "settings",
};

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

const navClass = (active: boolean) =>
  cn(
    // Below large screens the sidebar shows only the icon: centre it.
    "group flex h-9 items-center justify-center gap-3 rounded-md px-2.5 text-base transition-colors duration-150 lg:justify-start",
    active
      ? "bg-surface font-medium text-ink shadow-sm"
      : "text-ink-2 hover:bg-hover hover:text-ink",
  );

const navIconClass = (active: boolean) =>
  active ? "text-accent" : "text-ink-3 group-hover:text-ink-2";

/**
 * A page's count as a badge on its icon, where the icon stands alone: the
 * phone's tabs and the tablet's sidebar. It starts at the right edge of the
 * centred icon; the caller sets how high it sits.
 */
function IconCount({
  kind,
  count,
  className,
}: {
  kind: Count;
  count: number;
  className: string;
}) {
  return (
    <span
      className={cn(
        "absolute left-1/2 ml-2 min-w-4 rounded-full px-1 text-center text-2xs leading-4 tabular-nums",
        kind === "today"
          ? "bg-accent text-accent-ink"
          : "border border-line bg-sunken text-ink-2",
        className,
      )}
    >
      {count}
    </span>
  );
}

function NavLink({
  item,
  count,
  active,
}: {
  item: NavItem;
  count?: number;
  active: boolean;
}) {
  const label = item.label();
  return (
    <Link
      href={item.href}
      title={label}
      aria-current={active ? "page" : undefined}
      data-tour={item.href}
      className={cn("relative", navClass(active))}
    >
      <Icon name={item.icon} className={navIconClass(active)} />
      <span className="hidden flex-1 truncate lg:inline">{label}</span>
      <span className="sr-only lg:hidden">{label}</span>
      {item.count && count ? (
        <IconCount
          kind={item.count}
          count={count}
          className="top-1 lg:hidden"
        />
      ) : null}
      {count ? (
        <span
          className={cn(
            "hidden min-w-5 rounded-full px-1.5 text-center text-xs font-medium tabular-nums lg:inline",
            active ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2",
          )}
        >
          {count}
        </span>
      ) : null}
    </Link>
  );
}

/** The assistant's switch, among the pages of the sidebar. */
function AssistantButton() {
  const { open } = useAssistant();
  const label = t("Assistant", "Assistant");
  return (
    <button
      type="button"
      title={label}
      aria-pressed={open}
      data-tour="assistant"
      onClick={toggleAssistant}
      className={navClass(open)}
    >
      <Icon name="sparkles" className={navIconClass(open)} />
      <span className="hidden flex-1 truncate text-left lg:inline">
        {label}
      </span>
      <span className="sr-only lg:hidden">{label}</span>
    </button>
  );
}

/**
 * The assistant: beside the page on the widest screens, over it below, and
 * the whole screen on phones. It loads only once opened.
 */
function AssistantPanel() {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!takeFocus()) return;
    const opener = document.activeElement;
    panel.current?.focus();
    return () => {
      // Closed from inside: the focus goes back where it came from.
      if (
        opener instanceof HTMLElement &&
        opener.isConnected &&
        document.activeElement === document.body
      )
        opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-label={t("Assistant", "Assistant")}
      onKeyDown={(e) => {
        // Escape closes a menu inside first.
        if (
          e.key === "Escape" &&
          !e.currentTarget.querySelector(":popover-open")
        )
          closeAssistant();
      }}
      className="fixed inset-0 z-50 flex shrink-0 flex-col bg-surface outline-none md:left-auto md:w-96 md:border-l md:border-line md:shadow-xl 2xl:sticky 2xl:z-auto 2xl:h-dvh 2xl:shadow-none print:hidden"
    >
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-ink-3">
            <Spinner />
          </div>
        }
      >
        <AssistantDrawer onClose={closeAssistant} />
      </Suspense>
    </aside>
  );
}

export function ThemeSwitch() {
  return (
    <Segmented
      label={t("Thème", "Theme")}
      value={useTheme()}
      onChange={setTheme}
      options={[
        { value: "light", icon: "sun", label: t("Clair", "Light") },
        { value: "dark", icon: "moon", label: t("Sombre", "Dark") },
        {
          value: "system",
          icon: "system",
          label: t("Comme le système", "Like the system"),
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
        label={t("Langue de l'interface", "Interface language")}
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
          aria-label={t("Langue de l'interface", "Interface language")}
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

/** Theme, language, privacy, source code and credit: the end of a menu. */
function DisplayItems({ close }: { close: () => void }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3 px-2.5 py-1.5">
        <ThemeSwitch />
        <LanguageSwitch />
      </div>
      <MenuSeparator />
      <Link
        href="/privacy"
        onClick={close}
        className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-base hover:bg-hover"
      >
        <Icon name="lock" size="sm" className="text-ink-3" />
        {t("Confidentialité", "Privacy")}
      </Link>
      <a
        href="https://github.com/Simon-Fontaine/carnet"
        target="_blank"
        rel="noreferrer"
        onClick={close}
        className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-base hover:bg-hover"
      >
        <Icon name="external" size="sm" className="text-ink-3" />
        {t("Code source (AGPL-3.0)", "Source code (AGPL-3.0)")}
      </a>
      <div className="px-2.5 pt-1 pb-1.5">
        <Credit />
      </div>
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
      {t("Créé par Simon Fontaine", "Made by Simon Fontaine")}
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

/** Phones: five tabs, the rest under "Plus". */
function TabBar({
  counts,
  inert,
}: {
  counts: Record<Count, number>;
  inert: boolean;
}) {
  const pathname = usePathname();
  const tabs = nav.slice(0, 4);
  const more = [...nav.slice(4), settingsItem];
  const moreActive = more.some((item) => isActive(pathname, item.href));
  return (
    <nav
      aria-label={t("Navigation", "Navigation")}
      inert={inert}
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden"
    >
      {tabs.map((item) => {
        const active = isActive(pathname, item.href);
        const count = item.count ? counts[item.count] : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            data-tour={item.href}
            className={cn(
              "relative flex h-14 flex-col items-center justify-center gap-0.5 text-2xs font-medium",
              active ? "text-accent" : "text-ink-2",
            )}
          >
            <Icon name={item.icon} />
            <span className="max-w-full truncate px-1">{item.label()}</span>
            {item.count && count > 0 && (
              <IconCount kind={item.count} count={count} className="top-1.5" />
            )}
          </Link>
        );
      })}
      <Popover
        align="end"
        className="mb-2"
        button={(props) => (
          <button
            type="button"
            {...props}
            data-tour="more"
            className={cn(
              "flex h-14 w-full flex-col items-center justify-center gap-0.5 text-2xs font-medium",
              moreActive ? "text-accent" : "text-ink-2",
            )}
          >
            <Icon name="more" />
            {t("Plus", "More")}
          </button>
        )}
      >
        {(close) => <MoreMenu items={more} close={close} />}
      </Popover>
    </nav>
  );
}

function MoreMenu({ items, close }: { items: NavItem[]; close: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex flex-col">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={close}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-base transition-colors",
              active
                ? "bg-accent-soft font-medium text-accent"
                : "hover:bg-hover",
            )}
          >
            <Icon
              name={item.icon}
              size="sm"
              className={active ? "text-accent" : "text-ink-3"}
            />
            {item.label()}
          </Link>
        );
      })}
      <MenuSeparator />
      <DisplayItems close={close} />
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const store = useStore();
  const pathname = usePathname();
  const assistant = useAssistant();
  // On phones the assistant covers the page: what is under it is out of reach.
  const covered = useMedia("(width < 48rem)") && assistant.open;
  const counts: Record<Count, number> = {
    today: attentionCount(store),
    open: store.applications.filter((a) => isOpen(a, store.settings)).length,
  };
  const collator = new Intl.Collator(locale());
  const companies = [...new Set(store.applications.map((a) => a.company))].sort(
    (a, b) => collator.compare(a, b),
  );

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface px-3 py-2 shadow-md focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("Aller au contenu", "Skip to content")}
      </a>
      <aside className="sticky top-0 hidden h-dvh w-16 shrink-0 flex-col border-r border-line bg-sunken px-2.5 py-4 md:flex lg:w-60 lg:px-3 print:hidden">
        <div className="mb-5">
          <Logo />
        </div>
        <button
          type="button"
          onClick={openNewApplication}
          title={t("Nouvelle candidature", "New application")}
          className={buttonClass("primary", "md", "mb-5 h-9")}
        >
          <Icon name="plus" />
          <span className="hidden lg:inline">
            {t("Nouvelle candidature", "New application")}
          </span>
          <span className="sr-only lg:hidden">
            {t("Nouvelle candidature", "New application")}
          </span>
        </button>
        <nav
          aria-label={t("Navigation", "Navigation")}
          className="flex flex-col gap-0.5"
        >
          {nav.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              count={item.count ? counts[item.count] : undefined}
              active={isActive(pathname, item.href)}
            />
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2">
          <div className="flex flex-col gap-0.5">
            <AssistantButton />
            <NavLink
              item={settingsItem}
              active={isActive(pathname, settingsItem.href)}
            />
          </div>
          <div className="flex justify-center lg:hidden">
            <Popover
              button={(props) => (
                <button
                  type="button"
                  {...props}
                  title={t(
                    "Affichage et confidentialité",
                    "Display and privacy",
                  )}
                  aria-label={t(
                    "Affichage et confidentialité",
                    "Display and privacy",
                  )}
                  className="flex h-9 w-full items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-hover hover:text-ink"
                >
                  <Icon name="more" />
                </button>
              )}
            >
              {(close) => (
                <div className="flex flex-col">
                  <DisplayItems close={close} />
                </div>
              )}
            </Popover>
          </div>
          {/* Preferences, then the privacy promise (it opens the privacy
              page) and one quiet line for the licence and the credit. */}
          <div className="mt-2 hidden flex-col gap-4 border-t border-line pt-4 lg:flex">
            <div className="flex items-center justify-between gap-2">
              <ThemeSwitch />
              <LanguageSwitch />
            </div>
            <div className="flex flex-col gap-1.5 px-1 text-xs whitespace-nowrap">
              <Link
                href="/privacy"
                title={t("Confidentialité", "Privacy")}
                className="flex items-center gap-1.5 text-ink-2 underline-offset-2 hover:text-ink hover:underline"
              >
                <Icon name="lock" size="sm" className="shrink-0 text-ink-3" />
                {t(
                  "Vos données restent chez vous",
                  "Your data stays on your device",
                )}
              </Link>
              <p className="flex items-center gap-1.5 text-ink-3">
                <a
                  href="https://github.com/Simon-Fontaine/carnet"
                  target="_blank"
                  rel="noreferrer"
                  title={t("Code source", "Source code")}
                  className="underline-offset-2 hover:text-ink-2 hover:underline"
                >
                  AGPL-3.0
                </a>
                <span aria-hidden="true">·</span>
                <Credit />
              </p>
            </div>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col" inert={covered}>
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-bg/95 px-4 backdrop-blur md:hidden print:hidden">
          <Logo withName />
          <div className="flex items-center gap-2">
            <IconButton
              icon="sparkles"
              label={t("Assistant", "Assistant")}
              aria-pressed={assistant.open}
              data-tour="assistant"
              onClick={toggleAssistant}
              className="size-9"
            />
            <button
              type="button"
              onClick={openNewApplication}
              className={buttonClass("primary", "md", "h-9")}
            >
              <Icon name="plus" />
              {t("Candidature", "Application")}
            </button>
          </div>
        </header>
        <Notices />
        <main
          id="main"
          tabIndex={-1}
          className="min-w-0 flex-1 pb-20 outline-none md:pb-0"
        >
          {children}
        </main>
      </div>
      {assistant.open && <AssistantPanel />}
      <TabBar counts={counts} inert={covered} />
      <NewApplicationDialog companies={companies} />
      <Tour />
    </div>
  );
}

/**
 * The frame of every page: one width, so titles stay put from page to page.
 * A form narrows itself.
 */
export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-300 px-4 pt-6 pb-16 sm:px-6 md:pt-10 lg:px-10">
      {children}
    </div>
  );
}
