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
import { openQuickJump } from "./quick-jump";
import { Tour } from "./tour";
import { buttonClass, IconButton, Segmented, Spinner } from "./ui";

const Assistant = lazy(() => import("~/ai/assistant"));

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
    label: () => t("common.today"),
    icon: "today",
    count: "today",
  },
  {
    href: "/applications",
    label: () => t("nav.applications"),
    icon: "applications",
    count: "open",
  },
  {
    href: "/activities",
    label: () => t("nav.activities"),
    icon: "activities",
  },
  {
    href: "/documents",
    label: () => t("nav.documents"),
    icon: "documents",
  },
  { href: "/profile", label: () => t("nav.profile"), icon: "profile" },
  { href: "/report", label: () => t("nav.record"), icon: "report" },
];

const settingsItem: NavItem = {
  href: "/settings",
  label: () => t("nav.settings"),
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
  const label = t("nav.assistant");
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
    <>
      <div
        aria-hidden="true"
        onMouseDown={closeAssistant}
        className="fixed inset-0 z-40 hidden bg-ink/20 backdrop-blur-[1px] md:block xl:hidden print:hidden"
      />
      <aside
        ref={panel}
        tabIndex={-1}
        aria-label={t("nav.assistant")}
        onKeyDown={(e) => {
          // Escape closes a menu inside first.
          if (
            e.key === "Escape" &&
            !e.currentTarget.querySelector(":popover-open")
          )
            closeAssistant();
        }}
        className="fixed inset-0 z-50 flex shrink-0 flex-col bg-surface outline-none md:left-auto md:w-96 md:border-l md:border-line md:shadow-lg xl:sticky xl:z-auto xl:h-dvh xl:shadow-none print:hidden"
      >
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center text-ink-3">
              <Spinner />
            </div>
          }
        >
          <Assistant onClose={closeAssistant} />
        </Suspense>
      </aside>
    </>
  );
}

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
function AboutLinks({ close }: { close: () => void }) {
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
function DisplayItems({ close }: { close: () => void }) {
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
      aria-label={t("shell.navigation")}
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
            {t("shell.more")}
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
              "flex items-center gap-2.5 rounded-sm px-2.5 py-2 text-base transition-colors",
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
        {t("shell.skipToContent")}
      </a>
      <aside className="sticky top-0 hidden h-dvh w-16 shrink-0 flex-col border-r border-line bg-sunken px-2.5 py-4 md:flex lg:w-60 lg:px-3 print:hidden">
        <div className="mb-5">
          <Logo />
        </div>
        <button
          type="button"
          onClick={openNewApplication}
          title={t("common.newApplication")}
          className={buttonClass("primary", "md", "mb-3 h-9")}
        >
          <Icon name="plus" />
          <span className="hidden lg:inline">{t("common.newApplication")}</span>
          <span className="sr-only lg:hidden">
            {t("common.newApplication")}
          </span>
        </button>
        <button
          type="button"
          onClick={openQuickJump}
          title={t("quickJump.title")}
          className="mb-4 flex h-8 items-center justify-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-ink-3 shadow-sm transition-colors hover:border-line-strong hover:text-ink lg:justify-start"
        >
          <Icon name="search" size="sm" className="shrink-0" />
          <span className="hidden flex-1 truncate text-left lg:inline">
            {t("quickJump.search")}
          </span>
          <span className="sr-only lg:hidden">{t("quickJump.title")}</span>
          <kbd className="hidden rounded-xs border border-line bg-sunken px-1 font-mono text-2xs text-ink-3 lg:inline">
            Ctrl K
          </kbd>
        </button>
        <nav
          aria-label={t("shell.navigation")}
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
                  title={t("shell.displayAndPrivacy")}
                  aria-label={t("shell.displayAndPrivacy")}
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
          {/* Preferences and a compact info popover for About, Privacy, AGPL and credit. */}
          <div className="mt-2 hidden items-center justify-between gap-1.5 border-t border-line pt-3 lg:flex">
            <ThemeSwitch />
            <LanguageSwitch />
            <Popover
              side="top"
              align="end"
              button={(props) => (
                <IconButton
                  icon="info"
                  label={t("shell.aboutAndPrivacy")}
                  {...props}
                />
              )}
            >
              {(close) => (
                <div className="flex min-w-56 flex-col">
                  <AboutLinks close={close} />
                </div>
              )}
            </Popover>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col" inert={covered}>
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-bg/95 px-4 backdrop-blur md:hidden print:hidden">
          <Logo withName />
          <div className="flex items-center gap-1.5">
            <IconButton
              icon="search"
              label={t("quickJump.title")}
              onClick={openQuickJump}
              className="size-9"
            />
            <IconButton
              icon="sparkles"
              label={t("nav.assistant")}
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
              {t("common.application")}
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
