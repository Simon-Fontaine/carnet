/**
 * Which page for which address. Before a visitor starts, "/" is the landing
 * page; after, it is "Aujourd'hui". The editor and the print views have no
 * frame; heavier pages load on demand (the service worker keeps them all for
 * offline use).
 */
import { lazy, type ReactNode, Suspense, useEffect, useRef } from "react";
import { Consent } from "~/components/consent";
import { ErrorBoundary, LoadRecovery } from "~/components/error-boundary";
import { NotFound } from "~/components/not-found";
import { Toaster } from "~/components/overlays";
import { QuickJump } from "~/components/quick-jump";
import { Shell } from "~/components/shell";
import { Spinner } from "~/components/ui";
import { t, useUiLang } from "~/i18n";
import { shallowEqual, useStoreSelector, useStoreStatus } from "~/lib/store";
import { match, navigate, usePathname } from "~/router";
import styles from "./app.module.css";

const TodayPage = lazy(() => import("~/pages/today"));
const ApplicationsPage = lazy(() => import("~/pages/applications/page"));
const ApplicationPage = lazy(() => import("~/pages/application/page"));
const ActivitiesPage = lazy(() => import("~/pages/activities/page"));
const DocumentsPage = lazy(() => import("~/pages/documents/page"));
const Landing = lazy(() => import("~/pages/landing"));
const Welcome = lazy(() => import("~/pages/welcome"));
const Privacy = lazy(() => import("~/pages/privacy"));
const ProfilePage = lazy(() => import("~/pages/profile/page"));
const ReportPage = lazy(() => import("~/pages/report/page"));
const SettingsPage = lazy(() => import("~/pages/settings/page"));
const EditorPage = lazy(() => import("~/pages/editor/page"));
const PrintDocument = lazy(() => import("~/pages/print/document"));
const PrintReport = lazy(() => import("~/pages/print/report"));
const OpenRouterCallback = lazy(() => import("~/pages/connect-openrouter"));

interface Route {
  path: string;
  /** null: the page names the tab itself (the editor, the print views). */
  title: (() => string) | null;
  /** Inside the frame (sidebar, tabs). */
  framed?: boolean;
  /** Only once the visitor has started (otherwise: welcome page). */
  app?: boolean;
  render: (params: Record<string, string>) => ReactNode;
}

const routes: Route[] = [
  { path: "/about", title: () => "Carnet", render: () => <Landing /> },
  {
    path: "/welcome",
    title: () => t("app.welcome"),
    render: () => <Welcome />,
  },
  {
    path: "/privacy",
    title: () => t("nav.privacy"),
    render: () => <Privacy />,
  },
  {
    path: "/applications",
    title: () => t("nav.applications"),
    framed: true,
    app: true,
    render: () => <ApplicationsPage />,
  },
  {
    path: "/applications/:id",
    title: null,
    framed: true,
    app: true,
    render: ({ id }) => <ApplicationPage id={id} />,
  },
  {
    path: "/activities",
    title: () => t("nav.activities"),
    framed: true,
    app: true,
    render: () => <ActivitiesPage />,
  },
  {
    path: "/documents",
    title: () => t("nav.documents"),
    framed: true,
    app: true,
    render: () => <DocumentsPage />,
  },
  {
    path: "/profile",
    title: () => t("nav.profile"),
    framed: true,
    app: true,
    render: () => <ProfilePage />,
  },
  {
    path: "/report",
    title: () => t("nav.record"),
    framed: true,
    app: true,
    render: () => <ReportPage />,
  },
  {
    path: "/settings",
    title: () => t("nav.settings"),
    framed: true,
    app: true,
    render: () => <SettingsPage />,
  },
  {
    path: "/editor/:id",
    title: null,
    app: true,
    render: ({ id }) => <EditorPage id={id} />,
  },
  {
    path: "/print/report",
    title: null,
    app: true,
    render: () => <PrintReport />,
  },
  {
    path: "/print/:id",
    title: null,
    app: true,
    render: ({ id }) => <PrintDocument id={id} />,
  },
  {
    path: "/connect/openrouter",
    title: () => "OpenRouter",
    render: () => <OpenRouterCallback />,
  },
];

function Loading() {
  return (
    <div className={styles.loading}>
      <Spinner size={20} />
    </div>
  );
}

function Redirect({ to }: { to: string }) {
  useEffect(() => navigate(to, { replace: true }), [to]);
  return null;
}

function resolve(pathname: string, started: boolean, demo: boolean) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/")
    return started
      ? {
          route: null,
          node: <TodayPage />,
          framed: true,
          title: t("common.today"),
        }
      : { route: null, node: <Landing />, framed: false, title: "" };
  if (path === "/welcome" && started && !demo)
    return {
      route: null,
      node: <Redirect to="/" />,
      framed: false,
      title: "",
    };
  for (const route of routes) {
    const params = match(route.path, path);
    if (!params) continue;
    if (route.app && !started)
      return {
        route,
        node: <Redirect to="/welcome" />,
        framed: false,
        title: "",
      };
    return {
      route,
      node: route.render(params),
      framed: Boolean(route.framed),
      title: route.title ? route.title() : null,
    };
  }
  return {
    route: null,
    node: <NotFound />,
    framed: started,
    title: t("notFound.pageNotFound"),
  };
}

export function App() {
  useUiLang();
  const pathname = usePathname();
  const { started, demo } = useStoreSelector(
    (s) => ({ started: Boolean(s.startedAt), demo: s.demo }),
    shallowEqual,
  );
  const { loadIssues, rawOnError } = useStoreStatus();
  const { node, framed, title } = resolve(pathname, started, demo);

  useEffect(() => {
    if (loadIssues) {
      document.title = `${t("store.recoveryTitle")} · Carnet`;
      return;
    }
    if (title === null) return;
    document.title =
      title && title !== "Carnet" ? `${title} · Carnet` : "Carnet";
  }, [title, loadIssues]);

  // After a change of page, move the focus to it (screen readers announce it).
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on each change of page
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!location.hash)
      document.getElementById("main")?.focus({ preventScroll: true });
  }, [pathname]);

  if (loadIssues) {
    return (
      <ErrorBoundary>
        <div className={styles.contents}>
          <LoadRecovery issues={loadIssues} raw={rawOnError} />
          <Toaster />
        </div>
      </ErrorBoundary>
    );
  }

  const page = <Suspense fallback={<Loading />}>{node}</Suspense>;
  return (
    <ErrorBoundary>
      <div className={styles.contents}>
        {framed ? (
          <Shell>{page}</Shell>
        ) : (
          <div id="main" tabIndex={-1} className={styles.unframedMain}>
            {page}
          </div>
        )}
        {started && <QuickJump />}
        <Toaster />
        <Consent />
      </div>
    </ErrorBoundary>
  );
}
