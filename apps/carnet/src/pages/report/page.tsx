/**
 * "Relevé de recherche d'emploi": applications and other activities over a
 * period, ready for any employment service or adviser.
 */
import {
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
import { Page } from "~/components/shell";
import { Button, ButtonLink, PageHeader } from "~/components/ui";
import { t } from "~/i18n";
import { updateReportSettings } from "~/lib/actions";
import { short } from "~/lib/dates";
import { downloadBlob } from "~/lib/files";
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

async function excel(report: Report) {
  const text = reportText[report.lang];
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
      name: report.lang === "fr" ? "Résumé" : "Summary",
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
    <div
      ref={desk}
      className="min-w-0 overflow-hidden rounded-lg bg-desk p-3 sm:p-6"
    >
      <div
        className="relative mx-auto"
        style={{
          width: SHEET_W * scale,
          height: height ? height * scale : undefined,
        }}
      >
        <div
          ref={sheet}
          className="absolute top-0 left-0 bg-paper p-[12mm] shadow-paper"
          style={{
            width: SHEET_W,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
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

  const hash = useHash();
  // /report#header (from "Avant d'imprimer") opens on the header.
  useEffect(() => {
    if (hash === "header")
      document
        .getElementById("header")
        ?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [hash]);

  return (
    <Page>
      <PageHeader
        title={t("Relevé de recherche d'emploi", "Job search record")}
        description={t(
          "La preuve de votre recherche active, sur la période choisie.",
          "Proof of your active job search, over the chosen period.",
        )}
        actions={
          <>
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
              {t("Imprimer / PDF", "Print / PDF")}
            </ButtonLink>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="flex flex-col gap-7">
          <section id="header" className="scroll-mt-24">
            <h2 className="mb-2 text-sm font-semibold text-ink-2">
              {t("En-tête", "Header")}
            </h2>
            <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 shadow-sm">
              <InlineField
                label={t("Nom", "Name")}
                value={settings.name}
                placeholder={
                  store.profile.name || t("Prénom Nom", "First Last")
                }
                onSave={save("name")}
              />
              <InlineField
                label={t("Ligne sous le nom", "Line under the name")}
                value={settings.subtitle}
                placeholder={t(
                  "Diplôme, métier recherché…",
                  "Degree, job sought…",
                )}
                onSave={save("subtitle")}
              />
              <InlineField
                label={t("Organisme", "Employment service")}
                optional
                value={settings.organisation}
                placeholder={t(
                  "ex. Service emploi, conseiller…",
                  "e.g. Employment agency, adviser…",
                )}
                onSave={save("organisation")}
              />
              <InlineField
                label={t("Numéro d'inscription", "Registration number")}
                value={settings.registration}
                onSave={save("registration")}
              />
              <InlineDate
                label={
                  settings.organisation.trim()
                    ? t(
                        `Inscription (${settings.organisation.trim()}) depuis le`,
                        `Registered with ${settings.organisation.trim()} since`,
                      )
                    : t("Inscription depuis le", "Registered since")
                }
                value={settings.since}
                onSave={save("since")}
              />
            </div>
          </section>

          <PeriodPicker from={from} to={to} since={settings.since} />

          <section>
            <h2 className="mb-2 text-sm font-semibold text-ink-2">
              {t("Avant d'imprimer", "Before printing")}
            </h2>
            {checks.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-ink-2">
                <Icon name="done" size="sm" className="text-green" />
                {t("Tout est complet.", "Everything is complete.")}
              </p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {checks.map((check) => (
                  <li key={check.text}>
                    <Link
                      href={check.href}
                      className="flex items-start gap-2 rounded-md px-2 py-1.5 text-sm text-ink-2 transition-colors hover:bg-hover hover:text-ink"
                    >
                      <Icon
                        name="warning"
                        size="sm"
                        className="mt-0.5 shrink-0 text-amber"
                      />
                      {check.text}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>

        <ReportSheet report={report} />
      </div>
    </Page>
  );
}
