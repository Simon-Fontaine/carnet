/** "Aujourd'hui": what is coming, what to do, what is being prepared. */
import { cn } from "@carnet/core/cn";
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
import styles from "./today.module.css";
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
    <section className={styles.group}>
      <h2 className={styles.groupHeading}>
        {title}
        <span className={styles.groupCount}>{count}</span>
      </h2>
      <ul className={styles.list}>{children}</ul>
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
    <li className={styles.row}>
      <div className={styles.rowMain}>
        {tone && (
          <span aria-hidden className={cn(styles.dot, dotTones[tone])} />
        )}
        <Link href={href} className={styles.rowLink}>
          <div className={styles.rowTitle}>{title}</div>
          {meta && <div className={styles.rowMeta}>{meta}</div>}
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
    <div className={styles.dayBadge}>
      <div className={days <= 1 ? styles.dayLabelSoon : styles.dayLabel}>
        {label}
      </div>
      <div className={styles.daySub}>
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
  const appDone = store.applications.length > 0 || store.activities.length > 0;
  const freshStart = !appDone;

  const summary = freshStart
    ? t("today.yourNotebookIsReady")
    : todo === 0 && soon === 0
      ? preparing.length > 0
        ? tPlural("today.preparingCount", preparing.length)
        : t("today.nothingUrgentAGoodDay")
      : [
          todo > 0 && tPlural("today.todoCount", todo),
          soon > 0 && tPlural("today.appointmentCount", soon),
        ]
          .filter(Boolean)
          .join(" · ");

  const shownUpcoming = allUpcoming ? upcoming : upcoming.slice(0, 6);

  return (
    <Page>
      <header className={styles.header}>
        <p className={styles.dateLine}>{describe(now)}</p>
        <h1 className={styles.heading}>
          {firstName ? t("today.hello", { firstName }) : t("today.hello2")}
        </h1>
        <p className={styles.summary}>{summary}</p>
      </header>

      <Group title={t("today.comingUp")} count={upcoming.length}>
        {shownUpcoming.map((item) => (
          <li key={item.id} className={styles.upcomingRow}>
            <DayBadge date={item.date} time={item.time} />
            <Link href={item.href} className={styles.rowLink}>
              <div className={styles.rowTitle}>{item.title}</div>
              <div className={styles.rowMeta}>
                {[item.subtitle, item.place].filter(Boolean).join(" · ")}
              </div>
            </Link>
          </li>
        ))}
        {upcoming.length > 6 && (
          <li className={styles.toggleMoreRow}>
            <button
              type="button"
              onClick={() => setAllUpcoming((v) => !v)}
              className={styles.toggleMoreBtn}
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
                  <span className={styles.rowSub}>· {a.company}</span>
                </>
              }
              meta={
                <>
                  {overdue && (
                    <span className={styles.overdue}>{t("today.overdue")}</span>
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
                <span className={styles.rowSub}>· {a.position}</span>
              </>
            }
            meta={t("today.noNewsForDaysSent", {
              days,
              appliedOn: compact(a.appliedOn),
            })}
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
                <span className={styles.rowSub}>· {activity.title}</span>
              </>
            }
            meta={`${activityInfo[activity.kind].label} · ${compact(activity.date)} · ${activity.organisation}`}
            actions={<CompleteOutcomeButton activity={activity} />}
          />
        ))}
      </Group>

      <Group title={t("today.beingPrepared")} count={preparing.length}>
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
                  <span className={styles.rowSub}>· {a.position}</span>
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
          <div className={styles.guideCard}>
            <h2 className={styles.guideTitle}>{t("today.gettingStarted")}</h2>
            <ol className={styles.guideSteps}>
              <li className={styles.guideStep}>
                <span className={styles.guideStepLabel}>
                  {profileDone && (
                    <Icon name="check" size="xs" className={styles.checkIcon} />
                  )}
                  1 · {t("nav.profile")}
                </span>
                <p className={styles.guideStepBody}>
                  {t("today.enterYourExperienceEducationAnd")}
                </p>
                <ButtonLink
                  href="/profile"
                  size="sm"
                  className={styles.selfStart}
                >
                  {profileDone
                    ? t("today.viewMyProfile")
                    : t("today.completeMyProfile")}
                </ButtonLink>
              </li>
              <li className={styles.guideStep}>
                <span className={styles.guideStepLabel}>
                  {cvDone && (
                    <Icon name="check" size="xs" className={styles.checkIcon} />
                  )}
                  2 · {t("nav.documents")}
                </span>
                <p className={styles.guideStepBody}>
                  {t("today.createABaseCvTo")}
                </p>
                <ButtonLink
                  href="/documents"
                  size="sm"
                  className={styles.selfStart}
                >
                  {cvDone ? t("today.viewMyDocuments") : t("today.createACv")}
                </ButtonLink>
              </li>
              <li className={styles.guideStep}>
                <span className={styles.guideStepLabel}>
                  3 · {t("nav.applications")}
                </span>
                <p className={styles.guideStepBody}>
                  {t("today.logAnOpeningYouLike")}
                </p>
                <div className={styles.selfStart}>
                  <NewApplicationButton step />
                </div>
              </li>
            </ol>
          </div>
        ) : (
          <div className={styles.caughtUp}>
            <span className={styles.caughtUpIcon}>
              <Icon name="check" size="lg" />
            </span>
            <p className={styles.caughtUpTitle}>{t("today.allUpToDate")}</p>
            <p className={styles.caughtUpBody}>
              {t("today.spottedAnOpeningCreateThe")}
            </p>
            <div className={styles.caughtUpAction}>
              <NewApplicationButton />
            </div>
          </div>
        ))}

      <section className={styles.monthCard}>
        <div>
          <div className={styles.monthLabel}>{t("today.thisMonth")}</div>
          <div className={styles.monthCounts}>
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
