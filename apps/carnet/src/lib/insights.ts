/** What needs attention, derived from the data (nothing here is stored). */
import { addDays, daysBetween, endOf, sortKey, startOf, today } from "./dates";
import {
  type Activity,
  type AppEvent,
  type Application,
  answerKinds,
  openStatuses,
  outcomeExpected,
  type Settings,
  type ShownStatus,
  type Store,
} from "./types";
import { eventInfo } from "./vocab";

/**
 * Since when the application has been waiting for an answer: the day it was
 * sent, or the employer's last answer (see `answerKinds`).
 */
export function waitingSince(application: Application, ref = today()) {
  const dates = [
    application.appliedOn,
    ...application.events
      .filter((e) => answerKinds.includes(e.kind))
      .map((e) => e.date),
  ]
    .filter((d) => d && startOf(d) <= ref)
    .sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  return dates[0] ?? "";
}

/** Days without an answer (0 when the application was not sent). */
export function daysWithoutAnswer(application: Application, ref = today()) {
  const since = waitingSince(application, ref);
  return since ? daysBetween(startOf(since), ref) : 0;
}

/**
 * The one "no response" rule, used everywhere (lists, Aujourd'hui, job-search
 * record): an application still "Envoyée" with no answer for more than
 * `settings.noResponseDays` days is shown as "Sans réponse". Nothing is
 * stored: an answer logged later brings it back.
 */
export function shownStatus(
  application: Application,
  settings: Pick<Settings, "noResponseDays">,
  ref = today(),
): ShownStatus {
  if (application.status !== "sent") return application.status;
  return daysWithoutAnswer(application, ref) > settings.noResponseDays
    ? "no_response"
    : "sent";
}

export function isOpen(
  application: Application,
  settings: Pick<Settings, "noResponseDays">,
  ref = today(),
) {
  return openStatuses.includes(shownStatus(application, settings, ref));
}

/**
 * The most recent dated exchange that resets the follow-up timer: the day
 * sent, an employer answer, a follow-up or an outgoing message. Automated
 * acknowledgements and personal notes do not reset the clock.
 */
export function lastNews(application: Application, ref = today()) {
  const dates = [
    application.appliedOn,
    ...application.events
      .filter(
        (e) =>
          answerKinds.includes(e.kind) ||
          e.kind === "followup" ||
          e.kind === "message",
      )
      .map((e) => e.date),
  ]
    .filter((d) => d && startOf(d) <= ref)
    .sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  return dates[0] ?? "";
}

export function lastEvent(
  application: Application,
  ref = today(),
): AppEvent | undefined {
  return [...application.events]
    .filter((e) => startOf(e.date) <= ref)
    .sort((a, b) => sortKey(b.date).localeCompare(sortKey(a.date)))[0];
}

export interface Upcoming {
  id: string;
  date: string;
  time: string;
  place: string;
  title: string;
  subtitle: string;
  href: string;
}

export interface Quiet {
  application: Application;
  since: string;
  days: number;
}

export function isDue(date: string, ref = today()) {
  if (!date) return false;
  // A month ("2026-12") is due from its first day; a day, three days ahead.
  return /^~?\d{4}-\d{2}-\d{2}$/.test(date)
    ? startOf(date) <= addDays(ref, 3)
    : startOf(date) <= ref;
}

export function needsOutcome(activity: Activity, ref = today()) {
  return (
    outcomeExpected.includes(activity.kind) &&
    !activity.outcome.trim() &&
    endOf(activity.date) < ref
  );
}

export function attention(store: Store, ref = today()) {
  const upcoming: Upcoming[] = [];
  for (const application of store.applications)
    for (const event of application.events)
      if (eventInfo[event.kind].scheduled && startOf(event.date) >= ref)
        upcoming.push({
          id: `e:${application.id}:${event.id}`,
          date: event.date,
          time: event.time,
          place: event.place,
          title: `${eventInfo[event.kind].label} · ${application.company}`,
          subtitle: event.note || application.position,
          href: `/applications/${application.id}`,
        });
  for (const activity of store.activities)
    if (activity.date && startOf(activity.date) >= ref)
      upcoming.push({
        id: `a:${activity.id}`,
        date: activity.date,
        time: activity.time,
        place: activity.place,
        title: activity.title,
        subtitle: activity.organisation,
        href: `/activities#${activity.id}`,
      });
  upcoming.sort(
    (a, b) =>
      sortKey(a.date).localeCompare(sortKey(b.date)) ||
      a.time.localeCompare(b.time),
  );

  const open = store.applications.filter((a) =>
    openStatuses.includes(a.status),
  );
  const due = open
    .filter((a) => a.next && isDue(a.next.date, ref))
    .sort((a, b) =>
      sortKey(a.next?.date ?? "").localeCompare(sortKey(b.next?.date ?? "")),
    );

  // Waiting, but not yet "Sans réponse": a reminder may help.
  const quiet: Quiet[] = open
    .filter(
      (a) => shownStatus(a, store.settings, ref) === "sent" && !due.includes(a),
    )
    .map((a) => {
      const since = lastNews(a, ref);
      return {
        application: a,
        since,
        days: since ? daysBetween(startOf(since), ref) : 0,
      };
    })
    .filter((q) => q.since && q.days >= store.settings.staleDays)
    .sort((a, b) => b.days - a.days);

  const toComplete = store.activities
    .filter((a) => needsOutcome(a, ref))
    .sort((a, b) => sortKey(a.date).localeCompare(sortKey(b.date)));

  const preparing = store.applications
    .filter((a) => a.status === "preparing")
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return { upcoming, due, quiet, toComplete, preparing };
}

export function attentionCount(store: Store) {
  const a = attention(store);
  return (
    a.due.length +
    a.quiet.length +
    a.toComplete.length +
    a.upcoming.filter((u) => daysBetween(today(), startOf(u.date)) <= 7).length
  );
}

/** Applications sent and activities done in the current month. */
export function thisMonth(store: Store, ref = today()) {
  const month = ref.slice(0, 7);
  return {
    sent: store.applications.filter((a) =>
      a.appliedOn.replace("~", "").startsWith(month),
    ).length,
    activities: store.activities.filter(
      (a) =>
        a.date.replace("~", "").startsWith(month) && startOf(a.date) <= ref,
    ).length,
  };
}
