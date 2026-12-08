/**
 * "Relevé de recherche d'emploi": applications and other activities over a
 * period, ready for any employment service or adviser.
 */
import { profileLanguages } from "@carnet/core/profile";
import { tr } from "@carnet/core/text";
import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { Icon } from "~/components/icons";
import { InlineDate, InlineField } from "~/components/inline-field";
import { toastError } from "~/components/overlays";
import { ReportDocument } from "~/components/report";
import { ResizeHandle } from "~/components/resize-handle";
import { Page } from "~/components/shell";
import { Tooltip } from "~/components/tooltip";
import { Button, ButtonLink, IconButton, PageHeader } from "~/components/ui";
import { t, uiLang } from "~/i18n";
import { updateReportSettings } from "~/lib/actions";
import { short } from "~/lib/dates";
import { downloadBlob } from "~/lib/files";
import { scrollBehavior } from "~/lib/media";
import { useResizablePanel } from "~/lib/panel";
import {
  buildReport,
  type Report,
  reportChecks,
  reportFile,
  reportText,
} from "~/lib/report";
import { useStore } from "~/lib/store";
import { xlsx } from "~/lib/xlsx";
import { Link, useHash, useSearchParams } from "~/router";
import { readPeriod } from "./period";
import { PeriodPicker } from "./period-picker";
import styles from "./report.module.css";

async function excel(report: Report) {
  const text = reportText(report.lang);
  const c = text.columns;
  const blob = await xlsx([
    {
      name: text.applications,
      columns: [
        { title: c.n, width: 5 },
        { title: c.date, width: 11 },
        { title: c.company, width: 24 },
        { title: c.location, width: 16 },
        { title: c.contact, width: 20 },
        { title: c.position, width: 28 },
        { title: c.reference, width: 16 },
        { title: c.kind, width: 20 },
        { title: c.channel, width: 18 },
        { title: c.sent, width: 26 },
        { title: c.status, width: 16 },
        { title: c.follow, width: 70 },
        { title: c.link, width: 30 },
      ],
      rows: report.rows.map((r) => [
        String(r.n),
        r.date,
        r.company,
        r.location,
        r.contact,
        r.position,
        r.reference,
        r.kind,
        r.channel,
        r.sent,
        r.status,
        r.events.map((e) => `${e.date}${text.colon}${e.text}`).join("\n"),
        r.offerUrl,
      ]),
    },
    {
      name: text.activities,
      columns: [
        { title: c.date, width: 11 },
        { title: c.kind, width: 22 },
        { title: c.organisation, width: 26 },
        { title: c.activity, width: 38 },
        { title: c.detail, width: 60 },
        { title: c.outcome, width: 34 },
      ],
      rows: report.activities.map((a) => [
        a.date,
        a.kind,
        a.organisation,
        a.title,
        a.detail,
        a.outcome,
      ]),
    },
    {
      name: text.summarySheet,
      columns: [
        {
          title: `${report.name} · ${text.period(short(report.from), short(report.to), short(report.madeOn))}`,
          width: 110,
        },
      ],
      rows: [...report.lines, ...report.summary].map((line) => [line]),
    },
  ]);
  downloadBlob(blob, reportFile(report, "xlsx"));
}

const SHEET_W = (277 * 96) / 25.4;

/** The landscape sheet, laid out at print width and scaled to fit the desk. */
function ReportSheet({ report }: { report: Report }) {
  const desk = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const el = desk.current;
    if (!el) return;
    const resize = () => {
      const pad = el.clientWidth < 640 ? 24 : 48;
      setScale(Math.min(1, Math.max(0.28, (el.clientWidth - pad) / SHEET_W)));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={desk} className={styles.desk}>
      <div
        className={styles.stage}
        style={{
          width: SHEET_W * scale,
          height: height ? height * scale : undefined,
        }}
      >
        <div
          ref={sheet}
          className={styles.sheet}
          style={{
            width: SHEET_W,
            transform: `scale(${scale})`,
          }}
        >
          <ReportDocument report={report} />
        </div>
      </div>
    </div>
  );
}

export default function ReportPage() {
  const store = useStore();
  const { from, to } = readPeriod(useSearchParams(), store);
  const report = buildReport(store, from, to);
  const checks = reportChecks(store, from, to);
  const settings = store.settings.report;
  const [pending, start] = useTransition();
  const save = (field: keyof typeof settings) => (value: string) =>
    updateReportSettings({ [field]: value });
  const sidebar = useResizablePanel({
    key: "carnet-panel-report",
    defaultWidth: 288,
    min: 220,
    max: 420,
    maxViewportRatio: 0.38,
    collapseThreshold: 140,
    persistCollapsed: true,
  });

  const hash = useHash();
  // /report#header (from "Avant d'imprimer") opens on the header.
  useEffect(() => {
    if (hash !== "header") return;
    sidebar.setCollapsed(false);
    requestAnimationFrame(() => {
      document
        .getElementById("header")
        ?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
    });
  }, [hash, sidebar.setCollapsed]);

  return (
    <Page>
      <PageHeader
        title={t("report.doc.title")}
        description={t("report.proofOfYourActiveJob")}
        actions={
          <>
            {sidebar.collapsed && (
              <Button
                icon="panelLeft"
                variant="ghost"
                onClick={() => sidebar.setCollapsed(false)}
                className={styles.showOptionsBtn}
              >
                {t("report.showOptions")}
              </Button>
            )}
            <Button
              icon="sheet"
              busy={pending}
              onClick={() =>
                start(async () => {
                  try {
                    await excel(report);
                  } catch (error) {
                    toastError(error);
                  }
                })
              }
            >
              Excel
            </Button>
            <ButtonLink
              href={`/print/report?from=${from}&to=${to}`}
              variant="primary"
              icon="print"
            >
              {t("common.printPdf")}
            </ButtonLink>
          </>
        }
      />

      <div
        className={styles.layout}
        data-collapsed={sidebar.collapsed ? "" : undefined}
        style={{ "--report-sidebar-w": `${sidebar.width}px` } as CSSProperties}
      >
        <aside
          aria-label={t("report.options")}
          data-resizing={sidebar.resizing ? "" : undefined}
          className={styles.sidebar}
        >
          <ResizeHandle
            bindings={sidebar.bindHandle("right")}
            label={t("report.resizeOptions")}
            title={t("shell.resizeHint")}
            className={styles.sidebarHandle}
          />
          <div className={styles.sidebarInner}>
            <section id="header" className={styles.headerSection}>
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>{t("report.header")}</h2>
                <Tooltip label={t("report.hideOptions")} side="top">
                  <IconButton
                    icon="panelLeft"
                    size="sm"
                    label={t("report.hideOptions")}
                    title=""
                    aria-expanded={!sidebar.collapsed}
                    onClick={sidebar.toggleCollapsed}
                    className={styles.hideOptionsBtn}
                  />
                </Tooltip>
              </div>
              <div className={styles.headerCard}>
                <InlineField
                  label={t("report.name")}
                  value={settings.name}
                  fallback={store.profile.name}
                  placeholder={t("report.firstLast")}
                  onSave={save("name")}
                />
                <InlineField
                  label={t("report.lineUnderTheName")}
                  value={settings.subtitle}
                  fallback={tr(
                    store.profile.headline,
                    uiLang(),
                    profileLanguages(store.profile),
                  )}
                  placeholder={t("report.degreeJobSought")}
                  onSave={save("subtitle")}
                />
                <InlineField
                  label={t("report.doc.organisation")}
                  optional
                  value={settings.organisation}
                  placeholder={t("report.eGEmploymentAgencyAdviser")}
                  onSave={save("organisation")}
                />
                <InlineField
                  label={t("report.doc.registration")}
                  value={settings.registration}
                  onSave={save("registration")}
                />
                <InlineDate
                  label={
                    settings.organisation.trim()
                      ? t("report.registeredWithSince", {
                          value: settings.organisation.trim(),
                        })
                      : t("report.registeredSince")
                  }
                  value={settings.since}
                  onSave={save("since")}
                />
              </div>
            </section>

            <PeriodPicker from={from} to={to} since={settings.since} />

            <section>
              <h2 className={styles.sectionTitle}>
                {t("report.beforePrinting")}
              </h2>
              {checks.length === 0 ? (
                <p className={styles.checksOk}>
                  <Icon name="done" size="sm" className={styles.checkIcon} />
                  {t("report.everythingIsComplete")}
                </p>
              ) : (
                <ul className={styles.checksList}>
                  {checks.map((check) => (
                    <li key={check.text}>
                      <Link href={check.href} className={styles.checkLink}>
                        <Icon
                          name="warning"
                          size="sm"
                          className={styles.warnIcon}
                        />
                        {check.text}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </aside>

        <ReportSheet report={report} />
      </div>
    </Page>
  );
}
