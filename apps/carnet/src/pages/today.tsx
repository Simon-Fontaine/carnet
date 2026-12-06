/** "Aujourd'hui": what is coming, what to do, what is being prepared. */
import { type ReactNode, useState } from "react";
import { Icon } from "~/components/icons";
import { Page } from "~/components/shell";
import { Badge, ButtonLink, dotTones } from "~/components/ui";
import { t, tPlural } from "~/i18n";
import {
  compact,
  daysBetween,
  describe,
  endOf,
  onDate,
  relative,
  startOf,
  today,
} from "~/lib/dates";
import { attention, thisMonth } from "~/lib/insights";
import { useStore } from "~/lib/store";
import { activityInfo, statusInfo } from "~/lib/vocab";
import { Link } from "~/router";
import {
  CompleteOutcomeButton,
  DueActions,
  NewApplicationButton,
  QuietActions,
} from "./today-actions";

function Group({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section className="mb-8">
      <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-ink-2">
        {title}
        <span className="rounded-full bg-sunken px-1.5 text-xs text-ink-3 tabular-nums">
          {count}
        </span>
      </h2>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
        {children}
      </ul>
    </section>
  );
}

function Row({
  href,
  title,
  meta,
  actions,
  tone,
}: {
  href: string;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  tone?: keyof typeof dotTones;
}) {
  return (
    <li className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-bg">
      <div className="flex min-w-0 flex-1 basis-60 items-center gap-4">
        {tone && (
          <span
            aria-hidden
            className={`size-2 shrink-0 rounded-full ${dotTones[tone]}`}
          />
        )}
        <Link href={href} className="min-w-0 flex-1">
          <div className="line-clamp-2 font-medium lg:line-clamp-1">
            {title}
          </div>
          {meta && (
            <div className="mt-0.5 line-clamp-2 text-sm text-ink-2 lg:line-clamp-1">
              {meta}
            </div>
          )}
        </Link>
      </div>
      {actions}
    </li>
  );
}

function DayBadge({ date, time }: { date: string; time: string }) {
  const days = daysBetween(today(), startOf(date));
  const label =
    days === 0
      ? t("common.today")
      : days === 1
        ? t("common.tomorrow")
        : compact(date);
  return (
    <div className="w-24 shrink-0">
      <div className={days <= 1 ? "font-semibold text-accent" : "font-medium"}>
        {label}
      </div>
      <div className="text-sm text-ink-3 tabular-nums">
        {time || (days > 1 ? relative(date) : "")}
      </div>
    </div>
  );
}

function plannedOn(date: string) {
  return t("today.planned", { date: onDate(date) });
}

export default function TodayPage() {
  const store = useStore();
  const [allUpcoming, setAllUpcoming] = useState(false);
  const firstName = store.profile.name.split(" ")[0];
  const now = today();
  const { upcoming, due, quiet, toComplete, preparing } = attention(store, now);
  const month = thisMonth(store, now);
  const todo = due.length + quiet.length + toComplete.length;
  const soon = upcoming.filter(
    (u) => daysBetween(now, startOf(u.date)) <= 7,
  ).length;
  const profileDone = store.profile.sections.some((s) =>
    s.kind === "entries"
      ? s.entries.length > 0
      : s.kind === "skills"
        ? s.groups.length > 0
        : Boolean(
            typeof s.text === "string"
              ? s.text.trim()
              : Object.values(s.text).some((v) => v?.trim()),
          ),
  );
  const cvDone = store.documents.some((d) => d.kind === "cv");
  const appDone =
    store.applications.length > 0 || store.activities.length > 0;
  const freshStart = !appDone;

  const summary = freshStart
    ? t("today.yourNotebookIsReady")
    : todo === 0 && soon === 0
      ? preparing.length > 0
        ? plural(
            preparing.length,
            ["candidature en préparation", "candidatures en préparation"],
            ["application being prepared", "applications being prepared"],
          )
        : t("today.nothingUrgentAGoodDay")
      : [
          todo > 0 &&
            plural(
              todo,
              ["chose à faire", "choses à faire"],
              ["thing to do", "things to do"],
            ),
          soon > 0 &&
            plural(
              soon,
              ["rendez-vous cette semaine", "rendez-vous cette semaine"],
              ["appointment this week", "appointments this week"],
            ),
        ]
          .filter(Boolean)
          .join(" · ");

  const shownUpcoming = allUpcoming ? upcoming : upcoming.slice(0, 6);

  return (
    <Page>
      <header className="mb-10">
        <p className="text-sm font-medium text-ink-3 first-letter:uppercase">
          {describe(now)}
        </p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">
          {firstName
            ? t("today.hello", { firstName })
            : t("today.hello2")}
        </h1>
        <p className="mt-1 text-md text-ink-2">{summary}</p>
      </header>

      <Group title={t("today.comingUp")} count={upcoming.length}>
        {shownUpcoming.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-bg"
          >
            <DayBadge date={item.date} time={item.time} />
            <Link href={item.href} className="min-w-0 flex-1">
              <div className="line-clamp-2 font-medium lg:line-clamp-1">
                {item.title}
              </div>
              <div className="mt-0.5 line-clamp-2 text-sm text-ink-2 lg:line-clamp-1">
                {[item.subtitle, item.place].filter(Boolean).join(" · ")}
              </div>
            </Link>
          </li>
        ))}
        {upcoming.length > 6 && (
          <li className="px-4 py-2 text-center">
            <button
              type="button"
              onClick={() => setAllUpcoming((v) => !v)}
              className="text-sm font-medium text-accent underline-offset-2 hover:underline"
            >
              {allUpcoming
                ? t("today.showLess")
                : t("today.showMore", { value: upcoming.length - 6 })}
            </button>
          </li>
        )}
      </Group>

      <Group title={t("common.todo")} count={todo}>
        {due.map((a) => {
          const overdue = Boolean(a.next?.date && endOf(a.next.date) < now);
          return (
            <Row
              key={`due-${a.id}`}
              href={`/applications/${a.id}`}
              tone={overdue ? "red" : "accent"}
              title={
                <>
                  {a.next?.note || t("today.nextStep")}{" "}
                  <span className="font-normal text-ink-2">· {a.company}</span>
                </>
              }
              meta={
                <>
                  {overdue && (
                    <span className="font-medium text-red">
                      {t("today.overdue")}
                    </span>
                  )}
                  {plannedOn(a.next?.date ?? "")}
                  {a.position ? ` · ${a.position}` : ""}
                </>
              }
              actions={a.next && <DueActions id={a.id} next={a.next} />}
            />
          );
        })}
        {quiet.map(({ application: a, days }) => (
          <Row
            key={`quiet-${a.id}`}
            href={`/applications/${a.id}`}
            tone="blue"
            title={
              <>
                {a.company}{" "}
                <span className="font-normal text-ink-2">· {a.position}</span>
              </>
            }
            meta={t("today.noNewsForDaysSent", { days, appliedOn: compact(a.appliedOn) })}
            actions={<QuietActions application={a} />}
          />
        ))}
        {toComplete.map((activity) => (
          <Row
            key={`act-${activity.id}`}
            href={`/activities#${activity.id}`}
            tone="amber"
            title={
              <>
                {t("common.outcomeToNote")}{" "}
                <span className="font-normal text-ink-2">
                  · {activity.title}
                </span>
              </>
            }
            meta={`${activityInfo[activity.kind].label} · ${compact(activity.date)} · ${activity.organisation}`}
            actions={<CompleteOutcomeButton activity={activity} />}
          />
        ))}
      </Group>

      <Group
        title={t("today.beingPrepared")}
        count={preparing.length}
      >
        {preparing.map((a) => {
          const docs = store.documents.filter((d) => d.applicationId === a.id);
          const hasCv = docs.some((d) => d.kind === "cv");
          const hasLetter = docs.some((d) => d.kind === "letter");
          const created = relative(a.createdAt.slice(0, 10));
          return (
            <Row
              key={a.id}
              href={`/applications/${a.id}`}
              title={
                <>
                  {a.company}{" "}
                  <span className="font-normal text-ink-2">· {a.position}</span>
                </>
              }
              meta={
                hasCv && hasLetter
                  ? t("today.cvAndLetterInProgress", { created })
                  : hasCv
                    ? t("today.cvInProgressCreated", { created })
                    : hasLetter
                      ? t("today.letterInProgressCreated", { created })
                      : t("today.noCvOrLetterYet")
              }
              actions={
                <Badge tone={statusInfo[a.status].tone}>
                  {statusInfo[a.status].label}
                </Badge>
              }
            />
          );
        })}
      </Group>

      {todo === 0 &&
        upcoming.length === 0 &&
        preparing.length === 0 &&
        (freshStart ? (
          <div className="mb-8 rounded-lg border border-line bg-surface p-6 shadow-sm">
            <h2 className="text-md font-semibold">
              {t("today.gettingStarted")}
            </h2>
            <ol className="mt-4 grid gap-3 sm:grid-cols-3">
              <li className="flex flex-col gap-2 rounded-lg border border-line bg-bg p-4">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-accent uppercase">
                  {profileDone && (
                    <Icon name="check" size="xs" className="text-green" />
                  )}
                  1 · {t("nav.profile")}
                </span>
                <p className="flex-1 text-sm text-ink-2">
                  {t("today.enterYourExperienceEducationAnd")}
                </p>
                <ButtonLink href="/profile" size="sm" className="self-start">
                  {profileDone
                    ? t("today.viewMyProfile")
                    : t("today.completeMyProfile")}
                </ButtonLink>
              </li>
              <li className="flex flex-col gap-2 rounded-lg border border-line bg-bg p-4">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-accent uppercase">
                  {cvDone && (
                    <Icon name="check" size="xs" className="text-green" />
                  )}
                  2 · {t("nav.documents")}
                </span>
                <p className="flex-1 text-sm text-ink-2">
                  {t("today.createABaseCvTo")}
                </p>
                <ButtonLink href="/documents" size="sm" className="self-start">
                  {cvDone
                    ? t("today.viewMyDocuments")
                    : t("today.createACv")}
                </ButtonLink>
              </li>
              <li className="flex flex-col gap-2 rounded-lg border border-line bg-bg p-4">
                <span className="text-xs font-semibold text-accent uppercase">
                  3 · {t("nav.applications")}
                </span>
                <p className="flex-1 text-sm text-ink-2">
                  {t("today.logAnOpeningYouLike")}
                </p>
                <div className="self-start">
                  <NewApplicationButton step />
                </div>
              </li>
            </ol>
          </div>
        ) : (
          <div className="mb-8 rounded-lg border border-dashed border-line-strong px-6 py-10 text-center">
            <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-green-soft text-green">
              <Icon name="check" size="lg" />
            </span>
            <p className="text-md font-medium">
              {t("today.allUpToDate")}
            </p>
            <p className="mt-1 text-base text-ink-2">
              {t("today.spottedAnOpeningCreateThe")}
            </p>
            <div className="mt-4">
              <NewApplicationButton />
            </div>
          </div>
        ))}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-sunken px-5 py-4">
        <div>
          <div className="text-sm font-medium text-ink-2">
            {t("today.thisMonth")}
          </div>
          <div className="mt-0.5 text-md">
            {tPlural("report.doc.count.sent", month.sent)}
            {" · "}
            {tPlural("common.count.activities", month.activities)}
          </div>
        </div>
        <ButtonLink href="/report" icon="report" variant="secondary">
          {t("today.jobSearchRecord")}
        </ButtonLink>
      </section>
    </Page>
  );
}
