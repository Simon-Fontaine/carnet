/**
 * What the assistant beside every page is told about the job search: the
 * day, what needs doing (the lists of Aujourd'hui), the applications and
 * activities, the documents and the profile. Each part goes again only when
 * it changed (context.ts).
 *
 * Never sent: the person's name and contact details, the photo, an
 * application's contact person and private notes, where an event or an
 * activity takes place, attached files.
 * Each application goes with its id, which a drafted message names.
 */
import { langName } from "@carnet/core/text";
import { addDays, daysBetween, sortKey, startOf, today } from "~/lib/dates";
import {
  attention,
  daysWithoutAnswer,
  lastNews,
  needsOutcome,
  shownStatus,
} from "~/lib/insights";
import {
  type Application,
  answerKinds,
  type Doc,
  type Lang,
  openStatuses,
  type Store,
} from "~/lib/types";
import {
  activityInfo,
  channelLabel,
  eventInfo,
  kindInfo,
  labelIn,
  statusInfo,
} from "~/lib/vocab";
import { type ContextPart, profileDigest } from "./context";

/** At most this many applications are described: the open ones first. */
const MAX_OPEN = 60;
const MAX_CLOSED = 30;

const weekday = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long",
    timeZone: "UTC",
  });

const list = (title: string, lines: string[]) =>
  lines.length ? [`${title}:`, ...lines].join("\n") : "";

const named = (a: Application) =>
  `${a.company || "(no organisation)"}${a.position ? ` (${a.position})` : ""}`;

function docLine(doc: Doc, store: Store) {
  const application = store.applications.find(
    (a) => a.id === doc.applicationId,
  );
  return [
    `${doc.kind === "cv" ? "CV" : "Cover letter"} "${doc.title}" (${doc.lang})`,
    doc.sentAt ? `sent ${doc.sentAt.slice(0, 10)}` : "draft",
    application ? `for ${application.company}` : "not linked",
  ].join(", ");
}

function applicationLines(store: Store, a: Application, ref: string) {
  const shown = shownStatus(a, store.settings, ref);
  const waiting = shown === "sent" || shown === "no_response";
  const facts = [
    `status: ${labelIn(statusInfo[shown], "label", "en")}`,
    labelIn(kindInfo[a.kind], "label", "en").toLowerCase(),
    a.channel && `via ${channelLabel(a.channel, "en")}`,
    a.location && `in ${a.location}`,
    a.appliedOn && `sent ${a.appliedOn}`,
    waiting && `${daysWithoutAnswer(a, ref)} days without an answer`,
    `in ${langName(a.lang, "en")}`,
  ].filter(Boolean);
  const lines = [`- ${named(a)} [${a.id}]: ${facts.join("; ")}`];
  if (a.next)
    lines.push(
      `  Next step: ${[a.next.date, a.next.note].filter(Boolean).join(", ")}`,
    );
  const events = [...a.events]
    .sort((x, y) => sortKey(x.date).localeCompare(sortKey(y.date)))
    .slice(-8);
  for (const e of events)
    lines.push(
      `  ${[e.date, e.time].filter(Boolean).join(" ")} ${labelIn(eventInfo[e.kind], "label", "en")}${e.note ? `: ${e.note}` : ""}`,
    );
  if (a.description) lines.push(`  The job: ${a.description}`);
  if (a.offer)
    lines.push(
      `  Offer: ${[
        a.offer.missions.join("; "),
        a.offer.requirements.join("; "),
        a.offer.contract,
      ]
        .filter(Boolean)
        .join(" | ")}`,
    );
  const docs = store.documents.filter((d) => d.applicationId === a.id);
  if (docs.length)
    lines.push(`  Documents: ${docs.map((d) => docLine(d, store)).join("; ")}`);
  return lines;
}

function applicationsPart(store: Store, ref: string) {
  const recent = (a: Application) => a.appliedOn || a.createdAt.slice(0, 10);
  const byRecent = (a: Application, b: Application) =>
    sortKey(recent(b)).localeCompare(sortKey(recent(a)));
  const open = store.applications
    .filter((a) => openStatuses.includes(shownStatus(a, store.settings, ref)))
    .sort(byRecent);
  const closed = store.applications
    .filter((a) => !open.includes(a))
    .sort(byRecent);
  const shown = [...open.slice(0, MAX_OPEN), ...closed.slice(0, MAX_CLOSED)];
  const left = store.applications.length - shown.length;
  const lines = shown.flatMap((a) => applicationLines(store, a, ref));
  if (left > 0) lines.push(`(${left} older applications not listed)`);
  return lines.length ? lines.join("\n") : "No application yet.";
}

function todoPart(store: Store, ref: string) {
  const { due, quiet, toComplete, preparing } = attention(store, ref);
  const soon = addDays(ref, 30);
  const coming = [
    ...store.applications.flatMap((a) =>
      a.events
        .filter(
          (e) =>
            eventInfo[e.kind].scheduled &&
            startOf(e.date) >= ref &&
            startOf(e.date) <= soon,
        )
        .map((e) => ({
          date: e.date,
          time: e.time,
          what: `${labelIn(eventInfo[e.kind], "label", "en")} with ${named(a)}${e.note ? `: ${e.note}` : ""}`,
        })),
    ),
    ...store.activities
      .filter(
        (a) => a.date && startOf(a.date) >= ref && startOf(a.date) <= soon,
      )
      .map((a) => ({
        date: a.date,
        time: a.time,
        what: `${labelIn(activityInfo[a.kind], "label", "en")}: ${a.title}${a.organisation ? ` (${a.organisation})` : ""}`,
      })),
  ].sort(
    (a, b) =>
      sortKey(a.date).localeCompare(sortKey(b.date)) ||
      a.time.localeCompare(b.time),
  );
  const { staleDays, noResponseDays } = store.settings;
  return [
    list(
      "Next steps due",
      due.map(
        (a) =>
          `- ${named(a)}: ${a.next?.note || "next step"}, planned ${a.next?.date}${startOf(a.next?.date ?? "") < ref ? " (overdue)" : ""}`,
      ),
    ),
    list(
      `No news for ${staleDays} days or more: a follow-up may help`,
      quiet.map(
        (q) =>
          `- ${named(q.application)}: sent ${q.application.appliedOn}, last news ${q.since} (${q.days} days ago)`,
      ),
    ),
    list(
      "Activities whose outcome isn't noted yet",
      toComplete.map(
        (a) =>
          `- ${a.date} ${a.title}${a.organisation ? ` (${a.organisation})` : ""}`,
      ),
    ),
    list(
      "Coming up in the next 30 days",
      coming.map(
        (c) => `- ${[c.date, c.time].filter(Boolean).join(" ")} ${c.what}`,
      ),
    ),
    list(
      "Being prepared (not sent yet)",
      preparing.map((a) => {
        const kinds = store.documents
          .filter((d) => d.applicationId === a.id)
          .map((d) => (d.kind === "cv" ? "CV" : "letter"));
        return `- ${named(a)}: ${kinds.length ? `${[...new Set(kinds)].join(" and ")} started` : "no CV or letter yet"}`;
      }),
    ),
    `Carnet suggests a follow-up after ${staleDays} days without news, and a sent application with no answer for more than ${noResponseDays} days reads "No response".`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** What was done this week and this month: the numbers a summary starts from. */
function progressPart(store: Store, ref: string) {
  const monday = addDays(
    ref,
    -((new Date(`${ref}T12:00:00Z`).getUTCDay() + 6) % 7),
  );
  const month = `${ref.slice(0, 7)}-01`;
  const within = (date: string, from: string) =>
    Boolean(date) && startOf(date) >= from && startOf(date) <= ref;
  const count = (from: string) => {
    const sent = store.applications.filter((a) =>
      within(a.appliedOn, from),
    ).length;
    const answers = store.applications.reduce(
      (n, a) =>
        n +
        a.events.filter(
          (e) => answerKinds.includes(e.kind) && within(e.date, from),
        ).length,
      0,
    );
    const activities = store.activities.filter((a) =>
      within(a.date, from),
    ).length;
    return `${sent} application(s) sent, ${answers} answer(s) or interview(s), ${activities} activity(ies)`;
  };
  const open = store.applications.filter((a) =>
    openStatuses.includes(shownStatus(a, store.settings, ref)),
  ).length;
  return [
    `This week (since ${weekday(monday)} ${monday}): ${count(monday)}.`,
    `This month (since ${month}): ${count(month)}.`,
    `In all: ${store.applications.length} application(s), ${open} still open; ${store.activities.length} activity(ies).`,
  ].join("\n");
}

function activitiesPart(store: Store, ref: string) {
  const lines = store.activities
    .filter((a) => a.date && daysBetween(startOf(a.date), ref) <= 60)
    .sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)))
    .map((a) => {
      const outcome = a.outcome
        ? ` Outcome: ${a.outcome}`
        : needsOutcome(a, ref)
          ? " Outcome not noted yet."
          : "";
      return `- ${[a.date, a.time].filter(Boolean).join(" ")} ${labelIn(activityInfo[a.kind], "label", "en")}: ${a.title}${a.organisation ? ` (${a.organisation})` : ""}${a.detail ? `. ${a.detail}` : ""}.${outcome}`;
    });
  return lines.length
    ? lines.join("\n")
    : "No activity in the last 60 days or coming up.";
}

/** The parts sent with a message to the assistant beside every page. */
export function overviewParts(
  store: Store,
  lang: Lang,
  ref = today(),
): ContextPart[] {
  return [
    {
      name: "today",
      heading: "Today",
      value: `${weekday(ref)} ${ref}. Dates are written 2026-11-12, or 2026-11 for a month; "~" means about.`,
    },
    { name: "todo", heading: "What needs doing", value: todoPart(store, ref) },
    { name: "progress", heading: "Progress", value: progressPart(store, ref) },
    {
      name: "applications",
      heading: "Applications (newest first)",
      value: applicationsPart(store, ref),
    },
    {
      name: "activities",
      heading: "Other job-search activities (last 60 days and coming up)",
      value: activitiesPart(store, ref),
    },
    {
      name: "documents",
      heading: "CVs and cover letters",
      value:
        store.documents.map((d) => `- ${docLine(d, store)}`).join("\n") ||
        "None yet.",
    },
    {
      name: "profile",
      heading: "Profile of the person (without name or contact details)",
      value: profileDigest(store.profile, lang) || "Still empty.",
    },
  ];
}

/** The application a follow-up would most help: the quietest, else the last sent. */
export function followUpCandidate(store: Store, ref = today()) {
  const { quiet } = attention(store, ref);
  if (quiet[0]) return quiet[0].application;
  return store.applications
    .filter((a) => shownStatus(a, store.settings, ref) === "sent")
    .sort((a, b) =>
      sortKey(lastNews(a, ref)).localeCompare(sortKey(lastNews(b, ref))),
    )[0];
}

/** The next interview or test, within two weeks. */
export function nextInterview(store: Store, ref = today()) {
  const until = addDays(ref, 14);
  return store.applications
    .flatMap((a) =>
      a.events
        .filter(
          (e) =>
            (e.kind === "interview" || e.kind === "test") &&
            startOf(e.date) >= ref &&
            startOf(e.date) <= until,
        )
        .map((e) => ({ application: a, date: e.date })),
    )
    .sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)))[0]
    ?.application;
}
