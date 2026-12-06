/** "Aujourd'hui": what is coming, what to do, what is being prepared. */
import { type ReactNode, useState } from "react";
import { Icon } from "~/components/icons";
import { Page } from "~/components/shell";
import { Badge, ButtonLink, dotTones } from "~/components/ui";
import { t } from "~/i18n";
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

const plural = (n: number, fr: [string, string], en: [string, string]) =>
  `${n} ${t(n > 1 ? fr[1] : fr[0], n === 1 ? en[0] : en[1])}`;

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
      ? t("Aujourd'hui", "Today")
      : days === 1
        ? t("Demain", "Tomorrow")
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
  return t(`Prévu ${onDate(date)}`, `Planned ${onDate(date)}`);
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
    ? t("Votre carnet est prêt.", "Your notebook is ready.")
    : todo === 0 && soon === 0
      ? preparing.length > 0
        ? plural(
            preparing.length,
            ["candidature en préparation", "candidatures en préparation"],
            ["application being prepared", "applications being prepared"],
          )
        : t(
            "Rien d'urgent. Une bonne journée pour chercher de nouvelles offres.",
            "Nothing urgent. A good day to look for new openings.",
          )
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
            ? t(`Bonjour ${firstName}`, `Hello ${firstName}`)
            : t("Bonjour", "Hello")}
        </h1>
        <p className="mt-1 text-md text-ink-2">{summary}</p>
      </header>

      <Group title={t("À venir", "Coming up")} count={upcoming.length}>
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
                ? t("Afficher moins", "Show less")
                : t(
                    `Voir les ${upcoming.length - 6} autres`,
                    `Show ${upcoming.length - 6} more`,
                  )}
            </button>
          </li>
        )}
      </Group>

      <Group title={t("À faire", "To do")} count={todo}>
        {due.map((a) => {
          const overdue = Boolean(a.next?.date && endOf(a.next.date) < now);
          return (
            <Row
              key={`due-${a.id}`}
              href={`/applications/${a.id}`}
              tone={overdue ? "red" : "accent"}
              title={
                <>
                  {a.next?.note || t("Prochaine étape", "Next step")}{" "}
                  <span className="font-normal text-ink-2">· {a.company}</span>
                </>
              }
              meta={
                <>
                  {overdue && (
                    <span className="font-medium text-red">
                      {t("En retard · ", "Overdue · ")}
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
            meta={t(
              `Sans nouvelles depuis ${days} jours · envoyée le ${compact(a.appliedOn)}`,
              `No news for ${days} days · sent on ${compact(a.appliedOn)}`,
            )}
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
                {t("Suite à noter", "Outcome to note")}{" "}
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
        title={t("En préparation", "Being prepared")}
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
                  ? t(
                      `CV et lettre en cours · créée ${created}`,
                      `CV and letter in progress · created ${created}`,
                    )
                  : hasCv
                    ? t(
                        `CV en cours · créée ${created}`,
                        `CV in progress · created ${created}`,
                      )
                    : hasLetter
                      ? t(
                          `Lettre en cours · créée ${created}`,
                          `Letter in progress · created ${created}`,
                        )
                      : t(
                          "Pas encore de CV ni de lettre",
                          "No CV or letter yet",
                        )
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
              {t("Bien démarrer", "Getting started")}
            </h2>
            <ol className="mt-4 grid gap-3 sm:grid-cols-3">
              <li className="flex flex-col gap-2 rounded-lg border border-line bg-bg p-4">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-accent uppercase">
                  {profileDone && (
                    <Icon name="check" size="xs" className="text-green" />
                  )}
                  1 · {t("Profil", "Profile")}
                </span>
                <p className="flex-1 text-sm text-ink-2">
                  {t(
                    "Ajoutez vos expériences, formations et compétences une seule fois.",
                    "Enter your experience, education and skills once.",
                  )}
                </p>
                <ButtonLink href="/profile" size="sm" className="self-start">
                  {profileDone
                    ? t("Voir mon profil", "View my profile")
                    : t("Compléter mon profil", "Complete my profile")}
                </ButtonLink>
              </li>
              <li className="flex flex-col gap-2 rounded-lg border border-line bg-bg p-4">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-accent uppercase">
                  {cvDone && (
                    <Icon name="check" size="xs" className="text-green" />
                  )}
                  2 · {t("Documents", "Documents")}
                </span>
                <p className="flex-1 text-sm text-ink-2">
                  {t(
                    "Créez un CV de base, à adapter ensuite à chaque offre.",
                    "Create a base CV, to tailor to each offer later.",
                  )}
                </p>
                <ButtonLink href="/documents" size="sm" className="self-start">
                  {cvDone
                    ? t("Voir mes documents", "View my documents")
                    : t("Créer un CV", "Create a CV")}
                </ButtonLink>
              </li>
              <li className="flex flex-col gap-2 rounded-lg border border-line bg-bg p-4">
                <span className="text-xs font-semibold text-accent uppercase">
                  3 · {t("Candidatures", "Applications")}
                </span>
                <p className="flex-1 text-sm text-ink-2">
                  {t(
                    "Enregistrez une offre qui vous plaît pour préparer CV, lettre et suivi.",
                    "Log an opening you like to prepare your CV, letter and follow-up.",
                  )}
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
              {t("Tout est à jour", "All up to date")}
            </p>
            <p className="mt-1 text-base text-ink-2">
              {t(
                "Une offre repérée ? Créez la candidature : le CV et la lettre suivront.",
                "Spotted an opening? Create the application: the CV and letter will follow.",
              )}
            </p>
            <div className="mt-4">
              <NewApplicationButton />
            </div>
          </div>
        ))}

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-sunken px-5 py-4">
        <div>
          <div className="text-sm font-medium text-ink-2">
            {t("Ce mois-ci", "This month")}
          </div>
          <div className="mt-0.5 text-md">
            {plural(
              month.sent,
              ["candidature envoyée", "candidatures envoyées"],
              ["application sent", "applications sent"],
            )}
            {" · "}
            {plural(
              month.activities,
              ["démarche", "démarches"],
              ["activity", "activities"],
            )}
          </div>
        </div>
        <ButtonLink href="/report" icon="report" variant="secondary">
          {t("Relevé de recherche", "Job search record")}
        </ButtonLink>
      </section>
    </Page>
  );
}
