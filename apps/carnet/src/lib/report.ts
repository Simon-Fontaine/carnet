/**
 * The job-search report ("Relevé de recherche d'emploi"): applications sent
 * in a period with what happened since, and the other job-search activities.
 * Facts only, ready for any employment service or adviser.
 */
import { reportFileName } from "@carnet/core/names";
import { profileLanguages } from "@carnet/core/profile";
import { lowerFirst, NBSP, tr, typeset } from "@carnet/core/text";
import { type PluralKey, t, tIn, tPlural, tPluralIn, uiLang } from "~/i18n";
import { addDays, endOf, short, sortKey, startOf, today } from "./dates";
import { needsOutcome, shownStatus } from "./insights";
import {
  type ApplicationKind,
  answerKinds,
  fileApplicationId,
  fileDocumentId,
  isSentFile,
  type ShownStatus,
  type Store,
  shownStatuses,
  type UiLang,
} from "./types";
import {
  activityLabel,
  channelLabel,
  eventLabel,
  kindLabel,
  statusLabel,
} from "./vocab";

const summaryStatusKey: Record<ShownStatus, PluralKey> = {
  preparing: "report.doc.status.preparing",
  sent: "report.doc.status.sent",
  in_process: "report.doc.status.in_process",
  on_hold: "report.doc.status.on_hold",
  offer: "report.doc.status.offer",
  rejected: "report.doc.status.rejected",
  no_response: "report.doc.status.no_response",
  withdrawn: "report.doc.status.withdrawn",
  undelivered: "report.doc.status.undelivered",
};

/** What the printed report says, backed by the UI locale catalog. */
export function reportText(lang: UiLang) {
  const s = (
    key: Parameters<typeof tIn>[1],
    params?: Parameters<typeof tIn>[2],
  ) => tIn(lang, key, params);
  const p = (
    key: PluralKey,
    count: number,
    params?: Parameters<typeof tPluralIn>[3],
  ) => tPluralIn(lang, key, count, params);

  return {
    title: s("report.doc.title"),
    fileKind: (organisation: string) =>
      organisation
        ? s("report.doc.fileKindOrg", {
            organisation:
              lang === "fr" ? organisation.replace(/^Le /, "") : organisation,
          })
        : s("report.doc.fileKindDefault"),
    organisation: s("report.doc.organisation"),
    registration: s("report.doc.registration"),
    colon: lang === "fr" ? `${NBSP}: ` : ": ",
    since: (organisation: string, date: string) =>
      organisation
        ? s("report.doc.sinceOrg", { organisation, date })
        : s("report.doc.sinceDate", { date }),
    period: (from: string, to: string, made: string) =>
      s("report.doc.period", { from, to, made }),
    applications: s("report.doc.applications"),
    activities: s("report.doc.activities"),
    summarySheet: s("report.doc.summarySheet"),
    pagePrefix: s("report.doc.pagePrefix"),
    none: s("report.doc.none"),
    noActivity: s("report.doc.noActivity"),
    noAnswer: s("report.doc.noAnswer"),
    ref: s("report.doc.ref"),
    columns: {
      n: s("report.doc.col.n"),
      date: s("report.doc.col.date"),
      company: s("report.doc.col.company"),
      position: s("report.doc.col.position"),
      how: s("report.doc.col.how"),
      status: s("report.doc.col.status"),
      follow: s("report.doc.col.follow"),
      organisation: s("report.doc.col.organisation"),
      activity: s("report.doc.col.activity"),
      detail: s("report.doc.col.detail"),
      outcome: s("report.doc.col.outcome"),
      location: s("report.doc.col.location"),
      contact: s("report.doc.col.contact"),
      reference: s("report.doc.col.reference"),
      kind: s("report.doc.col.kind"),
      channel: s("report.doc.col.channel"),
      sent: s("report.doc.col.sent"),
      link: s("report.doc.col.link"),
    },
    sentFiles: {
      cv: s("report.doc.sentCv"),
      letter: s("report.doc.sentLetter"),
    },
    summary: (sum: Summary) => {
      if (sum.total === 0)
        return [
          s("report.doc.summaryNone"),
          p("report.doc.count.activities", sum.activities),
        ];
      const answered = p("report.doc.count.answered", sum.answered);
      const answeredLine = sum.met
        ? s("report.doc.summaryAnswersWithMet", {
            answered,
            met: p("report.doc.count.met", sum.met),
          })
        : s("report.doc.summaryAnswers", { answered });
      const list = sum.statuses
        .map(([status, n]) =>
          p(summaryStatusKey[status], n, { days: sum.noResponseDays }),
        )
        .join(", ");
      return [
        s("report.doc.summaryKinds", {
          total: p("report.doc.count.sent", sum.total),
          offer: sum.byKind.offer,
          spontaneous: sum.byKind.spontaneous,
          agency: sum.byKind.agency,
        }),
        answeredLine,
        s("report.doc.summaryStatus", { list }),
        p("report.doc.count.activities", sum.activities),
      ];
    },
  };
}

interface Summary {
  total: number;
  byKind: Record<ApplicationKind, number>;
  answered: number;
  met: number;
  statuses: [ShownStatus, number][];
  activities: number;
  noResponseDays: number;
}

export interface ReportRow {
  n: number;
  date: string;
  company: string;
  location: string;
  contact: string;
  position: string;
  reference: string;
  offerUrl: string;
  kind: string;
  channel: string;
  sent: string;
  status: string;
  events: { date: string; text: string }[];
}

export interface ReportActivity {
  date: string;
  kind: string;
  organisation: string;
  title: string;
  detail: string;
  outcome: string;
}

export interface Report {
  lang: UiLang;
  organisation: string;
  name: string;
  /** Header lines under the name: subtitle, organisation, registration, since. */
  lines: string[];
  from: string;
  to: string;
  madeOn: string;
  summary: string[];
  rows: ReportRow[];
  activities: ReportActivity[];
}

export const reportLang = (): UiLang => uiLang();

/** Default period: since the registration date (or the last 3 months). */
export function defaultPeriod(store: Store) {
  const to = today();
  const since = store.settings.report.since;
  return {
    from: /^\d{4}-\d{2}-\d{2}$/.test(since) ? since : addDays(to, -90),
    to,
  };
}

export function inPeriod(date: string, from: string, to: string) {
  if (!date) return false;
  return endOf(date) >= from && startOf(date) <= to;
}

export function buildReport(store: Store, from: string, to: string): Report {
  const settings = store.settings.report;
  const organisation = settings.organisation.trim();
  const lang = uiLang();
  const text = reportText(lang);
  /** What the person typed gets the report's spacing too (French). */
  const fix = (value: string) => typeset(value, lang);
  const applications = store.applications
    .filter((a) => a.appliedOn && inPeriod(a.appliedOn, from, to))
    .sort((a, b) => sortKey(a.appliedOn).localeCompare(sortKey(b.appliedOn)));

  const rows: ReportRow[] = applications.map((a, index) => {
    const sent = store.files
      .filter((f) => fileApplicationId(f) === a.id && isSentFile(f))
      .map((f) => {
        const docId = fileDocumentId(f);
        const doc = docId
          ? store.documents.find((d) => d.id === docId)
          : undefined;
        if (doc?.kind === "cv" || /^CV\b/.test(f.label))
          return text.sentFiles.cv;
        if (
          doc?.kind === "letter" ||
          /^(Lettre|Cover letter|Motivatiebrief|Anschreiben)/i.test(f.label)
        )
          return text.sentFiles.letter;
        return lowerFirst(f.label);
      });
    return {
      n: index + 1,
      date: short(a.appliedOn),
      company: fix(a.company),
      location: fix(a.location),
      contact: fix(a.contact),
      position: fix(a.position),
      reference: a.reference,
      offerUrl: a.offerUrl,
      kind: kindLabel(a.kind, lang),
      channel: fix(channelLabel(a.channel, lang)),
      sent: fix(
        [...new Set(sent)].join(", ").replace(/^./, (c) => c.toUpperCase()),
      ),
      status: statusLabel(shownStatus(a, store.settings, to), lang),
      events: [...a.events]
        .filter((e) => startOf(e.date) <= to)
        .sort((x, y) => sortKey(x.date).localeCompare(sortKey(y.date)))
        .map((e) => ({
          date: short(e.date),
          text: fix(
            `${e.note || eventLabel(e.kind, lang)}${e.place ? ` (${e.place})` : ""}`,
          ),
        })),
    };
  });

  const activities: ReportActivity[] = store.activities
    .filter((a) => inPeriod(a.date, from, to))
    .sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)))
    .map((a) => ({
      date: short(a.date),
      kind: activityLabel(a.kind, lang),
      organisation: fix(a.organisation),
      title: fix(a.title),
      detail: fix(a.detail),
      outcome: fix(a.outcome),
    }));

  const byKind = (kind: ApplicationKind) =>
    applications.filter((a) => a.kind === kind).length;
  const statusCounts = new Map<ShownStatus, number>();
  for (const a of applications) {
    const status = shownStatus(a, store.settings, to);
    statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);
  }
  const summary = text.summary({
    total: applications.length,
    byKind: {
      offer: byKind("offer"),
      spontaneous: byKind("spontaneous"),
      agency: byKind("agency"),
    },
    answered: applications.filter((a) =>
      a.events.some(
        (e) => startOf(e.date) <= to && answerKinds.includes(e.kind),
      ),
    ).length,
    met: applications.filter((a) =>
      a.events.some(
        (e) => startOf(e.date) <= to && ["interview", "test"].includes(e.kind),
      ),
    ).length,
    statuses: [...statusCounts.entries()].sort(
      ([a], [b]) => shownStatuses.indexOf(a) - shownStatuses.indexOf(b),
    ),
    activities: activities.length,
    noResponseDays: store.settings.noResponseDays,
  });

  const subtitle =
    settings.subtitle.trim() ||
    tr(store.profile.headline, lang, profileLanguages(store.profile)).trim();

  const lines = [
    subtitle,
    settings.registration.trim()
      ? `${text.registration}${text.colon}${settings.registration.trim()}`
      : "",
    settings.since
      ? text.since(organisation, short(settings.since))
      : organisation
        ? `${text.organisation}${text.colon}${organisation}`
        : "",
  ].filter(Boolean);

  return {
    lang,
    organisation,
    name: settings.name.trim() || store.profile.name,
    lines: lines.map(fix),
    from,
    to,
    madeOn: today(),
    summary: summary.map(fix),
    rows,
    activities,
  };
}

/** The report's file name: "Prenom_Nom_Releve_recherche_emploi_2026-08-04_2026-12-02.pdf". */
export function reportFile(report: Report, ext: "pdf" | "xlsx") {
  const kind = reportText(report.lang).fileKind(report.organisation);
  return reportFileName(report.name, kind, report.from, report.to, ext);
}

/** Things to look at before printing: they would make the report weaker. */
export function reportChecks(store: Store, from: string, to: string) {
  const checks: { text: string; href: string }[] = [];
  for (const a of store.activities)
    if (inPeriod(a.date, from, to) && needsOutcome(a))
      checks.push({
        text: t("report.outcomeToNote", {
          title: a.title,
          date: short(a.date),
        }),
        href: `/activities#${a.id}`,
      });
  for (const a of store.applications)
    if (a.appliedOn && inPeriod(a.appliedOn, from, to) && !a.channel)
      checks.push({
        text: t("report.channelMissing", { company: a.company }),
        href: `/applications/${a.id}`,
      });
  const preparing = store.applications.filter((a) => a.status === "preparing");
  if (preparing.length)
    checks.push({
      text: tPlural("report.checks.preparing", preparing.length),
      href: "/applications",
    });
  if (
    store.settings.report.organisation.trim() &&
    !store.settings.report.registration.trim()
  )
    checks.push({
      text: t("report.registrationNumberMissingFromThe"),
      href: "/report#header",
    });
  return checks;
}
