import { cn } from "@carnet/core/cn";
import { useEffect, useMemo, useState } from "react";
import { DateField } from "~/components/date-field";
import { AddFileButton, FileList } from "~/components/file-list";
import { Icon } from "~/components/icons";
import {
  InlineDate,
  InlineField,
  InlineSelect,
  InlineTime,
} from "~/components/inline-field";
import { openNewApplicationWith } from "~/components/new-application";
import { attempt, toast, undoToast } from "~/components/overlays";
import {
  Badge,
  Button,
  Choices,
  dotTones,
  Empty,
  FilterChip,
  Input,
} from "~/components/ui";
import { t } from "~/i18n";
import {
  createActivity,
  deleteActivity,
  restoreActivity,
  updateActivity,
} from "~/lib/actions";
import { compact, monthTitle, startOf, today } from "~/lib/dates";
import { needsOutcome } from "~/lib/insights";
import { scrollBehavior } from "~/lib/media";
import {
  type Activity,
  type ActivityKind,
  activityKinds,
  type FileRecord,
  fileActivityId,
} from "~/lib/types";
import { activityInfo } from "~/lib/vocab";
import { useHash } from "~/router";

function NewActivity({
  organisations,
  empty,
  onCreated,
}: {
  organisations: string[];
  empty: boolean;
  onCreated: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(empty);
  const [kind, setKind] = useState<ActivityKind>("appointment");
  const [date, setDate] = useState(today());
  const [organisation, setOrganisation] = useState("");
  const [title, setTitle] = useState("");
  const submit = () =>
    attempt(() => {
      const id = createActivity({ kind, date, organisation, title });
      setTitle("");
      setOrganisation("");
      setExpanded(false);
      toast(t("activities.activityAdded"));
      onCreated(id);
    });
  return (
    <>
      {!expanded && (
        <div className="mb-5 md:hidden">
          <Button
            variant="primary"
            icon="plus"
            aria-expanded={false}
            onClick={() => setExpanded(true)}
            className="w-full justify-center"
          >
            {t("activities.newActivity")}
          </Button>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) submit();
        }}
        className={cn(
          "mb-8 rounded-lg border border-line bg-surface p-4 shadow-sm",
          !expanded && "hidden md:block",
        )}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <Choices
            label={t("activities.typeOfActivity")}
            value={kind}
            onChange={setKind}
            options={activityKinds.map((k) => ({
              value: k,
              label: activityInfo[k].label,
              tone: activityInfo[k].tone,
            }))}
          />
          {!empty && (
            <button
              type="button"
              aria-label={t("common.close")}
              onClick={() => setExpanded(false)}
              className="flex size-6 shrink-0 items-center justify-center rounded-sm text-ink-3 transition-colors hover:bg-hover hover:text-ink md:hidden"
            >
              <Icon name="x" size="sm" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <DateField
            value={date}
            onChange={setDate}
            className="w-full sm:w-36"
          />
          <Input
            value={organisation}
            list="known-organisations"
            placeholder={t("activities.organisationAgencySchool")}
            aria-label={t("report.doc.col.organisation")}
            onChange={(e) => setOrganisation(e.target.value)}
            className="w-full sm:w-56"
          />
          <datalist id="known-organisations">
            {organisations.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
          <Input
            value={title}
            placeholder={t("activities.whatIDidInA")}
            aria-label={t("report.doc.col.activity")}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full flex-1 sm:min-w-56"
          />
          <Button
            type="submit"
            variant="primary"
            icon="plus"
            disabled={!title.trim()}
          >
            {t("common.add")}
          </Button>
        </div>
      </form>
    </>
  );
}

function ActivityRow({
  activity,
  files,
  waitingByLabel,
  open,
  onToggle,
}: {
  activity: Activity;
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  open: boolean;
  onToggle: () => void;
}) {
  const info = activityInfo[activity.kind];
  const pendingOutcome = needsOutcome(activity);
  const future = startOf(activity.date) >= today();
  const save = (field: keyof Activity) => (value: string) =>
    updateActivity(activity.id, { [field]: value });

  return (
    <li
      id={activity.id}
      className={cn("scroll-mt-24 transition-colors", open && "bg-sunken/50")}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-bg sm:gap-4"
      >
        <div className="w-14 shrink-0 text-sm tabular-nums text-ink-2">
          {compact(activity.date)}
        </div>
        <span
          className={cn("size-2 shrink-0 rounded-full", dotTones[info.tone])}
        />
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 font-medium lg:line-clamp-1">
            {activity.title || t("common.untitled")}
          </div>
          <div className="line-clamp-2 text-sm text-ink-2 lg:line-clamp-1">
            {info.label}
            {activity.organisation && ` · ${activity.organisation}`}
          </div>
          {(pendingOutcome || future) && (
            <div className="mt-1 md:hidden">
              {pendingOutcome ? (
                <Badge tone="amber">{t("common.outcomeToNote")}</Badge>
              ) : (
                <Badge tone="blue">{t("activities.upcoming")}</Badge>
              )}
            </div>
          )}
        </div>
        <div className="hidden max-w-64 min-w-0 shrink text-right text-sm md:block">
          {pendingOutcome ? (
            <Badge tone="amber">{t("common.outcomeToNote")}</Badge>
          ) : future ? (
            <Badge tone="blue">{t("activities.upcoming")}</Badge>
          ) : (
            <span className="line-clamp-1 text-ink-2">{activity.outcome}</span>
          )}
        </div>
        {files.length > 0 && (
          <span
            className="flex items-center gap-0.5 text-sm text-ink-3 tabular-nums"
            title={t("activities.files")}
          >
            <Icon name="link" size="sm" />
            {files.length}
          </span>
        )}
        <Icon
          name={open ? "chevronDown" : "chevronRight"}
          size="sm"
          className="text-ink-3"
        />
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-x-6 gap-y-3 px-4 pt-1 pb-5 md:grid-cols-2 md:pl-26">
          <div className="grid grid-cols-[1fr_7rem] gap-x-6">
            <InlineDate
              label={t("common.date")}
              value={activity.date}
              onSave={save("date")}
              prefer="near"
            />
            <InlineTime
              label={t("activities.time")}
              value={activity.time}
              onSave={save("time")}
            />
          </div>
          <InlineSelect
            label={t("report.doc.col.kind")}
            value={activity.kind}
            options={activityKinds.map((k) => ({
              value: k,
              label: activityInfo[k].label,
            }))}
            onSave={(kind) => updateActivity(activity.id, { kind })}
          />
          <InlineField
            label={t("report.doc.col.activity")}
            value={activity.title}
            onSave={save("title")}
          />
          <InlineField
            label={t("report.doc.col.organisation")}
            value={activity.organisation}
            onSave={save("organisation")}
          />
          <InlineField
            label={t("common.place")}
            value={activity.place}
            onSave={save("place")}
            placeholder={t("activities.addressCityOrVideoCall")}
          />
          <div className="md:col-span-2">
            <InlineField
              label={t("activities.detail")}
              multiline
              value={activity.detail}
              onSave={save("detail")}
              placeholder={t("activities.theUsefulFactsReferenceProgramme")}
            />
          </div>
          <div className="md:col-span-2">
            <InlineField
              label={t("report.doc.col.outcome")}
              multiline
              value={activity.outcome}
              onSave={save("outcome")}
              placeholder={
                pendingOutcome
                  ? t("activities.whatCameOfIt")
                  : t("activities.addItWhenYouKnow")
              }
            />
          </div>
          <div className="md:col-span-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm text-ink-3">
                {t("activities.proofs")}
              </span>
              <AddFileButton
                activityId={activity.id}
                date={activity.date}
                label={t("activities.addAProof")}
              />
            </div>
            {files.length ? (
              <FileList files={files} waitingByLabel={waitingByLabel} />
            ) : (
              <p className="text-sm text-ink-3">
                {t("activities.invitationCertificateEMailAdd")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 md:col-span-2">
            <Button
              size="sm"
              variant="secondary"
              icon="plus"
              onClick={() =>
                openNewApplicationWith({
                  company: activity.organisation,
                  location: activity.place,
                  description: [activity.title, activity.detail]
                    .filter(Boolean)
                    .join(" — "),
                  kind: activity.kind === "contact" ? "spontaneous" : "offer",
                })
              }
            >
              {t("activities.createAnApplicationFromThis")}
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              onClick={() =>
                attempt(() => {
                  const snapshot = deleteActivity(activity.id);
                  undoToast(t("activities.activityDeleted"), () =>
                    restoreActivity(snapshot),
                  );
                })
              }
            >
              {t("common.delete")}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

type ActivityFilter = "all" | "upcoming" | "outcome" | ActivityKind;

export function ActivitiesView({
  activities,
  files,
  waitingByLabel,
  organisations,
}: {
  activities: Activity[];
  files: FileRecord[];
  waitingByLabel: Record<string, number>;
  organisations: string[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [query, setQuery] = useState("");
  const hash = useHash();

  // /activities#id opens that activity (links from Aujourd'hui).
  useEffect(() => {
    if (hash) {
      setFilter("all");
      setQuery("");
      setOpen(hash);
    }
  }, [hash]);

  const now = today();
  const upcomingCount = useMemo(
    () => activities.filter((a) => startOf(a.date) >= now).length,
    [activities, now],
  );
  const outcomeCount = useMemo(
    () => activities.filter((a) => needsOutcome(a, now)).length,
    [activities, now],
  );
  const usedKinds = useMemo(
    () => activityKinds.filter((k) => activities.some((a) => a.kind === k)),
    [activities],
  );

  const q = fold(query.trim());
  const visible = useMemo(() => {
    const byTab =
      filter === "all"
        ? activities
        : filter === "upcoming"
          ? activities.filter((a) => startOf(a.date) >= now)
          : filter === "outcome"
            ? activities.filter((a) => needsOutcome(a, now))
            : activities.filter((a) => a.kind === filter);
    if (!q) return byTab;
    return byTab.filter((a) =>
      fold(
        `${a.title} ${a.organisation} ${a.place} ${a.detail} ${a.outcome} ${activityInfo[a.kind].label}`,
      ).includes(q),
    );
  }, [activities, filter, now, q]);

  const months = new Map<string, Activity[]>();
  for (const activity of visible) {
    const key = activity.date.replace("~", "").slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), activity]);
  }

  return (
    <>
      <NewActivity
        organisations={organisations}
        empty={activities.length === 0}
        onCreated={(id) => {
          setFilter("all");
          setOpen(id);
          setTimeout(
            () =>
              document.getElementById(id)?.scrollIntoView({
                block: "center",
                behavior: scrollBehavior(),
              }),
            60,
          );
        }}
      />
      {activities.length > 0 && (
        <div className="mb-5 flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <FilterChip
              pressed={filter === "all"}
              onClick={() => setFilter("all")}
              count={activities.length}
            >
              {t("activities.all")}
            </FilterChip>
            {upcomingCount > 0 && (
              <FilterChip
                pressed={filter === "upcoming"}
                onClick={() =>
                  setFilter(filter === "upcoming" ? "all" : "upcoming")
                }
                tone="blue"
                count={upcomingCount}
              >
                {t("activities.upcoming")}
              </FilterChip>
            )}
            {outcomeCount > 0 && (
              <FilterChip
                pressed={filter === "outcome"}
                onClick={() =>
                  setFilter(filter === "outcome" ? "all" : "outcome")
                }
                tone="amber"
                count={outcomeCount}
              >
                {t("common.outcomeToNote")}
              </FilterChip>
            )}
            {usedKinds.length > 1 &&
              usedKinds.map((kind) => (
                <FilterChip
                  key={kind}
                  pressed={filter === kind}
                  onClick={() => setFilter(filter === kind ? "all" : kind)}
                  tone={activityInfo[kind].tone}
                  count={activities.filter((a) => a.kind === kind).length}
                >
                  {activityInfo[kind].label}
                </FilterChip>
              ))}
          </div>
          <label className="relative w-full shrink-0 sm:w-56">
            <span className="sr-only">{t("activities.search")}</span>
            <Icon
              name="search"
              size="sm"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-3"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("activities.search")}
              className="h-8 w-full rounded-md border border-line bg-surface pr-2.5 pl-8 text-base shadow-sm transition-colors hover:border-line-strong focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
            />
          </label>
        </div>
      )}
      {activities.length === 0 ? (
        <Empty icon="activities" title={t("activities.noActivitiesYet")}>
          {t("activities.aFollowUpAppointmentAn")}
        </Empty>
      ) : visible.length === 0 ? (
        <Empty
          icon="search"
          title={
            q
              ? t("activities.nothingFor", { query: query.trim() })
              : t("activities.noActivitiesInThisFilter")
          }
          action={
            <Button
              size="sm"
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              {t("activities.showAll")}
            </Button>
          }
        />
      ) : (
        [...months.entries()].map(([month, items]) => (
          <section key={month} className="mb-6">
            <h2 className="mb-2 px-1 text-sm font-semibold text-ink-2">
              {monthTitle(month)}
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface shadow-sm">
              {items.map((activity) => (
                <ActivityRow
                  key={activity.id}
                  activity={activity}
                  files={files.filter((f) => fileActivityId(f) === activity.id)}
                  waitingByLabel={waitingByLabel}
                  open={open === activity.id}
                  onToggle={() =>
                    setOpen(open === activity.id ? null : activity.id)
                  }
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
