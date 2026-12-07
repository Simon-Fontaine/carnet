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
import styles from "./activities-view.module.css";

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
        <div className={styles.mobileAddWrap}>
          <Button
            variant="primary"
            icon="plus"
            aria-expanded={false}
            onClick={() => setExpanded(true)}
            className={styles.mobileAddBtn}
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
        className={cn(styles.newForm, !expanded && styles.newFormCollapsed)}
      >
        <div className={styles.newFormHeader}>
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
              className={styles.closeBtn}
            >
              <Icon name="x" size="sm" />
            </button>
          )}
        </div>
        <div className={styles.newFormRow}>
          <DateField
            value={date}
            onChange={setDate}
            className={styles.dateInput}
          />
          <Input
            value={organisation}
            list="known-organisations"
            placeholder={t("activities.organisationAgencySchool")}
            aria-label={t("report.doc.col.organisation")}
            onChange={(e) => setOrganisation(e.target.value)}
            className={styles.orgInput}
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
            className={styles.titleInput}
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
      className={cn(styles.rowItem, open && styles.rowItemOpen)}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={styles.rowToggle}
      >
        <div className={styles.rowDate}>{compact(activity.date)}</div>
        <span className={cn(styles.dot, dotTones[info.tone])} />
        <div className={styles.rowMain}>
          <div className={styles.rowTitle}>
            {activity.title || t("common.untitled")}
          </div>
          <div className={styles.rowSub}>
            {info.label}
            {activity.organisation && ` · ${activity.organisation}`}
          </div>
          {(pendingOutcome || future) && (
            <div className={styles.mobileBadge}>
              {pendingOutcome ? (
                <Badge tone="amber">{t("common.outcomeToNote")}</Badge>
              ) : (
                <Badge tone="blue">{t("activities.upcoming")}</Badge>
              )}
            </div>
          )}
        </div>
        <div className={styles.desktopOutcome}>
          {pendingOutcome ? (
            <Badge tone="amber">{t("common.outcomeToNote")}</Badge>
          ) : future ? (
            <Badge tone="blue">{t("activities.upcoming")}</Badge>
          ) : (
            <span className={styles.outcomeClamp}>{activity.outcome}</span>
          )}
        </div>
        {files.length > 0 && (
          <span className={styles.fileCount} title={t("activities.files")}>
            <Icon name="link" size="sm" />
            {files.length}
          </span>
        )}
        <Icon
          name={open ? "chevronDown" : "chevronRight"}
          size="sm"
          className={styles.chevron}
        />
      </button>
      {open && (
        <div className={styles.detail}>
          <div className={styles.dateTimeGrid}>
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
          <div className={styles.spanFull}>
            <InlineField
              label={t("activities.detail")}
              multiline
              value={activity.detail}
              onSave={save("detail")}
              placeholder={t("activities.theUsefulFactsReferenceProgramme")}
            />
          </div>
          <div className={styles.spanFull}>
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
          <div className={styles.spanFull}>
            <div className={styles.proofsHeader}>
              <span className={styles.faintText}>{t("activities.proofs")}</span>
              <AddFileButton
                activityId={activity.id}
                date={activity.date}
                label={t("activities.addAProof")}
              />
            </div>
            {files.length ? (
              <FileList files={files} waitingByLabel={waitingByLabel} />
            ) : (
              <p className={styles.faintText}>
                {t("activities.invitationCertificateEMailAdd")}
              </p>
            )}
          </div>
          <div className={styles.detailActions}>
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
        <div className={styles.filterBar}>
          <div className={styles.chips}>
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
          <label className={styles.searchWrap}>
            <span className="sr-only">{t("common.search")}</span>
            <Icon name="search" size="sm" className={styles.searchIcon} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("common.search")}
              className={styles.searchInput}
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
              ? t("common.nothingFor", { query: query.trim() })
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
          <section key={month} className={styles.monthSection}>
            <h2 className={styles.monthHeading}>{monthTitle(month)}</h2>
            <ul className={styles.list}>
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
