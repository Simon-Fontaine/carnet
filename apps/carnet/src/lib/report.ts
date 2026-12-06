/**
 * The job-search report ("Relevé de recherche d'emploi"): applications sent
 * in a period with what happened since, and the other job-search activities.
 * Facts only, ready for any employment service or adviser.
 */
import { reportFileName } from "@carnet/core/names";
import { lowerFirst, NBSP, typeset } from "@carnet/core/text";
import { t, uiLang } from "~/i18n";
import { addDays, endOf, short, sortKey, startOf, today } from "./dates";
import { needsOutcome, shownStatus } from "./insights";
import {
  type ApplicationKind,
  answerKinds,
  type ShownStatus,
  type Store,
  shownStatuses,
  type UiLang,
} from "./types";
import {
  activityInfo,
  channelLabel,
  eventInfo,
  kindInfo,
  labelIn,
  statusInfo,
} from "./vocab";

/** What the printed report says, per language. */
export const reportText = {
  fr: {
    title: "Relevé de recherche d'emploi",
    fileKind: (organisation: string) =>
      organisation
        ? `Releve ${organisation.replace(/^Le /, "")}`
        : "Releve recherche emploi",
    organisation: "Organisme",
    registration: "Numéro d'inscription",
    colon: `${NBSP}: `,
    since: (organisation: string, date: string) =>
      organisation
        ? `Inscription : ${organisation}, depuis le ${date}`
        : `Inscription depuis le ${date}`,
    period: (from: string, to: string, made: string) =>
      `Période du ${from} au ${to} · établi le ${made}`,
    applications: "Candidatures",
    activities: "Autres démarches",
    summarySheet: "Résumé",
    pagePrefix: "Page ",
    none: "Aucune candidature envoyée pendant cette période.",
    noActivity: "Aucune autre démarche pendant cette période.",
    noAnswer: "Pas de réponse à ce jour",
    ref: "Réf.",
    columns: {
      n: "N°",
      date: "Date",
      company: "Entreprise",
      position: "Poste",
      how: "Type, canal, envoi",
      status: "Statut",
      follow: "Suivi",
      organisation: "Organisme",
      activity: "Démarche",
      detail: "Détail",
      outcome: "Suite, résultat",
      location: "Lieu",
      contact: "Contact",
      reference: "Référence",
      kind: "Type",
      channel: "Canal",
      sent: "Envoyé",
      link: "Lien de l'offre",
    },
    sentFiles: { cv: "CV", letter: "lettre de motivation" },
    summary: (s: Summary) => {
      const plural = (n: number, one: string, many: string) =>
        `${n} ${n > 1 ? many : one}`;
      const silent = `sans réponse depuis plus de ${s.noResponseDays} jours`;
      const statusText: Record<ShownStatus, [string, string]> = {
        preparing: ["en préparation", "en préparation"],
        sent: ["en attente de réponse", "en attente de réponse"],
        in_process: [
          "en cours (test ou entretien)",
          "en cours (test ou entretien)",
        ],
        on_hold: ["en suspens", "en suspens"],
        offer: ["offre reçue", "offres reçues"],
        rejected: ["refusée", "refusées"],
        no_response: [silent, silent],
        withdrawn: ["abandonnée", "abandonnées"],
        undelivered: [
          "non transmise (erreur technique)",
          "non transmises (erreur technique)",
        ],
      };
      if (s.total === 0)
        return [
          "Aucune candidature envoyée pendant cette période",
          plural(s.activities, "autre démarche", "autres démarches"),
        ];
      return [
        `${plural(s.total, "candidature envoyée", "candidatures envoyées")} (réponse à une offre : ${s.byKind.offer}, spontanée : ${s.byKind.spontaneous}, agence d'intérim : ${s.byKind.agency})`,
        `${plural(s.answered, "réponse reçue", "réponses reçues")} de l'employeur${s.met ? `, dont ${plural(s.met, "candidature avec test ou entretien", "candidatures avec test ou entretien")}` : ""}`,
        `Statut actuel : ${s.statuses
          .map(([status, n]) => `${n} ${statusText[status][n > 1 ? 1 : 0]}`)
          .join(", ")}`,
        plural(s.activities, "autre démarche", "autres démarches"),
      ];
    },
  },
  en: {
    title: "Job search record",
    fileKind: (organisation: string) =>
      organisation ? `Job search record ${organisation}` : "Job search record",
    organisation: "Employment service",
    registration: "Registration number",
    colon: ": ",
    since: (organisation: string, date: string) =>
      organisation
        ? `Registered with ${organisation} since ${date}`
        : `Registered since ${date}`,
    period: (from: string, to: string, made: string) =>
      `Period from ${from} to ${to} · made on ${made}`,
    applications: "Applications",
    activities: "Other job-search activities",
    summarySheet: "Summary",
    pagePrefix: "Page ",
    none: "No application sent during this period.",
    noActivity: "No other activity during this period.",
    noAnswer: "No answer so far",
    ref: "Ref.",
    columns: {
      n: "No.",
      date: "Date",
      company: "Company",
      position: "Position",
      how: "Type, channel, sent",
      status: "Status",
      follow: "Follow-up",
      organisation: "Organisation",
      activity: "Activity",
      detail: "Details",
      outcome: "Outcome",
      location: "Location",
      contact: "Contact",
      reference: "Reference",
      kind: "Type",
      channel: "Channel",
      sent: "Sent",
      link: "Offer link",
    },
    sentFiles: { cv: "CV", letter: "cover letter" },
    summary: (s: Summary) => {
      const plural = (n: number, one: string, many: string) =>
        `${n} ${n === 1 ? one : many}`;
      const silent = `no answer for more than ${s.noResponseDays} days`;
      const statusText: Record<ShownStatus, string> = {
        preparing: "being prepared",
        sent: "waiting for an answer",
        in_process: "in progress (test or interview)",
        on_hold: "on hold",
        offer: "offer received",
        rejected: "rejected",
        no_response: silent,
        withdrawn: "withdrawn",
        undelivered: "not delivered (technical error)",
      };
      if (s.total === 0)
        return [
          "No application sent during this period",
          plural(s.activities, "other activity", "other activities"),
        ];
      return [
        `${plural(s.total, "application sent", "applications sent")} (replies to an offer: ${s.byKind.offer}, speculative: ${s.byKind.spontaneous}, temping agency: ${s.byKind.agency})`,
        `${plural(s.answered, "answer", "answers")} from employers${s.met ? `, including ${plural(s.met, "application with a test or interview", "applications with a test or interview")}` : ""}`,
        `Current status: ${s.statuses.map(([status, n]) => `${n} ${statusText[status]}`).join(", ")}`,
        plural(s.activities, "other activity", "other activities"),
      ];
    },
  },
} satisfies Record<UiLang, unknown>;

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
  const text = reportText[lang];
  /** What the person typed gets the report's spacing too (French). */
  const fix = (value: string) => typeset(value, lang);
  const applications = store.applications
    .filter((a) => a.appliedOn && inPeriod(a.appliedOn, from, to))
    .sort((a, b) => sortKey(a.appliedOn).localeCompare(sortKey(b.appliedOn)));

  const rows: ReportRow[] = applications.map((a, index) => {
    const sent = store.files
      .filter((f) => f.applicationId === a.id && f.role === "sent")
      .map((f) => {
        const doc = store.documents.find((d) => d.id === f.documentId);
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
      kind: labelIn(kindInfo[a.kind], "label", lang),
      channel: fix(channelLabel(a.channel, lang)),
      sent: fix(
        [...new Set(sent)].join(", ").replace(/^./, (c) => c.toUpperCase()),
      ),
      status: labelIn(
        statusInfo[shownStatus(a, store.settings, to)],
        "label",
        lang,
      ),
      events: [...a.events]
        .filter((e) => startOf(e.date) <= to)
        .sort((x, y) => sortKey(x.date).localeCompare(sortKey(y.date)))
        .map((e) => ({
          date: short(e.date),
          text: fix(
            `${e.note || labelIn(eventInfo[e.kind], "label", lang)}${e.place ? ` (${e.place})` : ""}`,
          ),
        })),
    };
  });

  const activities: ReportActivity[] = store.activities
    .filter((a) => inPeriod(a.date, from, to))
    .sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)))
    .map((a) => ({
      date: short(a.date),
      kind: labelIn(activityInfo[a.kind], "label", lang),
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

  const lines = [
    settings.subtitle.trim(),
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
  const kind = reportText[report.lang].fileKind(report.organisation);
  return reportFileName(report.name, kind, report.from, report.to, ext);
}

/** Things to look at before printing: they would make the report weaker. */
export function reportChecks(store: Store, from: string, to: string) {
  const checks: { text: string; href: string }[] = [];
  for (const a of store.activities)
    if (inPeriod(a.date, from, to) && needsOutcome(a))
      checks.push({
        text: t(
          `Suite à noter : ${a.title} (${short(a.date)})`,
          `Outcome to note: ${a.title} (${short(a.date)})`,
        ),
        href: `/activities#${a.id}`,
      });
  for (const a of store.applications)
    if (a.appliedOn && inPeriod(a.appliedOn, from, to) && !a.channel)
      checks.push({
        text: t(
          `Canal manquant : ${a.company}`,
          `Channel missing: ${a.company}`,
        ),
        href: `/applications/${a.id}`,
      });
  const preparing = store.applications.filter((a) => a.status === "preparing");
  if (preparing.length)
    checks.push({
      text:
        preparing.length > 1
          ? t(
              `${preparing.length} candidatures en préparation n'apparaissent pas (pas encore envoyées)`,
              `${preparing.length} applications being prepared are not listed (not sent yet)`,
            )
          : t(
              "1 candidature en préparation n'apparaît pas (pas encore envoyée)",
              "1 application being prepared is not listed (not sent yet)",
            ),
      href: "/applications",
    });
  if (
    store.settings.report.organisation.trim() &&
    !store.settings.report.registration.trim()
  )
    checks.push({
      text: t(
        "Numéro d'inscription absent de l'en-tête",
        "Registration number missing from the header",
      ),
      href: "/report#header",
    });
  return checks;
}
