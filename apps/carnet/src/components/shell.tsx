/**
 * The frame of the app: a sidebar from tablets up (icons only until large
 * screens), a top bar and a tab bar on phones. Notices (demo, backup,
 * update) sit above every page; the assistant opens beside or over it.
 */
import { cn } from "@carnet/core/cn";
import {
  type CSSProperties,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { locale, t } from "~/i18n";
import {
  closeAssistant,
  takeFocus,
  toggleAssistant,
  useAssistant,
} from "~/lib/assistant";
import { attentionCount, isOpen } from "~/lib/insights";
import { useMedia } from "~/lib/media";
import { useResizablePanel } from "~/lib/panel";
import { useStoreSelector } from "~/lib/store";
import { Link, usePathname } from "~/router";
import { Icon, type IconName } from "./icons";
import { NewApplicationDialog, openNewApplication } from "./new-application";
import { Notices } from "./notices";
import { MenuSeparator, Popover } from "./overlays";
import { openQuickJump } from "./quick-jump";
import { ResizeHandle } from "./resize-handle";
import styles from "./shell.module.css";
import {
  AboutLinks,
  DisplayItems,
  LanguageSwitch,
  Logo,
  ThemeSwitch,
} from "./shell-controls";
import { Tour } from "./tour";
import { buttonClass, IconButton, Spinner } from "./ui";

const Assistant = lazy(() => import("~/ai/assistant"));

type Count = "today" | "open";
interface NavItem {
  href: string;
  label: () => string;
  icon: IconName;
  count?: Count;
}

interface ShellMetrics {
  today: number;
  open: number;
  companies: string[];
}

function sameShellMetrics(a: ShellMetrics, b: ShellMetrics) {
  return (
    a.today === b.today &&
    a.open === b.open &&
    a.companies.length === b.companies.length &&
    a.companies.every((c, i) => c === b.companies[i])
  );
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
  cn(styles.navItem, active && styles.navItemActive);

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
        styles.iconCount,
        kind === "today" ? styles.iconCountToday : styles.iconCountOpen,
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
      className={navClass(active)}
    >
      <Icon name={item.icon} className={styles.navIcon} />
      <span className={styles.navLabel}>{label}</span>
      <span className={styles.srOnlyCompact}>{label}</span>
      {item.count && count ? (
        <IconCount
          kind={item.count}
          count={count}
          className={styles.iconCountNav}
        />
      ) : null}
      {count ? (
        <span
          className={cn(styles.wideCount, active && styles.wideCountActive)}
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
      <Icon name="sparkles" className={styles.navIcon} />
      <span className={cn(styles.navLabel, styles.navLabelLeft)}>{label}</span>
      <span className={styles.srOnlyCompact}>{label}</span>
    </button>
  );
}

/**
 * The assistant: beside the page on the widest screens, over it below, and
 * the whole screen on phones. It loads only once opened.
 */
function AssistantPanel() {
  const panel = useRef<HTMLElement>(null);
  const resize = useResizablePanel({
    key: "carnet-panel-assistant-w",
    defaultWidth: 384,
    min: 300,
    max: 640,
    maxViewportRatio: 0.5,
    collapseThreshold: 180,
    onExternalCollapse: closeAssistant,
  });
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
        className={styles.assistantBackdrop}
      />
      <aside
        ref={panel}
        tabIndex={-1}
        aria-label={t("nav.assistant")}
        data-resizing={resize.resizing ? "" : undefined}
        style={{ "--assistant-w": `${resize.width}px` } as CSSProperties}
        onKeyDown={(e) => {
          // Escape closes a menu inside first.
          if (
            e.key === "Escape" &&
            !e.currentTarget.querySelector(":popover-open")
          )
            closeAssistant();
        }}
        className={styles.assistantPanel}
      >
        <ResizeHandle
          bindings={resize.bindHandle("left")}
          label={t("shell.resizeAssistant")}
          title={t("shell.resizeHint")}
          className={styles.assistantHandle}
        />
        <Suspense
          fallback={
            <div className={styles.assistantLoading}>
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
      className={styles.tabBar}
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
            className={cn(styles.tabLink, active && styles.tabActive)}
          >
            <Icon name={item.icon} />
            <span className={styles.tabLabel}>{item.label()}</span>
            {item.count && count > 0 && (
              <IconCount
                kind={item.count}
                count={count}
                className={styles.iconCountTab}
              />
            )}
          </Link>
        );
      })}
      <Popover
        align="end"
        className={styles.morePopover}
        button={(props) => (
          <button
            type="button"
            {...props}
            data-tour="more"
            className={cn(styles.tabMoreBtn, moreActive && styles.tabActive)}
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
    <div className={styles.menuStack}>
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={close}
            className={cn(styles.moreItem, active && styles.moreItemActive)}
          >
            <Icon
              name={item.icon}
              size="sm"
              className={active ? styles.moreIconActive : styles.moreIcon}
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
  const pathname = usePathname();
  const assistant = useAssistant();
  const sidebar = useResizablePanel({
    key: "carnet-panel-sidebar",
    defaultWidth: 240,
    min: 200,
    max: 340,
    maxViewportRatio: 0.3,
    collapseThreshold: 132,
    persistCollapsed: true,
  });
  // On phones the assistant covers the page: what is under it is out of reach.
  const covered = useMedia("(width < 48rem)") && assistant.open;
  const metrics = useStoreSelector(
    (s): ShellMetrics => ({
      today: attentionCount(s),
      open: s.applications.filter((a) => isOpen(a, s.settings)).length,
      companies: [...new Set(s.applications.map((a) => a.company))],
    }),
    sameShellMetrics,
  );
  const counts: Record<Count, number> = {
    today: metrics.today,
    open: metrics.open,
  };
  const loc = locale();
  const companies = useMemo(() => {
    const collator = new Intl.Collator(loc);
    return [...metrics.companies].sort((a, b) => collator.compare(a, b));
  }, [metrics.companies, loc]);

  return (
    <div className={styles.shell}>
      <a href="#main" className={styles.skipLink}>
        {t("shell.skipToContent")}
      </a>
      <aside
        className={styles.sidebar}
        data-collapsed={sidebar.collapsed ? "" : undefined}
        data-resizing={sidebar.resizing ? "" : undefined}
        style={{ "--sidebar-w": `${sidebar.width}px` } as CSSProperties}
      >
        <div className={styles.sidebarHeader}>
          <Logo collapsed={sidebar.collapsed} />
          <IconButton
            icon="panelLeft"
            size="sm"
            label={
              sidebar.collapsed
                ? t("shell.expandSidebar")
                : t("shell.collapseSidebar")
            }
            aria-expanded={!sidebar.collapsed}
            onClick={sidebar.toggleCollapsed}
            className={styles.collapseBtn}
          />
        </div>
        <ResizeHandle
          bindings={sidebar.bindHandle("right")}
          label={t("shell.resizeSidebar")}
          title={t("shell.resizeHint")}
          className={styles.sidebarHandle}
        />
        <button
          type="button"
          onClick={openNewApplication}
          title={t("common.newApplication")}
          className={buttonClass("primary", "md", styles.newAppBtn)}
        >
          <Icon name="plus" />
          <span className={styles.wideLabel}>{t("common.newApplication")}</span>
          <span className={styles.srOnlyCompact}>
            {t("common.newApplication")}
          </span>
        </button>
        <button
          type="button"
          onClick={openQuickJump}
          title={t("quickJump.title")}
          className={styles.searchBtn}
        >
          <Icon name="search" size="sm" className={styles.searchIcon} />
          <span className={styles.searchLabel}>{t("common.search")}</span>
          <span className={styles.srOnlyCompact}>{t("quickJump.title")}</span>
          <kbd className={styles.kbd}>Ctrl K</kbd>
        </button>
        <nav aria-label={t("shell.navigation")} className={styles.nav}>
          {nav.map((item) => (
            <NavLink
              key={item.href}
              item={item}
              count={item.count ? counts[item.count] : undefined}
              active={isActive(pathname, item.href)}
            />
          ))}
        </nav>
        <div className={styles.sidebarFooter}>
          <div className={styles.nav}>
            <AssistantButton />
            <NavLink
              item={settingsItem}
              active={isActive(pathname, settingsItem.href)}
            />
          </div>
          <div className={styles.compactMenuWrap}>
            <Popover
              button={(props) => (
                <button
                  type="button"
                  {...props}
                  title={t("shell.displayAndPrivacy")}
                  aria-label={t("shell.displayAndPrivacy")}
                  className={styles.compactMenuBtn}
                >
                  <Icon name="more" />
                </button>
              )}
            >
              {(close) => (
                <div className={styles.menuStack}>
                  <DisplayItems close={close} />
                </div>
              )}
            </Popover>
          </div>
          {/* Preferences and a compact info popover for About, Privacy, AGPL and credit. */}
          <div className={styles.prefsBar}>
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
                <div className={styles.aboutMenuStack}>
                  <AboutLinks close={close} />
                </div>
              )}
            </Popover>
          </div>
        </div>
      </aside>
      <div className={styles.contentCol} inert={covered}>
        <header className={styles.mobileHeader}>
          <Logo withName />
          <div className={styles.mobileActions}>
            <IconButton
              icon="search"
              label={t("quickJump.title")}
              onClick={openQuickJump}
              className={styles.mobileIconBtn}
            />
            <IconButton
              icon="sparkles"
              label={t("nav.assistant")}
              aria-pressed={assistant.open}
              data-tour="assistant"
              onClick={toggleAssistant}
              className={styles.mobileIconBtn}
            />
            <button
              type="button"
              onClick={openNewApplication}
              className={buttonClass("primary", "md", styles.mobileNewBtn)}
            >
              <Icon name="plus" />
              {t("common.application")}
            </button>
          </div>
        </header>
        <Notices />
        <main id="main" tabIndex={-1} className={styles.main}>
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
  return <div className={styles.page}>{children}</div>;
}
