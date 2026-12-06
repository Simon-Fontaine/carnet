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
import {
  type Activity,
  type ActivityKind,
  activityKinds,
  type FileRecord,
} from "~/lib/types";
import { activityInfo } from "~/lib/vocab";
import { useHash } from "~/router";

function NewActivity({
  organisations,
  onCreated,
}: {
  organisations: string[];
  onCreated: (id: string) => void;
}) {
  const [kind, setKind] = useState<ActivityKind>("appointment");
  const [date, setDate] = useState(today());
  const [organisation, setOrganisation] = useState("");
  const [title, setTitle] = useState("");
  const submit = () =>
    attempt(() => {
      const id = createActivity({ kind, date, organisation, title });
      setTitle("");
      setOrganisation("");
      toast(t("Démarche ajoutée", "Activity added"));
      onCreated(id);
    });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) submit();
      }}
      className="mb-8 rounded-lg border border-line bg-surface p-4 shadow-sm"
    >
      <Choices
        label={t("Type de démarche", "Type of activity")}
        value={kind}
        onChange={setKind}
        className="mb-3"
        options={activityKinds.map((k) => ({
          value: k,
          label: activityInfo[k].label,
          tone: activityInfo[k].tone,
        }))}
      />
      <div className="flex flex-wrap items-start gap-2">
        <DateField value={date} onChange={setDate} className="w-full sm:w-36" />
        <Input
          value={organisation}
          list="known-organisations"
          placeholder={t(
            "Organisme (service emploi, école…)",
            "Organisation (agency, school…)",
          )}
          aria-label={t("Organisme", "Organisation")}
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
          placeholder={t(
            "Ce que j'ai fait, en quelques mots",
            "What I did, in a few words",
          )}
          aria-label={t("Démarche", "Activity")}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full flex-1 sm:min-w-56"
        />
        <Button
          type="submit"
          variant="primary"
          icon="plus"
          disabled={!title.trim()}
        >
          {t("Ajouter", "Add")}
        </Button>
      </div>
    </form>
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
      className={cn("scroll-mt-24 transition-colors", open && "bg-bg")}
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
            {activity.title || t("Sans titre", "Untitled")}
          </div>
          <div className="line-clamp-2 text-sm text-ink-2 lg:line-clamp-1">
            {info.label}
            {activity.organisation && ` · ${activity.organisation}`}
          </div>
          {(pendingOutcome || future) && (
            <div className="mt-1 md:hidden">
              {pendingOutcome ? (
                <Badge tone="amber">
                  {t("Suite à noter", "Outcome to note")}
                </Badge>
              ) : (
                <Badge tone="blue">{t("À venir", "Upcoming")}</Badge>
              )}
            </div>
          )}
        </div>
        <div className="hidden max-w-64 min-w-0 shrink text-right text-sm md:block">
          {pendingOutcome ? (
            <Badge tone="amber">{t("Suite à noter", "Outcome to note")}</Badge>
          ) : future ? (
            <Badge tone="blue">{t("À venir", "Upcoming")}</Badge>
          ) : (
            <span className="line-clamp-1 text-ink-2">{activity.outcome}</span>
          )}
        </div>
        {files.length > 0 && (
          <span
            className="flex items-center gap-0.5 text-sm text-ink-3"
            title={t("Fichiers", "Files")}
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
              label={t("Date", "Date")}
              value={activity.date}
              onSave={save("date")}
              prefer="near"
            />
            <InlineTime
              label={t("Heure", "Time")}
              value={activity.time}
              onSave={save("time")}
            />
          </div>
          <InlineSelect
            label={t("Type", "Type")}
            value={activity.kind}
            options={activityKinds.map((k) => ({
              value: k,
              label: activityInfo[k].label,
            }))}
            onSave={(kind) => updateActivity(activity.id, { kind })}
          />
          <InlineField
            label={t("Démarche", "Activity")}
            value={activity.title}
            onSave={save("title")}
          />
          <InlineField
            label={t("Organisme", "Organisation")}
            value={activity.organisation}
            onSave={save("organisation")}
          />
          <InlineField
            label={t("Lieu", "Place")}
            value={activity.place}
            onSave={save("place")}
            placeholder={t(
              "Adresse, ville ou visio",
              "Address, city or video call",
            )}
          />
          <div className="md:col-span-2">
            <InlineField
              label={t("Détail", "Detail")}
              multiline
              value={activity.detail}
              onSave={save("detail")}
              placeholder={t(
                "Les faits utiles : référence, programme…",
                "The useful facts: reference, programme…",
              )}
            />
          </div>
          <div className="md:col-span-2">
            <InlineField
              label={t("Suite, résultat", "Outcome")}
              multiline
              value={activity.outcome}
              onSave={save("outcome")}
              placeholder={
                pendingOutcome
                  ? t("Qu'est-ce que ça a donné ?", "What came of it?")
                  : t("Ajouter quand vous le savez", "Add it when you know")
              }
            />
          </div>
          <div className="md:col-span-2">
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm text-ink-3">
                {t("Preuves", "Proofs")}
              </span>
              <AddFileButton
                activityId={activity.id}
                date={activity.date}
                label={t("Ajouter une preuve", "Add a proof")}
              />
            </div>
            {files.length ? (
              <FileList files={files} waitingByLabel={waitingByLabel} />
            ) : (
              <p className="text-sm text-ink-3">
                {t(
                  "Convocation, attestation, e-mail : ajoutez-les ici.",
                  "Invitation, certificate, e-mail: add them here.",
                )}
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
              {t(
                "Créer une candidature depuis cette démarche",
                "Create an application from this activity",
              )}
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              onClick={() =>
                attempt(() => {
                  const snapshot = deleteActivity(activity.id);
                  undoToast(t("Démarche supprimée", "Activity deleted"), () =>
                    restoreActivity(snapshot),
                  );
                })
              }
            >
              {t("Supprimer", "Delete")}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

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
  const hash = useHash();

  // /activities#id opens that activity (links from Aujourd'hui).
  useEffect(() => {
    if (hash) {
      setFilter("all");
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

  const visible = useMemo(() => {
    if (filter === "all") return activities;
    if (filter === "upcoming")
      return activities.filter((a) => startOf(a.date) >= now);
    if (filter === "outcome")
      return activities.filter((a) => needsOutcome(a, now));
    return activities.filter((a) => a.kind === filter);
  }, [activities, filter, now]);

  const months = new Map<string, Activity[]>();
  for (const activity of visible) {
    const key = activity.date.replace("~", "").slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), activity]);
  }

  return (
    <>
      <NewActivity
        organisations={organisations}
        onCreated={(id) => {
          setFilter("all");
          setOpen(id);
          setTimeout(
            () =>
              document
                .getElementById(id)
                ?.scrollIntoView({ block: "center", behavior: "smooth" }),
            60,
          );
        }}
      />
      {activities.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-1.5">
          <FilterChip
            pressed={filter === "all"}
            onClick={() => setFilter("all")}
            count={activities.length}
          >
            {t("Toutes", "All")}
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
              {t("À venir", "Upcoming")}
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
              {t("Suite à noter", "Outcome to note")}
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
      )}
      {activities.length === 0 ? (
        <Empty
          icon="activities"
          title={t("Aucune démarche pour l'instant", "No activities yet")}
        >
          {t(
            "Un rendez-vous de suivi, une séance d'information, un test, un recruteur qui vous contacte : notez-les ici, ils iront dans le relevé.",
            "A follow-up appointment, an information session, a test, a recruiter who contacts you: note them here, they go into the record.",
          )}
        </Empty>
      ) : visible.length === 0 ? (
        <Empty
          icon="search"
          title={t(
            "Aucune démarche dans ce filtre",
            "No activities in this filter",
          )}
          action={
            <Button size="sm" onClick={() => setFilter("all")}>
              {t("Tout afficher", "Show all")}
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
                  files={files.filter((f) => f.activityId === activity.id)}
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
